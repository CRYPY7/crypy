import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { usageCounts } from "@/server/db/schema";
import { utcDay } from "@/server/plans/access";

/**
 * Contract Reader use, for the admin view: how many contracts were loaded and how many reads people started, per
 * chain and UTC day. Aggregate counts only (no address, visitor or account); kept with the other daily counts
 * (usage_counts, pruned after 7 days) under one fixed subject.
 */
export const METRIC_SUBJECT = "metric:contract-reader";
export type ContractMetric = "load" | "read" | "past" | "events" | "test";

/** Adds `count` to today's tally. Best-effort: never throws, never delays the answer. */
export function countContractUse(metric: ContractMetric, chain: string, count = 1): void {
  void (async () => {
    try {
      const db = await getDb();
      await db
        .insert(usageCounts)
        .values({ subject: METRIC_SUBJECT, feature: `${metric}:${chain}`, day: utcDay(), count })
        .onConflictDoUpdate({
          target: [usageCounts.subject, usageCounts.feature, usageCounts.day],
          set: { count: sql`${usageCounts.count} + ${count}` },
        });
    } catch {
      // Counting must never break the tool.
    }
  })();
}

export interface ContractMetricRow {
  day: string;
  chain: string;
  load: number;
  read: number;
  past: number;
  events: number;
  /** Write tab: transactions tested before sending. */
  test: number;
}

/** The last `days` days, newest first, one row per day and chain. */
export async function contractReaderMetrics(days = 7, now = new Date()): Promise<ContractMetricRow[]> {
  const db = await getDb();
  const since = utcDay(new Date(now.getTime() - (days - 1) * 86_400_000));
  const rows = await db
    .select({ day: usageCounts.day, feature: usageCounts.feature, count: usageCounts.count })
    .from(usageCounts)
    .where(and(eq(usageCounts.subject, METRIC_SUBJECT), gte(usageCounts.day, since)));
  return metricRows(rows);
}

/** Groups raw counts into rows. Exported for tests. */
export function metricRows(rows: { day: string; feature: string; count: number }[]): ContractMetricRow[] {
  const byKey = new Map<string, ContractMetricRow>();
  for (const row of rows) {
    const [metric, chain] = row.feature.split(":");
    if (!chain || !["load", "read", "past", "events", "test"].includes(metric!)) continue;
    const key = `${row.day}|${chain}`;
    const entry = byKey.get(key) ?? { day: row.day, chain, load: 0, read: 0, past: 0, events: 0, test: 0 };
    entry[metric as ContractMetric] += row.count;
    byKey.set(key, entry);
  }
  return [...byKey.values()].sort((a, b) => b.day.localeCompare(a.day) || a.chain.localeCompare(b.chain));
}
