import "./env.js";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// One test server for every file: booting the app twice in one run breaks the second boot.
let server: Promise<ColyseusTestServer<any>> | null = null;
export const garden = () => (server ??= boot(appConfig as any));

// A connected player that remembers what it was told.
export class Tester {
  got: { type: string; msg: any }[] = [];
  me: any = null;
  id = "";
  welcome: any = null;
  constructor(readonly room: any, readonly server: any) {
    room.onMessage("*", (type: string, msg: any) => {
      this.got.push({ type, msg });
      if (type === "welcome") {
        this.welcome = msg;
        this.id = msg.id;
        this.me = msg.me;
      }
      if (type === "me") this.me = msg;
    });
  }
  of = (type: string) => this.got.filter((g) => g.type === type).map((g) => g.msg);
  get body() {
    return this.server.sim.players.get(this.id);
  }
  send(type: string, msg?: any) {
    this.room.send(type, msg);
  }
  // Puts the body somewhere without walking there (tests of rules, not of movement).
  place(x: number, z: number) {
    Object.assign(this.body, { x, z, budget: 0, budgetAt: Date.now() });
  }
  async until(check: () => any, ms = 1500) {
    for (let t = 0; t < ms; t += 10) {
      const v = check();
      if (v) return v;
      await sleep(10);
    }
    throw new Error("timed out waiting");
  }
}
export async function enter(room: any, options: any = {}) {
  const colyseus = await garden();
  const t = new Tester(await colyseus.connectTo(room, options), room);
  t.send("hello");
  await t.until(() => t.welcome);
  return t;
}
