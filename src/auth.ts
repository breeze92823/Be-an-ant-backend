import { randomUUID } from "node:crypto";

import { DEV_AUTH, boxity } from "./env.js";
import { GAME_SLUG, NAME_MAX } from "./constants.js";

// Who a player is. The client sends only its Bloxity token; Bloxity says whose it is. Anything else the
// client claims (ids above all) is ignored.
export interface Identity {
  account: string; // Bloxity account id, "" = a guest nobody vouches for (never saved)
  name: string; // from Bloxity when verified, else what the guest calls itself
  outfitKey: string;
  carriedFrom: string[]; // Bloxity guest ids this browser played as before signing in
}

const cleanName = (raw: unknown, fallback: string): string => {
  const s = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, NAME_MAX) : "";
  return s || fallback;
};
const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);

type Fetch = typeof fetch;
const real: Fetch = (...a) => fetch(...a);
let http = real;
// Test seam.
export const __setFetch = (f: Fetch | null): void => {
  http = f ?? real;
};

export class AuthUnavailable extends Error {}

// A refused token is a guest. A Bloxity that can not be reached throws AuthUnavailable, so the client tries
// again instead of playing on as a guest while its real save waits.
export async function identify(token: unknown, guestName: unknown): Promise<Identity> {
  const guest: Identity = { account: "", name: cleanName(guestName, `Ant ${randomUUID().slice(0, 4)}`), outfitKey: "", carriedFrom: [] };
  if (typeof token !== "string" || !token || token.length > 4096) return guest;
  if (DEV_AUTH && token.startsWith("dev:")) {
    const [, id, from] = token.split(":");
    return isId(id) ? { ...guest, account: `dev_${id}`, carriedFrom: isId(from) ? [`dev_${from}`] : [] } : guest;
  }
  let res: Response;
  try {
    res = await http(`${boxity.apiUrl}/v1/auth/game-token/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ gameSlug: GAME_SLUG }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new AuthUnavailable(String(err));
  }
  if (res.status >= 500) throw new AuthUnavailable(`HTTP ${res.status}`);
  if (!res.ok) return guest;
  const body = (await res.json().catch((): null => null)) as any;
  const id = body?.user?._id;
  if (!body || body.valid === false || !isId(id)) return guest;
  return {
    account: id,
    name: cleanName(body.user.displayName || body.user.username, guest.name),
    outfitKey: typeof body.user.outfitKey === "string" ? body.user.outfitKey.slice(0, 1000) : "",
    carriedFrom: Array.isArray(body.carriedFrom) ? body.carriedFrom.filter(isId).slice(0, 5) : [],
  };
}
