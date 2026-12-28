import { schema, t, type SchemaType } from "@colyseus/schema";

// Only what a lobby or monitor wants to know. The garden itself travels as messages (see game/sim.js): the
// offline mode in the browser speaks the same ones.
export const GardenState = schema({ players: t.uint8().default(0) }, "GardenState");
export type GardenState = SchemaType<typeof GardenState>;
