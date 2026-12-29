import { CloseCode, Room, ServerError, type Client } from "colyseus";

import { AuthUnavailable, identify, type Identity } from "../auth.js";
import { LOOK_MAX, MAX_MESSAGES_PER_SECOND, POSITIONS_MS, RECONNECT_SECONDS, ROOM_MAX_CLIENTS, TICK_MS } from "../constants.js";
import { claimGuest, loadSave, unclaimGuest } from "../db.js";
import { isFresh, readProfile } from "../game/rules.js";
import { Sim } from "../game/sim.js";
import { Saver, pendingFor } from "../saver.js";
import * as bloxity from "../bloxity/index.js";
import { GardenState } from "./schema/GardenState.js";

interface Seat {
  who: Identity;
  saver: Saver;
  client: Client;
}

// Answers that mean something was bought or won: stored at once.
const VALUABLE = new Set(["bought", "gift", "hatched", "brewing", "brewed", "found"]);
// ... and what a player is told about themselves that is worth storing at once (others hear it too).
const OWN = new Set(["hatch", "gate"]);
const everywhere = new Map<string, { room: GardenRoom; sessionId: string }>(); // account -> where it plays (this process)

// One room: six plots, several zones, one shared simulation (game/sim.js) that decides everything. Clients only ask.
export class GardenRoom extends Room<{ state: GardenState }> {
  maxClients = ROOM_MAX_CLIENTS;
  state = new GardenState();
  maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;
  seats = new Map<string, Seat>();
  sim!: Sim;
  private sentAt = 0;
  private gone = new Set<string>();

  onCreate() {
    this.sim = new Sim({ now: () => Date.now(), out: (to: string, type: string, msg: any) => this.deliver(to, type, msg) } as any);
    this.sim.knobs = bloxity.knobs();
    bloxity.watchRoom(this);
    this.onMessage("*", (client: Client, type: any, msg: any) => {
      if (typeof type !== "string" || !this.seats.has(client.sessionId)) return;
      // The client is listening now: only then is the garden described to it.
      if (type === "hello") return this.greet(client);
      if (type === "video" || type === "double" || type === "extra-spin") void bloxity.reward(this, client.sessionId, type, msg);
      else this.sim.handle(client.sessionId, type, msg);
    });
    this.setSimulationInterval(() => {
      this.sim.tick();
      const now = Date.now();
      if (now - this.sentAt < POSITIONS_MS - 5) return;
      this.sentAt = now;
      // Positions go only to the players in the same zone.
      const moved = this.sim.movedByZone();
      for (const [zone, p] of moved) for (const q of this.sim.inZone(zone)) this.deliver(q.id, "pos", { t: now, p });
    }, TICK_MS);
  }

  // From the simulation to the players.
  private deliver(to: string, type: string, msg: any) {
    if (to === "*") {
      this.broadcast(type, msg);
      return;
    }
    const seat = this.seats.get(to);
    if (!seat || (type === "welcome" && !msg.again)) return; // greet() says that
    if (type === "me") seat.saver.touch();
    else if (VALUABLE.has(type) || (OWN.has(type) && msg.id === to) || (type === "earned" && msg.quests.length)) seat.saver.touch(true);
    if (type === "earned" || type === "gift") bloxity.progressed(this, to);
    try {
      seat.client.send(type, msg);
    } catch {
      // Gone, or between two connections.
    }
  }

  async onAuth(_client: Client, options: any): Promise<Identity> {
    try {
      return await identify(options?.token, options?.name);
    } catch (err) {
      if (err instanceof AuthUnavailable) throw new ServerError(503, "auth");
      throw err;
    }
  }

