# Be an Ant (game server)

Colyseus 0.18 + MongoDB + TypeScript. Client: `../Be-an-ant`.

- `npm start` (port 2567), `npm test`, `npm run build`. `LATENCY=150 npm start` delays messages. `npm run bots -- 4 30` adds players without a screen.
- One room, `garden` (`src/rooms/GardenRoom.ts`), `ROOM_MAX_CLIENTS = 6`, one plot each. The deploy workflow reads that number and sends it as `roomSize`; never send `seatCap`.
- `src/game/` is a **copy** of the client's `src/game/` (made by `npm run sync` there). Never edit it here. `sim.js` decides everything: food, lifting, deliveries, Cookies, XP, hatching, purchases, quests, rewards, speed and distance checks.
- The sim holds several zones; it tells players only about the zone they are in (`tell`), and `movedByZone()` splits positions the same way. Saves are version 2; `readProfile` upgrades version 1.
- The room only carries messages: `hello` -> `welcome`, `video` / `double` / `extra-spin` (ads) are handled here, everything else goes to the sim.

## Rules that must hold
- **Identity** (`auth.ts`): the client sends only its Bloxity token; the account is what Bloxity answers. Never use an id from a client. No token or a refused one = guest, not saved. Bloxity unreachable = the join fails and the client retries. `dev:<name>` tokens work only outside production.
- **Saves** (`db.ts`, `saver.ts`): one document per account, written whole in one update, only by the session that loaded it last. Stored at once after purchases and rewards, otherwise within 60 s, and on leaving. A failed load refuses the join, so it can not overwrite a save. A failed write is retried, also after the player has left.
- **Guest progress**: `carriedFrom` saves are copied once, only into an account without progress.
- A dropped player keeps the plot for 20 s; after that, loads fall to the ground.
- No premium currency of any kind.

## Bloxity (`src/bloxity/`)
Runs only with `BLOXITY_REPORT_TOKEN` and `BLOXITY_GAME_ID` (injected by the hosting). `declare.ts` lists knobs, boards, stats, ribbons and video items: **ids are permanent**. `index.ts` follows live event values, sends scores every 20 s and stats every 60 s, gives ribbons, and checks every ad token before a reward. All numbers come from the sim, never from a client. `legion-room-reporter.ts` is Bloxity's own file; leave it as it is.
