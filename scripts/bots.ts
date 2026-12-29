// Players without a screen, for trying the server by hand: npm run bots -- <count> <seconds> [ws://localhost:2567]
// They speak the real protocol: walk ten poses a second, carry food home, hatch. Prints what they saw.
import { Client } from "@colyseus/sdk";

import { AREAS, MOVE } from "../src/game/data.js";
import * as R from "../src/game/rules.js";

const [count = "4", seconds = "30", url = "ws://localhost:2567"] = process.argv.slice(2);
const area = AREAS.garden;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bot(n: number) {
  const room = await new Client(url).joinOrCreate("garden", { name: `Bot ${n}`, look: JSON.stringify({ local: n }) });
  const log = { delivered: 0, teams: 0, refused: 0, snaps: 0, hatched: 0, gap: 0, lag: 0 };
  let me: any = null;
  let plot: any = null;
  const at = { x: 0, z: 0 };
  let id = "";
  const foods = new Map<number, any>();
  let loads = 0;
  let last = 0;
  room.onMessage("*", (type: any, m: any) => {
    if (type === "welcome") {
      id = m.id;
      me = m.me;
      plot = area.plots[m.plot];
      const p = m.players.find((q: any) => q.id === id).at;
      Object.assign(at, { x: p[0], z: p[2] });
      for (const f of m.foods) foods.set(f.id, f);
    } else if (type === "me") me = m;
    else if (type === "food") foods.set(m.id, m);
    else if (type === "gone") foods.delete(m.id);
    else if (type === "lift") {
      foods.delete(m.load.id);
      if (m.id === id) loads++;
    } else if (type === "haul") {
      foods.delete(m.load.id);
      if (m.id === id) log.teams++;
    } else if (type === "drop") foods.set(m.food.id, m.food);
    else if (type === "deliver" && m.id === id) {
      if (!m.team) loads = 0;
      log.delivered++;
    } else if (type === "hatch" && m.id === id) log.hatched++;
    else if (type === "no") log.refused++;
    else if (type === "snap") {
      log.snaps++;
      Object.assign(at, { x: m.x, z: m.z });
    } else if (type === "pos") {
      const now = Date.now();
      if (last) log.gap = Math.max(log.gap, now - last);
      last = now;
      log.lag = Math.max(log.lag, now - m.t);
    }
  });
  room.send("hello");
  const end = Date.now() + Number(seconds) * 1000;
  const go = async (x: number, z: number, near: number) => {
    while (Date.now() < end) {
      const d = Math.hypot(x - at.x, z - at.z);
      if (d <= near) return;
      const step = Math.min(d, MOVE.run * 0.95 * 0.1 * (loads ? 0.75 : 1));
      at.x += ((x - at.x) / d) * step;
      at.z += ((z - at.z) / d) * step;
      room.send("pose", { x: at.x, y: 0, z: at.z, r: Math.atan2(x - at.x, z - at.z), s: 14, f: 0 });
      await sleep(100);
    }
  };
  while (!me) await sleep(20);
  while (Date.now() < end) {
    const nest = R.fromPlot(plot, area.nest.x, area.nest.z);
    if (me.cookies >= R.antCost(me.ants) && me.ants < R.antLimit(me.level)) {
      await go(nest.x, nest.z, 3);
      room.send("hatch");
      await sleep(450);
      continue;
    }
    const f = [...foods.values()].filter((x) => x.kg <= R.power(me)).sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
    if (!f) {
      await sleep(200);
      continue;
    }
    await go(f.x, f.z, 1.5);
    room.send("lift", { id: f.id });
    await sleep(500);
    foods.delete(f.id);
    if (loads) {
      const home = R.fromPlot(plot, 0, 6);
      await go(home.x, home.z, 1);
      room.send("deliver");
      await sleep(400);
    }
  }
  await room.leave();
  return { bot: n, room: room.roomId, level: me.level, ants: me.ants, cookies: me.cookies, ...log };
}
const out = await Promise.all(Array.from({ length: Number(count) }, async (_, i) => (await sleep(i * 60), bot(i + 1))));
console.table(out);
process.exit(0);
