import { enter, garden, sleep } from "./setup.js";
import assert from "assert";

import { __setApiFetch } from "../src/bloxity/api.js";
import { BADGES, BOARDS, KNOBS, STATS, VIDEOS } from "../src/bloxity/declare.js";
import { cleanKnobs, setKnobs, setVideoConfig, stop } from "../src/bloxity/index.js";
import { __setFetch } from "../src/auth.js";
import { __memory } from "../src/db.js";

const calls: { url: string; body: any }[] = [];
let reward: any = {};
const answer = (body: unknown) => new Response(JSON.stringify(body));
const sent = (part: string) => calls.filter((c) => c.url.includes(part)).map((c) => c.body);

describe("Bloxity", () => {
  beforeEach(async () => {
    await (await garden()).cleanup();
    __memory.clear();
    calls.length = 0;
    setKnobs({});
    __setFetch((async (_u: string, init: any) => answer({ valid: true, user: { _id: init.headers.authorization.slice(7), username: "U" } })) as any);
    __setApiFetch((async (url: string, init: any) => {
      calls.push({ url, body: init.body ? JSON.parse(init.body) : null });
      if (url.includes("/reward/verify")) return answer(reward);
      if (url.includes("/owned")) return answer({ owned: { p1: ["first-crumb"] } });
      return answer({ ok: true });
    }) as any);
  });
  after(() => {
    __setApiFetch(null);
    __setFetch(null);
  });

  it("declares valid knobs, boards, stats, ribbons and videos", () => {
    for (const k of KNOBS as any[]) {
      assert.ok(k.label && k.describe && k.tags.length, k.key);
      if (k.kind === "number" || k.kind === "multiplier") assert.ok(k.min < k.max && k.default >= k.min && k.default <= k.max, k.key);
    }
    for (const b of BOARDS) assert.match(b.id, /^[a-z0-9_-]{1,32}$/);
    for (const s of STATS) assert.match(s.key, /^[a-z0-9_]{1,32}$/);
    for (const b of BADGES) assert.match(b.key, /^[a-z0-9_-]{1,50}$/);
    for (const v of VIDEOS) assert.ok(/^[a-z0-9-]{1,32}$/.test(v.id) && v.videos >= 1 && v.videos <= 20);
    assert.strictEqual(VIDEOS.filter((v) => v.best).length, 1);
  });

  it("keeps every event value inside its range and gives each one to the players", async () => {
    assert.deepStrictEqual(cleanKnobs({ coinsMultiplier: 99, moveSpeed: 0, gravity: "x", skyColor: "red", weather: "lava", timeOfDay: "night", nope: 1 }), { coinsMultiplier: 3, moveSpeed: 0.8, timeOfDay: "night" });
    const room: any = await (await garden()).createRoom("garden", {});
    const a = await enter(room, {});
    setKnobs({ coinsMultiplier: 2, xpMultiplier: 1 });
    await a.until(() => a.of("knobs").length);
    const f = [...room.sim.foods.values()].find((x: any) => x.kg === 4.6) as any;
    a.place(f.x, f.z);
    a.send("lift", { id: f.id });
    await a.until(() => a.body.loads.length);
    const home = room.sim.homeSpot(a.body.plot);
    a.place(home.x, home.z);
    a.send("deliver");
    await a.until(() => a.me.cookies > 0);
    assert.strictEqual(a.me.cookies, 40);
    assert.strictEqual(a.me.xp, 10);
  });

  it("gives a video reward only for a confirmed token of the right item and player", async () => {
    const room: any = await (await garden()).createRoom("garden", {});
    const a = await enter(room, { token: "p1" });
    const watch = async (r: any, type = "video", id = "mystery-egg") => {
      reward = r;
      const n = calls.length;
      a.send(type, { id, token: "t" });
      await a.until(() => calls.length > n && sent("verify").length);
      await sleep(25);
    };
    await watch({ valid: false });
    await watch({ valid: true, placement: "item-double-cookies", userId: "p1" });
    await watch({ valid: true, placement: "item-mystery-egg", userId: "someone" });
    assert.deepStrictEqual(a.me.video, {});
    await watch({ valid: true, placement: "item-mystery-egg", userId: "p1" });
    assert.deepStrictEqual(a.me.video, { "mystery-egg": 1 });
    await watch({ valid: true, placement: "item-mystery-egg", userId: "p1" });
    assert.deepStrictEqual([a.me.video, a.me.own], [{}, ["egg:mystery"]]);
    setVideoConfig({ items: [{ id: "crystal-ant", videos: 1, enabled: true }] });
    await watch({ valid: true, placement: "item-crystal-ant", userId: "p1" }, "video", "crystal-ant");
    assert.ok(a.me.own.includes("body:crystal"), "the admins' price counts");
    const spins = a.me.spin.spins;
    await watch({ valid: true, placement: "extra-spin", userId: "p1" }, "extra-spin");
    assert.strictEqual(a.me.spin.spins, spins + 1);
    const before = a.me.cookies;
    await watch({ valid: true, placement: "double-delivery", userId: "p1" }, "double");
    assert.strictEqual(a.me.cookies, before, "nothing was delivered yet");
  });

  it("reports scores, stats and ribbons from the server's own numbers", async () => {
    __memory.set("p1", { _id: "p1", profile: { level: 12, ants: 20, cookies: 5, stats: { delivered: 9, heaviest: 44, earned: 1000 } } } as any);
    const room: any = await (await garden()).createRoom("garden", {});
    const a = await enter(room, { token: "p1" });
    const guest = await enter(room, {});
    await a.until(() => sent("award").length);
    const given = sent("award").flatMap((b) => b.awards);
    assert.deepStrictEqual(given.map((x: any) => x.key).sort(), ["first-hatch", "nest-10"], "what the save already deserves, minus what is owned");
    assert.ok(given.every((x: any) => x.userId === "legion_p1"));
    for (const t of [a, guest]) {
      const f = [...room.sim.foods.values()].find((x: any) => !x.by && x.type === "crumb" && x.kg <= 5) as any;
      t.place(f.x, f.z);
      t.send("lift", { id: f.id });
      await t.until(() => t.body.loads.length || t.body.hauls.length);
      for (const h of t.body.hauls) h.end = 0; // a team of ants took it: let it arrive now
      const home = room.sim.homeSpot(t.body.plot);
      t.place(home.x, home.z);
      t.send("deliver");
      await t.until(() => t.of("earned").length);
    }
    await stop();
    const scores = sent("leaderboards").flatMap((b) => b.scores);
    assert.ok(scores.every((s: any) => s.userId === "legion_p1"), "guests are not reported");
    const sum = scores.find((s: any) => s.board === "cookies");
    assert.ok(sum.score > 0 && sum.score < 200, "only what was earned here");
    assert.strictEqual(scores.find((s: any) => s.board === "nest").score, 12);
    assert.strictEqual(sent("/stats")[0].players[0].values.nest_level, 12);
  });
});
