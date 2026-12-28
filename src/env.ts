// The one place Bloxity addresses come from: injected by the hosting, production only as a fallback.
export const boxity = {
  env: process.env.BLOXITY_ENV || "prod",
  apiUrl: (process.env.BLOXITY_API_URL || "https://api.bloxity.io").replace(/\/$/, ""),
  gameId: process.env.BLOXITY_GAME_ID || "",
  reportToken: process.env.BLOXITY_REPORT_TOKEN || "",
};
// Local-only sign-in for tests and `npm start`: the token "dev:<name>" is the account "dev_<name>".
export const DEV_AUTH = process.env.NODE_ENV !== "production";
