import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { type Db, getDb } from "@/server/db/client";
import { createdTokens, tokenCreatorCursors } from "@/server/db/schema";

/** Tokens created with CRYPY's factories, as read from their TokenCreated events (schema.ts, created_tokens). */
export type CreatedToken = typeof createdTokens.$inferSelect;

export interface NewCreatedToken {
  chain: string;
  token: string;
  creator: string;
  kind: "standard" | "tax";
  factory: string;
  txHash: string;
  block: bigint;
  feePaid: string;
  passUsed: boolean;
  createdAt: Date;
  explorer: "off" | "pending";
}

/** Saves a creation once (the event reader and the result page may both find it); returns the saved row. */
export async function saveCreated(
  entry: NewCreatedToken,
  options: { db?: Db; now?: Date } = {},
): Promise<CreatedToken> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const row = {
    ...entry,
    chain: entry.chain,
    token: entry.token.toLowerCase(),
    creator: entry.creator.toLowerCase(),
    factory: entry.factory.toLowerCase(),
    txHash: entry.txHash.toLowerCase(),
    // First attempt about a minute after the block: explorers need the block indexed first.
    nextTryAt: new Date(now.getTime() + 60_000),
    seenAt: now,
  };
  await db.insert(createdTokens).values(row).onConflictDoNothing();
  const [saved] = await db
    .select()
    .from(createdTokens)
    .where(and(eq(createdTokens.chain, row.chain), eq(createdTokens.token, row.token)));
  return saved;
}

export async function findCreated(chain: string, token: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select()
    .from(createdTokens)
    .where(and(eq(createdTokens.chain, chain), eq(createdTokens.token, token.toLowerCase())));
  return row ?? null;
}

export async function findCreatedByTx(chain: string, txHash: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select()
    .from(createdTokens)
    .where(and(eq(createdTokens.chain, chain), eq(createdTokens.txHash, txHash.toLowerCase())));
  return row ?? null;
}

/** A wallet's tokens, newest first (at most `limit`). */
export async function createdBy(creator: string, limit = 100, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  return db
    .select()
    .from(createdTokens)
    .where(eq(createdTokens.creator, creator.toLowerCase()))
    .orderBy(desc(createdTokens.createdAt))
    .limit(limit);
}

/** Tokens whose verification is due now, oldest first. */
export async function dueForVerification(
  limit: number,
  options: { db?: Db; now?: Date; chains?: readonly string[] } = {},
) {
  const db = options.db ?? (await getDb());
  return db
    .select()
    .from(createdTokens)
    .where(
      and(
        isNotNull(createdTokens.nextTryAt),
        lte(createdTokens.nextTryAt, options.now ?? new Date()),
        options.chains ? inArray(createdTokens.chain, [...options.chains]) : undefined,
      ),
    )
    .orderBy(asc(createdTokens.nextTryAt))
    .limit(limit);
}

export async function updateVerification(
  chain: string,
  token: string,
  set: Partial<Pick<CreatedToken, "sourcify" | "explorer" | "explorerGuid" | "attempts" | "nextTryAt" | "lastError">>,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDb());
  await db
    .update(createdTokens)
    .set(set)
    .where(and(eq(createdTokens.chain, chain), eq(createdTokens.token, token.toLowerCase())));
}

/**
 * Queues explorer verification for tokens saved while it was off (explorer "off"), once the owner turns it on: they
 * become "pending" with a fresh attempt count, due now. Returns how many were queued. Rows already pending, submitted,
 * verified or failed are left alone.
 */
export async function requeueExplorer(options: { db?: Db; now?: Date } = {}): Promise<number> {
  const db = options.db ?? (await getDb());
  const queued = await db
    .update(createdTokens)
    .set({ explorer: "pending", explorerGuid: null, attempts: 0, nextTryAt: options.now ?? new Date() })
    .where(eq(createdTokens.explorer, "off"))
    .returning({ token: createdTokens.token });
  return queued.length;
}

/** Verifications that kept failing for 24 hours (admin page). */
export async function failedVerifications(limit = 50, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const rows = await db.select().from(createdTokens).orderBy(desc(createdTokens.createdAt)).limit(500);
  return rows.filter((r) => r.sourcify === "failed" || r.explorer === "failed").slice(0, limit);
}

export async function readCursor(chain: string, options: { db?: Db } = {}): Promise<bigint | null> {
  const db = options.db ?? (await getDb());
  const [row] = await db.select().from(tokenCreatorCursors).where(eq(tokenCreatorCursors.chain, chain));
  return row?.lastBlock ?? null;
}

export async function saveCursor(chain: string, block: bigint, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  await db
    .insert(tokenCreatorCursors)
    .values({ chain, lastBlock: block, updatedAt: new Date() })
    .onConflictDoUpdate({ target: tokenCreatorCursors.chain, set: { lastBlock: block, updatedAt: new Date() } });
}
