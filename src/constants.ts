// Players per garden: one plot each. The deploy workflow reads this number and sends it as roomSize.
export const ROOM_MAX_CLIENTS = 6;
export const ROOM_NAME = "garden";
export const GAME_SLUG = process.env.BLOXITY_GAME_SLUG || "be-an-ant";

export const TICK_MS = 50; // simulation step
export const POSITIONS_MS = 50; // positions are passed on this soon after they arrive (each client sends ten a second)

// A dropped connection (WiFi blip, backgrounded tab) keeps its plot this long.
export const RECONNECT_SECONDS = 20;
// Saves: at once for purchases and rewards, else at most this often; failed ones are tried again.
export const SAVE_EVERY_MS = 60_000;
export const SAVE_RETRY_MS = 10_000;

export const NAME_MAX = 24;
export const LOOK_MAX = 3000; // the relayed Bloxity look (JSON)
export const MAX_PAYLOAD_BYTES = 16 * 1024; // a client message above this drops the connection
export const MAX_MESSAGES_PER_SECOND = 60;
