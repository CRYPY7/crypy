import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { type Db, getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";

/** Takes prepaid Bulk scan credits in one statement (never below zero). False when there aren't enough. */
export async function takeScanCredits(userId: string, amount: number, options: { db?: Db } = {}): Promise<boolean> {
  if (amount <= 0) return true;
  const db = options.db ?? (await getDb());
  const rows = await db
    .update(users)
    .set({ scanCredits: sql`${users.scanCredits} - ${amount}` })
    .where(and(eq(users.id, userId), gte(users.scanCredits, amount)))
    .returning({ id: users.id });
  return rows.length > 0;
}

export async function returnScanCredits(userId: string, amount: number, options: { db?: Db } = {}) {
  if (amount <= 0) return;
  const db = options.db ?? (await getDb());
  await db
    .update(users)
    .set({ scanCredits: sql`${users.scanCredits} + ${amount}` })
    .where(eq(users.id, userId));
}
