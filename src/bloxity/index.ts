import { GAME_SLUG } from "../constants.js";
import { boxity } from "../env.js";
import { doubleDelivery, extraSpin, videoWatched } from "../game/sim.js";
import type { GardenRoom } from "../rooms/GardenRoom.js";
import { Refused, call, hosted, legion, reportable, until } from "./api.js";
import { BADGES, BOARDS, KNOBS, STATS, VIDEOS, statValues } from "./declare.js";

// The server's side of Bloxity: events, leaderboards, profile stats, ribbons and video rewards. Everything is
// read from the simulation's own state, never from a client message, and nothing here can disturb the game.

const at = (area: string, what: string) => `/v1/${area}/hosted/${boxity.gameId}/${what}`;
const rooms = new Set<GardenRoom>();
export const watchRoom = (r: GardenRoom) => rooms.add(r);
export const unwatchRoom = (r: GardenRoom) => rooms.delete(r);

// --- Events ---------------------------------------------------------------------------------------
const defaults = Object.fromEntries(KNOBS.map((k) => [k.key, k.default]));
let live: Record<string, any> = {};
let version = "";
// Only what differs from the default, always inside the declared range.
export function cleanKnobs(raw: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of KNOBS as any[]) {
    let v = raw?.[k.key];
    if (v === undefined || v === null) continue;
    if (k.kind === "color") {
      if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) continue;
    } else if (k.kind === "choice") {
      if (!k.choices.includes(v)) continue;
    } else {
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      v = Math.min(k.max, Math.max(k.min, v));
    }
    if (v !== defaults[k.key]) out[k.key] = v;
  }
  return out;
}
export const knobs = () => live;
export function setKnobs(raw: any): void {
  live = cleanKnobs(raw);
  for (const room of rooms) {
    room.sim.knobs = live;
    room.broadcast("knobs", live);
  }
}
async function pollEvents(): Promise<void> {
  let wait = 60;
  try {
    const r = await call("GET", `${at("game-events", "active")}?gameSlug=${encodeURIComponent(GAME_SLUG)}`);
    if (r.version !== version) {
      version = r.version;
      setKnobs(r.knobs);
      console.log("[events]", JSON.stringify(live));
    }
    wait = Math.max(15, Number(r.pollSeconds) || 60);
  } catch (err) {
    console.warn("[events]", String(err)); // the last values stay
  }
  setTimeout(() => void pollEvents(), wait * 1000).unref();
}

// --- Per player: what has been reported ----------------------------------------------------------------
interface Track {
  account: string;
  earned: number; // of the Cookies already sent to the weekly sum
  best: { heaviest: number; nest: number };
  badges: Set<string> | null; // null until Bloxity answered
}
const tracks = new Map<string, Track>(); // sessionId ->
const scores: { board: string; userId: string; score: number }[] = [];
const stats = new Map<string, Record<string, number>>(); // account -> latest values

const profileOf = (room: GardenRoom, id: string) => room.sim.players.get(id)?.profile as any;

export function joined(room: GardenRoom, id: string): void {
  const account = room.seats.get(id)?.who.account ?? "";
  const p = profileOf(room, id);
  if (!hosted || !p || !reportable(account)) return;
  const t: Track = { account, earned: p.stats.earned, best: { heaviest: 0, nest: 0 }, badges: null };
  tracks.set(id, t);
  progressed(room, id);
  void call("POST", at("game-badges", "owned"), { gameSlug: GAME_SLUG, userIds: [legion(account)] })
    .then((r) => {
      t.badges = new Set(Array.isArray(r.owned?.[account]) ? r.owned[account] : []);
      const now = profileOf(room, id);
      if (now) award(t, now);
    })
    .catch((err) => console.warn("[badges] owned:", String(err)));
}

// Something was earned: queue scores and look for new ribbons. Sent in batches by the timers below.
export function progressed(room: GardenRoom, id: string): void {
  const t = tracks.get(id);
  const p = profileOf(room, id);
  if (!t || !p) return;
  const userId = legion(t.account);
  const gained = Math.floor(p.stats.earned - t.earned);
  if (gained > 0) {
    t.earned += gained;
    const open = scores.find((s) => s.board === "cookies" && s.userId === userId);
    if (open) open.score += gained;
    else scores.push({ board: "cookies", userId, score: gained });
  }
  for (const [board, value] of [["heaviest", Math.round(p.stats.heaviest * 10) / 10], ["nest", p.level]] as const) {
    if (value <= t.best[board]) continue;
    t.best[board] = value;
    const open = scores.find((s) => s.board === board && s.userId === userId);
    if (open) open.score = value;
    else scores.push({ board, userId, score: value });
  }
  stats.set(t.account, statValues(p));
  if (t.badges) award(t, p);
}
export function left(room: GardenRoom, id: string): void {
  progressed(room, id);
  tracks.delete(id);
}

