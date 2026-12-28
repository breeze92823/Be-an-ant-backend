import { MongoClient, type Collection } from "mongodb";

// The players' saves. The server is the only writer. Rules:
//  - A save belongs to one session at a time: load() takes it over with a fresh key, and every write asks for
//    that key, so an old connection (another tab, another pod) can never overwrite newer progress.
//  - One save = one updateOne of the whole profile, so a purchase and its price can not come apart.
//  - A load that fails throws: the player is not let in with an empty nest that would then be saved.
export interface SaveDoc {
  _id: string; // Bloxity account id
  profile: Record<string, any>;
  name?: string;
  session?: string; // who may write
  usedBy?: string; // a guest save whose progress moved to this account
  createdAt?: Date;
  updatedAt?: Date;
}

let players: Collection<SaveDoc> | null = null;
let configured = false;

export async function connectDb(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[db] MONGODB_URI not set: progress is kept in memory until this process ends");
    return;
  }
  configured = true;
  const attempt = async (): Promise<void> => {
    try {
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
      await client.connect();
      players = client.db().collection<SaveDoc>("players");
      console.log("[db] connected to MongoDB");
    } catch (err) {
      console.warn("[db] connect failed, trying again in 10 s:", String(err));
      setTimeout(() => void attempt(), 10_000).unref();
    }
  };
  // Health checks must pass at once, so the server does not wait for the database.
  void attempt();
}

// Without a database (local play, tests): the same behaviour in memory.
const memory = new Map<string, SaveDoc>();
const memoryStore = {
  async findOneAndUpdate(filter: any, update: any) {
    const d = memory.get(filter._id);
    if (!d || (filter.usedBy && d.usedBy)) return null;
    Object.assign(d, structuredClone(update.$set));
    return structuredClone(d);
  },
  async updateOne(filter: any, update: any, options?: any) {
    const d = memory.get(filter._id);
    if (d && filter.session !== undefined && d.session !== filter.session) {
      if (options?.upsert) throw Object.assign(new Error("duplicate key"), { code: 11000 });
      return { matchedCount: 0, upsertedCount: 0 };
    }
    if (!d && !options?.upsert) return { matchedCount: 0, upsertedCount: 0 };
    const next: any = d ?? { _id: filter._id, session: filter.session, ...(update.$setOnInsert ?? {}) };
    Object.assign(next, structuredClone(update.$set ?? {}));
    for (const k of Object.keys(update.$unset ?? {})) delete next[k];
    memory.set(filter._id, next);
    return { matchedCount: d ? 1 : 0, upsertedCount: d ? 0 : 1 };
  },
};
type Store = Pick<typeof memoryStore, "findOneAndUpdate" | "updateOne">;
let override: Store | null = null;
export const __setStoreForTest = (s: Store | null) => (override = s);
export const __memory = memory;
export const __memoryStore = memoryStore;

function store(): Store {
  if (override) return override;
  if (players) return players as unknown as Store;
  if (configured) throw new Error("database not reachable");
  return memoryStore;
}

// The account's profile (null = never played), now writable only with `session`.
export async function loadSave(id: string, session: string): Promise<Record<string, any> | null> {
  const doc = await store().findOneAndUpdate({ _id: id }, { $set: { session } });
  return doc && !doc.usedBy ? doc.profile ?? null : null;
}

// "saved", or "lost" when another session has taken the save over. Throws when the database fails.
export async function writeSave(id: string, session: string, profile: object, name: string): Promise<"saved" | "lost"> {
  const now = new Date();
  try {
    const r = await store().updateOne({ _id: id, session }, { $set: { profile, name, updatedAt: now }, $setOnInsert: { createdAt: now } }, { upsert: true });
    return r.matchedCount || r.upsertedCount ? "saved" : "lost";
  } catch (err: any) {
    if (err?.code === 11000) return "lost"; // the document exists with another session
    throw err;
  }
}

// Guest progress follows a player who signs in: the first unused guest save is marked as used by the account
// (atomically, so it can never be copied twice) and returned.
export async function claimGuest(guests: string[], account: string): Promise<{ id: string; profile: Record<string, any> } | null> {
  for (const id of guests) {
    if (id === account) continue;
    const doc = await store().findOneAndUpdate({ _id: id, usedBy: { $exists: false } }, { $set: { usedBy: account } });
    if (doc?.profile) return { id, profile: doc.profile };
  }
  return null;
}
export async function unclaimGuest(id: string): Promise<void> {
  await store().updateOne({ _id: id }, { $unset: { usedBy: "" } });
}
