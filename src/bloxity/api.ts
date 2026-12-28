import { boxity } from "../env.js";

// Calls to Bloxity with this game's report token. Without one (local play) every call is a quiet no-op.
export const hosted = !!(boxity.reportToken && boxity.gameId);

type Fetch = typeof fetch;
const real: Fetch = (...a) => fetch(...a);
let http = real;
// Test seam.
export const __setApiFetch = (f: Fetch | null): void => {
  http = f ?? real;
};

export class Refused extends Error {
  constructor(readonly status: number, path: string) {
    super(`HTTP ${status} on ${path}`);
  }
}
export async function call(method: "GET" | "POST", path: string, body?: unknown): Promise<any> {
  const res = await http(boxity.apiUrl + path, {
    method,
    headers: { "content-type": "application/json", ...(boxity.reportToken && { authorization: `Bearer ${boxity.reportToken}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Refused(res.status, path);
  return res.json().catch(() => ({}));
}
// Accounts are reported as "legion_<id>".
export const legion = (account: string) => `legion_${account.replace(/#m.*$/, "")}`;
export const reportable = (account: string) => !!account && !account.startsWith("dev_");

// Tries `fn` now and every `ms` until it works; a refusal (401, 403) ends it.
export function until(name: string, ms: number, fn: () => Promise<void>): void {
  const attempt = async () => {
    try {
      await fn();
    } catch (err) {
      console.warn(`[bloxity] ${name}:`, String(err));
      if (err instanceof Refused && (err.status === 401 || err.status === 403)) return;
      setTimeout(() => void attempt(), ms).unref();
    }
  };
  void attempt();
}
