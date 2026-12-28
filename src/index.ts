import { listen } from "@colyseus/tools";

import app from "./app.config.js";
import * as bloxity from "./bloxity/index.js";
import { connectDb } from "./db.js";
import { flushAll } from "./saver.js";
import { installRoomReporter } from "./legion-room-reporter.js";

await connectDb(); // never blocks or throws: it keeps trying in the background
app.onShutdown(async () => {
  await flushAll(); // progress first, then the reports
  await bloxity.stop();
});
// Local tests: `LATENCY=150 npm start` delays every message by that many ms.
if (process.env.NODE_ENV !== "production" && Number(process.env.LATENCY) > 0) app.simulateLatency(Number(process.env.LATENCY));
await listen(app); // PORT, or 2567
installRoomReporter(); // no-op outside Bloxity hosting
bloxity.start(); // likewise
