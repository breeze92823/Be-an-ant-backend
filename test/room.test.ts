import { enter, garden, sleep } from "./setup.js";
import assert from "assert";

import { __memory, __memoryStore, __setStoreForTest } from "../src/db.js";
import { __setFetch } from "../src/auth.js";
import { ROOM_MAX_CLIENTS } from "../src/constants.js";

const create = async () => (await garden()).createRoom("garden", {}) as Promise<any>;
const rich = (more = {}) => ({ profile: { cookies: 50000, level: 9, ants: 30, stats: { delivered: 5 }, ...more } });

describe("garden room", () => {
  beforeEach(async () => {
    await (await garden()).cleanup();
    __memory.clear();
    __setStoreForTest(null);
    __setFetch(null);
  });

  it("gives six players a plot each and turns the seventh away", async () => {
    const room = await create();
    const all = [];
    for (let i = 0; i < ROOM_MAX_CLIENTS; i++) all.push(await enter(room, { name: `P${i}` }));
    assert.strictEqual(new Set(all.map((t) => t.body.plot)).size, 6);
    await assert.rejects(enter(room, {}));
    await all[2].room.leave();
    await sleep(50);
    assert.strictEqual((await enter(room, {})).welcome.plot, 2, "a left plot is free again");
  });

  it("carries food home, pays, and everyone sees it", async () => {
    const room = await create();
    const a = await enter(room, { name: "A" });
    const b = await enter(room, { name: "B" });
    const f = [...room.sim.foods.values()].find((x: any) => x.kg === 4.6) as any;
    a.place(f.x, f.z);
    a.send("lift", { id: f.id });
    await b.until(() => b.of("lift").length);
    b.place(f.x, f.z);
    b.send("lift", { id: f.id });
    await b.until(() => b.of("no").length);
    assert.strictEqual(b.of("no")[0].why, "gone");
    const home = room.sim.homeSpot(a.body.plot);
    a.place(home.x, home.z);
    a.send("deliver");
    await b.until(() => b.of("deliver").length);
    await a.until(() => a.me.cookies > 0);
    assert.strictEqual(a.me.cookies, 20, "the crumb and the first quest");
    assert.strictEqual(b.me.cookies, 0);
    assert.ok(!b.got.some((g) => g.type === "me" && g.msg.cookies), "saves stay private");
  });

  it("charges a purchase sent twice once, and refuses invented ones", async () => {
    __memory.set("dev_rich", { _id: "dev_rich", ...rich() } as any);
    const room = await create();
    const a = await enter(room, { token: "dev:rich" });
    a.send("buy", { upgrade: "strength", level: 1 });
    a.send("buy", { upgrade: "strength", level: 1 });
    a.send("buy", { slot: "body", item: "ember", price: 0 });
    a.send("buy", { slot: "body", item: "crystal" });
    a.send("buy", { upgrade: "cookies", level: -5 });
    a.send("wear", { slot: "body", item: "royal" });
    await a.until(() => a.of("no").length >= 4);
    assert.strictEqual(a.me.cookies, 50000 - 2500 - 250);
    assert.deepStrictEqual([a.me.up.strength, a.me.wear.body], [1, "ember"]);
    await sleep(60);
    assert.strictEqual((__memory.get("dev_rich") as any).profile.cookies, 47250, "stored at once");
  });

  it("refuses fake speed, distance, food, rewards and account ids", async () => {
    __memory.set("dev_victim", { _id: "dev_victim", ...rich() } as any);
    const room = await create();
    const a = await enter(room, { userId: "dev_victim", accountId: "dev_victim", profile: { cookies: 1e9 }, name: "<b>x</b>" });
    assert.strictEqual(a.me.cookies, 0);
    assert.strictEqual(room.seats.get(a.id).who.account, "");
    assert.strictEqual(a.body.name, "bx/b");
    const from = [a.body.x, a.body.z];
    a.send("pose", { x: from[0] + 80, y: 0, z: from[1] });
    await a.until(() => a.of("snap").length);
    assert.deepStrictEqual([a.body.x, a.body.z], from);
    const far = [...room.sim.foods.values()].find((f: any) => Math.hypot(f.x - from[0], f.z - from[1]) > 50) as any;
    a.send("lift", { id: far.id });
    a.send("lift", { id: 999999 });
    a.send("lift", { id: "x" });
    a.send("me", { cookies: 1e9 });
    a.send("saveProgress", { cookies: 1e9 });
    a.send("earned", { cookies: 1e9 });
    a.send("hatch");
    a.send("secret", { id: "chest" });
    a.send("claim", { index: "cheese" });
    a.send("claim", { daily: 6 });
    a.send("claim", { index: "__proto__" });
    a.send("video", { id: "crystal-ant" });
    for (const bad of [null, 5, "x", [], { x: NaN, z: 1 }, { x: "1", z: {} }]) for (const t of ["pose", "buy", "look", "treat", "drop", "claim", "guide"]) a.send(t, bad);
    await sleep(120);
    assert.strictEqual(a.me.cookies, 0);
    assert.strictEqual(a.body.loads.length, 0);
    assert.strictEqual(a.body.profile.own.length, 0);
    assert.strictEqual((__memory.get("dev_victim") as any).profile.cookies, 50000);
  });

  it("keeps progress over a reload and hands a second tab the save", async () => {
    const room = await create();
    const a = await enter(room, { token: "dev:kim" });
    a.body.profile.cookies = 500;
    a.send("buy", { slot: "body", item: "ember" });
    await a.until(() => a.of("bought").length);
    a.body.profile.cookies = 77; // not stored yet
    const b = await enter(room, { token: "dev:kim" });
    assert.strictEqual(b.me.cookies, 77, "the first tab was stored before the second read");
    assert.strictEqual(b.me.wear.body, "ember");
    assert.strictEqual(room.sim.players.size, 1);
    await b.room.leave();
    await sleep(60);
    const c = await enter(await create(), { token: "dev:kim" });
    assert.strictEqual(c.me.cookies, 77);
  });

  it("holds the plot through a dropped connection and puts loads down when nobody returns", async () => {
    const room = await create();
    const a = await enter(room, { token: "dev:blip" });
    a.body.profile.cookies = 41;
    const token = a.room.reconnectionToken;
    a.room.reconnection.enabled = false;
    a.room.connection.close(4010);
    await sleep(60);
    assert.ok(room.sim.players.has(a.id), "still there");
    const colyseus = await garden();
    const again = await colyseus.sdk.reconnect(token);
    let hello: any = null;
    again.onMessage("*", (type: any, m: any) => type === "welcome" && (hello = m));
    await a.until(() => hello);
    assert.deepStrictEqual([hello.me.cookies, hello.again, hello.id], [41, 1, a.id]);
    const f = [...room.sim.foods.values()].find((x: any) => !x.by && x.type === "crumb" && x.kg <= 5) as any;
    a.place(f.x, f.z);
    again.send("lift", { id: f.id });
    await a.until(() => a.body.loads.length);
    await again.leave();
    await sleep(60);
    assert.strictEqual(room.sim.foods.get(f.id).by, null);
    assert.strictEqual((__memory.get("dev_blip") as any).profile.cookies, 41);
  });

  it("keeps a team walking through a dropped connection and pays it when the player leaves", async () => {
    __memory.set("dev_team", { _id: "dev_team", ...rich() } as any);
    const room = await create();
    const a = await enter(room, { token: "dev:team" });
    const b = await enter(room, {});
    const f = [...room.sim.foods.values()].find((x: any) => !x.by && x.kg <= 60) as any;
    a.place(f.x, f.z);
    a.send("lift", { id: f.id });
    await b.until(() => b.of("haul").length);
    assert.strictEqual(b.of("haul")[0].id, a.id);
    const token = a.room.reconnectionToken;
    a.room.reconnection.enabled = false;
    a.room.connection.close(4010);
    await sleep(60);
    const again = await (await garden()).sdk.reconnect(token);
    let hello: any = null;
    again.onMessage("*", (type: any, m: any) => type === "welcome" && (hello = m));
    await a.until(() => hello);
    assert.strictEqual(hello.players.find((p: any) => p.id === a.id).hauls.length, 1);
    await again.leave();
    await sleep(60);
    const saved = (__memory.get("dev_team") as any).profile;
    assert.ok(saved.cookies > 50000 && saved.stats.delivered === 6, "paid and stored");
  });

  it("never lets a failed load overwrite a save, and retries failed writes", async () => {
    __memory.set("dev_safe", { _id: "dev_safe", ...rich() } as any);
    __setStoreForTest({ findOneAndUpdate: async () => { throw new Error("down"); }, updateOne: async () => { throw new Error("down"); } } as any);
    await assert.rejects(enter(await create(), { token: "dev:safe" }));
    assert.strictEqual((__memory.get("dev_safe") as any).profile.cookies, 50000);
    __setStoreForTest(null);
    const room = await create();
    const a = await enter(room, { token: "dev:safe" });
    await sleep(30);
    __setStoreForTest({ ...__memoryStore, updateOne: async () => { throw new Error("down"); } } as any);
    a.send("buy", { slot: "body", item: "ember" });
    await a.until(() => a.of("bought").length);
    await a.room.leave();
    await sleep(60);
    __setStoreForTest(null);
    const b = await enter(await create(), { token: "dev:safe" });
    assert.strictEqual(b.me.cookies, 49750, "the unsaved purchase was still known and is stored first");
  });

  it("moves a guest's progress to the account once", async () => {
    __memory.set("dev_guest", { _id: "dev_guest", ...rich({ cookies: 900 }) } as any);
    const room = await create();
    const a = await enter(room, { token: "dev:new:guest" });
    assert.strictEqual(a.me.cookies, 900);
    assert.strictEqual((__memory.get("dev_guest") as any).usedBy, "dev_new");
    const b = await enter(room, { token: "dev:other:guest" });
    assert.strictEqual(b.me.cookies, 0, "a used guest save is not copied again");
    __memory.set("dev_old", { _id: "dev_old", ...rich() } as any);
    __memory.set("dev_guest2", { _id: "dev_guest2", ...rich({ cookies: 5 }) } as any);
    const c = await enter(room, { token: "dev:old:guest2" });
    assert.strictEqual(c.me.cookies, 50000, "an account with progress keeps its own");
  });

  it("believes only what Bloxity says about a token", async () => {
    const asked: any[] = [];
    __setFetch((async (url: string, init: any) => {
      asked.push([url, init.headers.authorization, JSON.parse(init.body)]);
      if (init.headers.authorization === "Bearer good") return new Response(JSON.stringify({ valid: true, user: { _id: "abc123", displayName: "Real Name", outfitKey: "o1_x" } }));
      if (init.headers.authorization === "Bearer down") return new Response("", { status: 503 });
      return new Response("{}", { status: 401 });
    }) as any);
    const room = await create();
    const a = await enter(room, { token: "good", name: "Fake", look: JSON.stringify({ eq: { hatId: "7" }, key: "o1_fake" }) });
    assert.deepStrictEqual([a.body.account, a.body.name, JSON.parse(a.body.look).key], ["abc123", "Real Name", "o1_x"]);
    assert.ok(asked[0][0].endsWith("/v1/auth/game-token/verify"));
    assert.deepStrictEqual(asked[0][2], { gameSlug: "be-an-ant" });
    const b = await enter(room, { token: "forged", name: "Guest" });
    assert.deepStrictEqual([b.body.account, b.body.name], ["", "Guest"]);
    await assert.rejects(enter(room, { token: "down" }), "try again rather than play without your save");
  });

  it("keeps zones apart, refuses false gates and travel, and stores the journey", async () => {
    __memory.set("dev_trip", { _id: "dev_trip", profile: { v: 2, cookies: 5000, level: 5, ants: 12, stats: { delivered: 9 } } } as any);
    const room = await create();
    const a = await enter(room, { token: "dev:trip" });
    const b = await enter(room, {});
    a.send("travel", { gate: "fence" });
    a.send("gate", { id: "fence" });
    a.send("travel", { burrow: "fridge" });
    a.send("egg", { id: "garden", n: 1, at: 0 });
    await a.until(() => a.of("no").length >= 4);
    assert.strictEqual(a.body.zone, "garden");
    a.place(40, 61);
    a.send("gate", { id: "fence" });
    a.send("travel", { gate: "fence" });
    await a.until(() => a.of("area").length);
    assert.deepStrictEqual([a.of("area")[0].area, a.of("area")[0].first], ["beds", true]);
    await b.until(() => b.of("away").length);
    const seen = b.got.length;
    a.send("pose", { x: a.body.x + 1, y: 0, z: a.body.z });
    const egg = { x: -22, z: 27 };
    a.place(egg.x, egg.z + 4);
    a.send("egg", { id: "garden", n: 1, at: 0 });
    a.send("egg", { id: "garden", n: 1, at: 0 });
    await a.until(() => a.of("hatched").length);
    await sleep(120);
    assert.strictEqual(a.of("hatched").length, 1, "the same request twice hatches once");
    assert.strictEqual(a.of("hatched")[0].ants[0].k, "honeypot");
    assert.ok(!b.got.slice(seen).some((g) => ["pos", "foes", "eggs", "food"].includes(g.type) && JSON.stringify(g.msg).includes(a.id)), "nothing from another zone");
    a.send("equip", { u: 1, on: true });
    await a.until(() => a.me.team.length);
    const saved = (__memory.get("dev_trip") as any).profile;
    assert.deepStrictEqual([saved.gates, saved.sp.length], [["fence"], 1], "stored at once");
    await a.room.leave();
    await sleep(60);
    const again = await enter(await create(), { token: "dev:trip" });
    assert.deepStrictEqual([again.me.gates, again.me.team, again.welcome.area], [["fence"], [1], "garden"]);
  });

  it("loses nothing when the connection drops in the middle of a cutscene, a fight or a brew", async () => {
    __memory.set("dev_cut", { _id: "dev_cut", profile: { v: 2, cookies: 900, level: 5, ants: 12, items: { gcrumb: 3 }, stats: { delivered: 9 } } } as any);
    const room = await create();
    const a = await enter(room, { token: "dev:cut" });
    a.place(40, 61);
    a.send("gate", { id: "fence" });
    await a.until(() => a.of("gate").length);
    const token = a.room.reconnectionToken;
    a.room.reconnection.enabled = false;
    a.room.connection.close(4010);
    await sleep(60);
    const again: any = await (await garden()).sdk.reconnect(token);
    let hello: any = null;
    again.onMessage("*", (type: any, m: any) => type === "welcome" && (hello = m));
    await a.until(() => hello);
    assert.deepStrictEqual([hello.me.gates, hello.area], [["fence"], "garden"]);
    again.send("travel", { gate: "fence" });
    await a.until(() => a.body.zone === "beds");
    a.place(6, 33);
    again.send("craft", { d: "sugar", at: 0 });
    again.send("craft", { d: "sugar", at: 0 });
    await a.until(() => a.body.profile.brews.length);
    const foe = [...room.sim.zone("beds").foes.values()].find((f: any) => f.guard) as any;
    a.place(foe.x + 3, foe.z);
    again.send("fight", { id: foe.id });
    await again.leave();
    await sleep(80);
    const saved = (__memory.get("dev_cut") as any).profile;
    assert.deepStrictEqual([saved.brews.length, saved.items.gcrumb, saved.cookies >= 900, saved.ants], [1, 0, true, 12]);
  });

  it("answers /health at once", async () => {
    const r = await (await garden()).http.get("/health");
    assert.strictEqual(r.statusCode, 200);
  });
});
