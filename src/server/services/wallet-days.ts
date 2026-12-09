import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray, lt } from "drizzle-orm";
import { type SavedDay, decodeDay, encodeDay } from "@/lib/portfolio/wallet-days";
import { type Db, getDb } from "@/server/db/client";
import { walletDayBalances } from "@/server/db/schema";

/**
 * Saved past-day balances of wallets (Portfolio history, task 6). The address is never stored: rows are keyed by a
 * one-way hash of it, so the table can't be read back as a list of wallets. Rows unused for 120 days are removed.
 */
const KEEP_MS = 120 * 86_400_000;

export function walletKey(wallet: string): string {
  return createHash("sha256").update(`crypy:wallet-day:v1:${wallet.toLowerCase()}`).digest("hex");
}

export async function readWalletDays(
  chain: string,
  wallet: string,
  days: string[],
  db?: Db,
): Promise<Map<string, SavedDay>> {
  const out = new Map<string, SavedDay>();
  if (days.length === 0) return out;
  const conn = db ?? (await getDb());
  const key = walletKey(wallet);
  const where = and(
    eq(walletDayBalances.chain, chain),
    eq(walletDayBalances.walletKey, key),
    inArray(walletDayBalances.day, days),
  );
  const rows = await conn.select().from(walletDayBalances).where(where);
  for (const r of rows) {
    const day = decodeDay(r);
    if (day) out.set(r.day, day);
  }
  if (rows.length) await conn.update(walletDayBalances).set({ usedAt: new Date() }).where(where);
  return out;
}

export async function saveWalletDay(chain: string, wallet: string, day: string, value: SavedDay, db?: Db) {
  const conn = db ?? (await getDb());
  const row = { chain, walletKey: walletKey(wallet), day, ...encodeDay(value), usedAt: new Date() };
  await conn
    .insert(walletDayBalances)
    .values(row)
    .onConflictDoUpdate({
      target: [walletDayBalances.chain, walletDayBalances.walletKey, walletDayBalances.day],
      set: { checked: row.checked, balances: row.balances, usedAt: row.usedAt },
    });
}

/** Housekeeping: rows nobody asked for in 120 days. */
export async function pruneWalletDays(now = Date.now(), db?: Db) {
  const conn = db ?? (await getDb());
  await conn.delete(walletDayBalances).where(lt(walletDayBalances.usedAt, new Date(now - KEEP_MS)));
}