  async onJoin(client: Client, options: any, who: Identity) {
    const id = client.sessionId;
    if (who.account) await this.evict(who.account);
    let profile: Record<string, any> | null = null;
    const saver = new Saver(who.account, () => ({ profile: this.sim.players.get(id)?.profile ?? profile ?? {}, name: who.name }), () => this.kick(id));
    if (who.account) {
      try {
        const waiting = pendingFor(who.account);
        if (waiting) await waiting.flush();
        profile = await loadSave(who.account, saver.session);
        if (!profile || isFresh(readProfile(profile, Date.now()))) {
          const guest = who.carriedFrom.length ? await claimGuest(who.carriedFrom, who.account) : null;
          if (guest) {
            profile = guest.profile;
            saver.touch(true);
            await saver.flush();
            if (saver.pending) await unclaimGuest(guest.id).catch(() => {});
          }
        }
      } catch (err) {
        console.warn("[room] save not readable:", who.account, String(err));
        throw new ServerError(503, "save"); // better no game than an empty nest saved over a full one
      }
    }
    if (this.gone.delete(id)) return; // left while the save was read
    this.seats.set(id, { who, saver, client });
    if (this.sim.join(id, { profile, name: who.name, look: withOutfit(options?.look, who.outfitKey), account: who.account } as any) < 0) {
      this.seats.delete(id);
      throw new ServerError(409, "full");
    }
    if (who.account) everywhere.set(who.account, { room: this, sessionId: id });
    this.state.players = this.seats.size;
    saver.touch(true);
    bloxity.joined(this, id);
  }

  // A blip keeps the plot; the colony waits where it stood.
  onDrop(client: Client) {
    this.allowReconnection(client, RECONNECT_SECONDS).catch(() => {});
    void this.seats.get(client.sessionId)?.saver.flush();
  }
  onReconnect(client: Client) {
    const seat = this.seats.get(client.sessionId);
    if (seat) seat.client = client;
    this.greet(client, 1);
  }
  private greet(client: Client, again = 0) {
    const p = this.sim.players.get(client.sessionId);
    if (p) client.send("welcome", { ...this.sim.welcome(p), again });
  }

  async onLeave(client: Client) {
    if (this.seats.has(client.sessionId)) await this.vacate(client.sessionId);
    else this.gone.add(client.sessionId);
  }

  // Takes a player out (teams on their way are paid, what the player carries falls to the ground) and stores their progress.
  private async vacate(id: string) {
    const seat = this.seats.get(id);
    if (!seat) return;
    const player = this.sim.players.get(id);
    const profile = player?.profile;
    if (player) this.sim.finishHauls(player); // before the last report to Bloxity
    bloxity.left(this, id);
    (seat.saver as any).read = () => ({ profile, name: seat.who.name });
    this.sim.leave(id);
    this.seats.delete(id);
    this.state.players = this.seats.size;
    if (everywhere.get(seat.who.account)?.sessionId === id) everywhere.delete(seat.who.account);
    await seat.saver.close();
  }

  // The same account from another tab: the older one is stored and closed first.
  private async evict(account: string) {
    const old = everywhere.get(account);
    if (!old) return;
    const client = old.room.clients.find((c) => c.sessionId === old.sessionId);
    await old.room.vacate(old.sessionId);
    client?.leave(CloseCode.CONSENTED, "elsewhere");
  }
  private kick(id: string) {
    const client = this.clients.find((c) => c.sessionId === id);
    void this.vacate(id);
    client?.leave(CloseCode.CONSENTED, "elsewhere");
  }

  async onDispose() {
    bloxity.unwatchRoom(this);
    await Promise.all([...this.seats.keys()].map((id) => this.vacate(id)));
  }
}

// The look other players draw: whatever the client sent (ids only, bounded), with the outfit Bloxity verified.
function withOutfit(look: unknown, key: string): string {
  if (typeof look !== "string" || look.length > LOOK_MAX) return "";
  if (!key) return look;
  try {
    const s = JSON.stringify({ ...JSON.parse(look), key });
    return s.length <= LOOK_MAX ? s : look;
  } catch {
    return "";
  }
}
