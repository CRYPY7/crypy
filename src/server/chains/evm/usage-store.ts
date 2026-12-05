import "server-only";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { providerUsage } from "@/server/db/schema";
import { monthDays } from "./alchemy-budget";
import { PROVIDER_PLANS } from "./provider-plans";
import { setAlchemyMonthUsage, setPlanMonthUsage, syncUsage, usageToSave } from "./providers";

/**
 * Keeps the free-plan counters in the database (provider_usage), saved every minute by every process. Each process
 * adds what it counted since its last save, then takes today's totals back (S4: the website and the worker service
 * run side by side and share one daily budget). Without it a restart (every update) would start the day from zero, and
 * Alchemy's limit couldn't follow the monthly plan. Numbers and host names only.
 */

/** Units each provider spent before today this month, as saved; also tells the meter (Alchemy and the extra plans). */
async function refreshMonth(now: number): Promise<void> {
  const { today, monthStart } = monthDays(now);
  const db = await getDb();
  const rows = await db
    .select({
      provider: providerUsage.provider,
      units: sql<string | number | null>`coalesce(sum(${providerUsage.units}), 0)`,
    })
    .from(providerUsage)
    .where(and(gte(providerUsage.day, monthStart), lt(providerUsage.day, today)))
    .groupBy(providerUsage.provider);
  const byProvider = new Map(rows.map((row) => [row.provider, Number(row.units ?? 0)]));
  setAlchemyMonthUsage(today, byProvider.get("alchemy") ?? 0);
  for (const name of Object.keys(PROVIDER_PLANS)) setPlanMonthUsage(today, name, byProvider.get(name) ?? 0);
}

/** Adds this process's new counts, takes today's totals of all processes back, and refreshes the month. */
export async function saveProviderUsage(now = Date.now()): Promise<void> {
  const { today } = monthDays(now);
  const { rows, snapshot } = usageToSave();
  const db = await getDb();
  if (rows.length > 0)
    await db
      .insert(providerUsage)
      .values(rows.map((row) => ({ ...row, updatedAt: new Date(now) })))
      .onConflictDoUpdate({
        target: [providerUsage.day, providerUsage.provider],
        set: {
          requests: sql`${providerUsage.requests} + excluded.requests`,
          units: sql`${providerUsage.units} + excluded.units`,
          backgroundUnits: sql`${providerUsage.backgroundUnits} + excluded.background_units`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  const totals = await db.select().from(providerUsage).where(eq(providerUsage.day, today));
  syncUsage(totals, snapshot);
  await refreshMonth(now);
}

/** Keeps about 13 months (enough to compare months); run with the hourly housekeeping. */
export async function pruneProviderUsage(now = Date.now()): Promise<void> {
  const cutoff = new Date(now - 400 * 86_400_000).toISOString().slice(0, 10);
  const db = await getDb();
  await db.delete(providerUsage).where(lt(providerUsage.day, cutoff));
}

/** Test helper (nothing to reset since S4; kept for the tests that call it). */
export function resetUsageStore(): void {}
