import "server-only";
import { createHash } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { type Db, getDb } from "@/server/db/client";
import { statementPasses, usageCounts, users } from "@/server/db/schema";
import { utcDay } from "./access";

/**
 * Single ($2.99) wallet statements. One is used only when a statement was really made; for 24 hours the same statement
 * can be made again at no cost (a restart, a closed tab). What was looked up is kept only as a fingerprint.
 */
const PASS_MS = 24 * 3_600_000;

export function statementKey(input: {
  chain: string;
  wallet: string;
  token: string | null;
  from: string;
  to: string;
}): string {
  return createHash("sha256")
    .update(
      ["crypy-statement", input.chain, input.wallet, input.token ?? "native", input.from, input.to]
        .join(":")
        .toLowerCase(),
    )
    .digest("hex");
}

export async function statementCredits(userId: string, options: { db?: Db } = {}): Promise<number> {
  const db = options.db ?? (await getDb());
  const [row] = await db.select({ n: users.statementCredits }).from(users).where(eq(users.id, userId));
  return row?.n ?? 0;
}

export async function hasStatementPass(userId: string, key: string, options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const rows = await db
    .select({ key: statementPasses.key })
    .from(statementPasses)
    .where(
      and(
        eq(statementPasses.userId, userId),
        eq(statementPasses.key, key),
        gt(statementPasses.expiresAt, options.now ?? new Date()),
      ),
    );
  return rows.length > 0;
}

/** Uses one single statement and opens its 24 hours, together. False when none is left. */
export async function useStatementCredit(
  userId: string,
  key: string,
  options: { db?: Db; now?: Date } = {},
): Promise<boolean> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  return db.transaction(async (tx) => {
    const taken = await tx
      .update(users)
      .set({ statementCredits: sql`${users.statementCredits} - 1` })
      .where(and(eq(users.id, userId), gt(users.statementCredits, 0)))
      .returning({ id: users.id });
    if (taken.length === 0) return false;
    const expiresAt = new Date(now.getTime() + PASS_MS);
    await tx
      .insert(statementPasses)
      .values({ userId, key, expiresAt })
      .onConflictDoUpdate({ target: [statementPasses.userId, statementPasses.key], set: { expiresAt } });
    return true;
  });
}

export async function pruneStatementPasses(options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  await db.delete(statementPasses).where(lt(statementPasses.expiresAt, options.now ?? new Date()));
}

export const ROWS_FEATURE = "wallet-statement-rows";

/** Pro: adds the movements a statement read to the day's count. */
export async function addStatementRows(subject: string, rows: number, options: { db?: Db; now?: Date } = {}) {
  if (rows <= 0) return;
  const db = options.db ?? (await getDb());
  await db
    .insert(usageCounts)
    .values({ subject, feature: ROWS_FEATURE, day: utcDay(options.now), count: rows })
    .onConflictDoUpdate({
      target: [usageCounts.subject, usageCounts.feature, usageCounts.day],
      set: { count: sql`${usageCounts.count} + ${rows}` },
    });
}
