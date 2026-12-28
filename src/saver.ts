import { randomUUID } from "node:crypto";

import { SAVE_EVERY_MS, SAVE_RETRY_MS } from "./constants.js";
import { writeSave } from "./db.js";

// Keeps one player's progress stored: one write at a time, the newest state wins, failures are tried again
// (also after the player has left) until they succeed or another session owns the save.
export class Saver {
  readonly session = randomUUID();
  private dirty = false;
  private running: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private last = Date.now();
  lost = false;

  constructor(readonly account: string, private read: () => { profile: object; name: string }, private onLost: () => void) {
    if (account) savers.add(this);
  }

  // now = store at once (purchases, rewards); otherwise within SAVE_EVERY_MS.
  touch(now = false): void {
    if (!this.account || this.lost) return;
    this.dirty = true;
    if (now) void this.flush();
    else this.plan(Math.max(0, this.last + SAVE_EVERY_MS - Date.now()));
  }
  private plan(ms: number): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, ms);
    this.timer.unref();
  }

  // Resolves once everything known at the time of the call is stored (or has failed once more).
  async flush(): Promise<void> {
    while (this.running) await this.running;
    if (!this.dirty || this.lost || !this.account) return;
    this.dirty = false;
    const { profile, name } = this.read();
    this.running = writeSave(this.account, this.session, structuredClone(profile), name)
      .then((r) => {
        this.last = Date.now();
        if (r === "lost") {
          this.lost = true;
          this.onLost();
        }
      })
      .catch((err) => {
        console.warn("[save] failed, will retry:", this.account, String(err));
        this.dirty = true;
        this.plan(SAVE_RETRY_MS);
      })
      .finally(() => (this.running = null));
    await this.running;
  }

  // The player has gone: store, and forget once that worked.
  async close(): Promise<void> {
    this.touch(true);
    await this.flush();
    if (!this.dirty) savers.delete(this);
  }
  get pending(): boolean {
    return this.dirty && !this.lost;
  }
}

const savers = new Set<Saver>();
export const flushAll = () => Promise.all([...savers].map((s) => s.close()));
// Unsaved progress of an account that left this process while the database was down.
export const pendingFor = (account: string) => [...savers].find((s) => s.account === account && s.pending) ?? null;
