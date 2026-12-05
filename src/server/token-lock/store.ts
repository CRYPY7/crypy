import "server-only";
import { and, asc, eq } from "drizzle-orm";
import type { LockEvent } from "@/lib/token-lock/events";
import { type Db, getDb } from "@/server/db/client";
import { lockEvents } from "@/server/db/schema";
import { readCursor, saveCursor } from "@/server/token-creator/store";

/** Token and LP Lock history (schema.ts, lock_events), as read from the lock contracts' events. */
export type LockEventRow = typeof lockEvents.$inferSelect;

/** The lock reader's cursor shares the Token Creator cursor table under its own key. */
const cursorKey = (chain: string) => `${chain}:lock`;

export const readLockCursor = (chain: string, options: { db?: Db } = {}) => readCursor(cursorKey(chain), options);
export const saveLockCursor = (chain: string, block: bigint, options: { db?: Db } = {}) =>
  saveCursor(cursorKey(chain), block, options);

/** Saves an event once (rounds may overlap after a restart). */
export async function saveLockEvent(
  entry: LockEvent & { chain: string; lock: string; txHash: string; logIndex: number; block: bigint; at: Date },
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDb());
  await db
    .insert(lockEvents)
    .values({ ...entry, lock: entry.lock.toLowerCase(), txHash: entry.txHash.toLowerCase() })
    .onConflictDoNothing();
}

/** One lock's history, oldest first (at most 200 events). */
export async function lockHistory(chain: string, lock: string, lockId: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  return db
    .select()
    .from(lockEvents)
    .where(and(eq(lockEvents.chain, chain), eq(lockEvents.lock, lock.toLowerCase()), eq(lockEvents.lockId, lockId)))
    .orderBy(asc(lockEvents.block), asc(lockEvents.logIndex))
    .limit(200);
}