let badgesOff = false;
function award(t: Track, p: any): void {
  if (badgesOff) return;
  const fresh = BADGES.filter((b) => !t.badges!.has(b.key) && b.got(p)).map((b) => b.key);
  if (!fresh.length) return;
  for (const k of fresh) t.badges!.add(k);
  void call("POST", at("game-badges", "award"), { gameSlug: GAME_SLUG, awards: fresh.map((key) => ({ userId: legion(t.account), key })) }).catch((err) => {
    if (err instanceof Refused && err.status === 403) badgesOff = true; // the dev channel gives no ribbons
    else for (const k of fresh) t.badges!.delete(k); // tried again at the next progress
    console.warn("[badges] award:", String(err));
  });
}

async function sendScores(): Promise<void> {
  while (scores.length) {
    const batch = scores.splice(0, 200);
    try {
      const r = await call("POST", at("leaderboards", "report"), { boards: BOARDS, scores: batch });
      if (r.dropped && Object.values(r.dropped).some(Boolean)) console.warn("[leaderboards] dropped", JSON.stringify(r.dropped));
    } catch (err) {
      console.warn("[leaderboards]", String(err));
      if (!(err instanceof Refused)) scores.unshift(...batch);
      return;
    }
  }
}
async function sendStats(): Promise<void> {
  for (const room of rooms) for (const id of room.seats.keys()) progressed(room, id);
  const all = [...stats].map(([account, values]) => ({ userId: legion(account), values }));
  stats.clear();
  for (let i = 0; i < all.length; i += 200) {
    try {
      const r = await call("POST", `/v1/games/${boxity.gameId}/stats`, { definitions: STATS, players: all.slice(i, i + 200) });
      console.log("[stats]", JSON.stringify({ accepted: r.accepted, dropped: r.dropped }));
    } catch (err) {
      console.warn("[stats]", String(err));
    }
  }
}

// --- Videos ---------------------------------------------------------------------------------------------------
let prices: Record<string, number> = {}; // what Bloxity's admins set
let off = new Set<string>();
export function setVideoConfig(config: any): void {
  if (!Array.isArray(config?.items)) return;
  prices = Object.fromEntries(config.items.filter((i: any) => i?.videos > 0).map((i: any) => [i.id, i.videos]));
  off = new Set(config.items.filter((i: any) => i?.enabled === false).map((i: any) => i.id));
}
async function pollVideos(): Promise<void> {
  try {
    setVideoConfig((await call("GET", `/v1/video-rewards/${encodeURIComponent(GAME_SLUG)}`)).config);
  } catch (err) {
    console.warn("[videos]", String(err));
  }
  setTimeout(() => void pollVideos(), 60_000).unref();
}

// A client says it has watched an ad. Bloxity confirms the token (once, for this game) before anything is given.
export async function reward(room: GardenRoom, id: string, type: "video" | "double" | "extra-spin", msg: any): Promise<void> {
  const seat = room.seats.get(id);
  const token = msg?.token;
  if (!seat || typeof token !== "string" || !token || token.length > 4096) return;
  const no = () => room.seats.get(id)?.client.send("no", { what: "video", why: "video" });
  const item = String(msg?.id ?? "");
  const placement = type === "video" ? `item-${item}` : type === "double" ? "double-delivery" : "extra-spin";
  if (type === "video" && off.has(item)) return no();
  let r: any;
  try {
    r = await call("POST", "/v1/ads/reward/verify", { gameSlug: GAME_SLUG, rewardToken: token });
  } catch (err) {
    console.warn("[videos] verify:", String(err));
    return no();
  }
  if (r?.valid !== true || r.placement !== placement) return no();
  // A guest's ad may carry no account; a known one must be this player's.
  if (r.userId && seat.who.account && r.userId !== seat.who.account) return no();
  const done: any = type === "video" ? videoWatched(room.sim, id, item, prices[item] ?? 0) : type === "double" ? doubleDelivery(room.sim, id) : extraSpin(room.sim, id);
  if (!done.ok) no();
}

// --- Start and stop ------------------------------------------------------------------------------------------------
export function start(): void {
  if (!hosted) return console.log("[bloxity] not hosted: no events, boards, stats or ribbons");
  until("events declare", 30_000, async () => {
    const r = await call("POST", at("game-events", "declare"), { gameSlug: GAME_SLUG, knobs: KNOBS });
    console.log("[events] active", r.active?.length, "rejected", JSON.stringify(r.rejected ?? []));
  });
  void pollEvents();
  until("badges declare", 30_000, async () => {
    await call("POST", at("game-badges", "declare"), { gameSlug: GAME_SLUG, badges: BADGES.map(({ got, ...b }) => b) });
  });
  until("videos declare", 30_000, async () => {
    const r = await call("POST", at("video-rewards", "declare"), { gameSlug: GAME_SLUG, revive: false, items: VIDEOS });
    setVideoConfig(r.config);
    if (r.rejected?.length) console.warn("[videos] rejected", JSON.stringify(r.rejected));
  });
  void pollVideos();
  setInterval(() => void sendScores(), 20_000).unref();
  setInterval(() => void sendStats(), 60_000).unref();
}
export async function stop(): Promise<void> {
  if (!hosted) return;
  await Promise.all([sendStats(), sendScores()]);
}
