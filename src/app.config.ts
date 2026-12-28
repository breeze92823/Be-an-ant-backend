import cors from "cors";
import { WebSocketTransport, defineRoom, defineServer, monitor, playground } from "colyseus";

import { MAX_PAYLOAD_BYTES, ROOM_NAME } from "./constants.js";
import { GardenRoom } from "./rooms/GardenRoom.js";

const server = defineServer({
  transport: new WebSocketTransport({ maxPayload: MAX_PAYLOAD_BYTES }),
  rooms: {
    [ROOM_NAME]: defineRoom(GardenRoom),
  },
  express: (app) => {
    // Readiness/liveness probe required by Bloxity hosting: answers at once, whatever the database does.
    app.get("/health", (_req, res) => {
      res.sendStatus(200);
    });
    app.use(cors({ origin: process.env.CLIENT_ORIGIN || "*" }));
    // Dev-only tooling, never in production.
    if (process.env.NODE_ENV !== "production") {
      app.use("/monitor", monitor());
      app.use("/", playground());
    }
  },
});

export default server;
