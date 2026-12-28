import "./setup.js";
import assert from "assert";
import { existsSync, readFileSync, readdirSync } from "fs";

import * as R from "../src/game/rules.js";
// @ts-ignore: shared with the client's tests
import { run } from "./run-cases.mjs";

const cases = JSON.parse(readFileSync(new URL("./rules-cases.json", import.meta.url), "utf8"));
describe("rules shared with the client", () => {
  it("gives the same answers for every single rule", () => {
    for (const c of cases.calls) assert.deepStrictEqual(JSON.parse(JSON.stringify((R as any)[c.fn](...c.args))), c.out, c.fn);
  });
  for (const s of cases.stories) it(`plays the same story: ${s.name}`, () => assert.deepStrictEqual(run(R, s), s.end));
  it("has the same files as the client next door", function () {
    const client = new URL("../../Be-an-ant/src/game/", import.meta.url);
    if (!existsSync(client)) return this.skip(); // CI checks out this repo alone
    for (const f of readdirSync(client)) assert.strictEqual(readFileSync(new URL(`../src/game/${f}`, import.meta.url), "utf8"), readFileSync(new URL(f, client), "utf8"), `${f}: run npm run sync in the client`);
  });
});
