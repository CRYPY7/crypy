import type { Limits } from "./plans";

/**
 * The daily-limited features shown on "Plan and usage" (Today tiles). Each is a real counter in usage_counts
 * (`feature`), with the plan limit it is counted against (`limit`). Features with no counter are left out, never
 * estimated.
 */
export const TODAY_COUNTERS = [
  { key: "serverScans", feature: "server-scan", limit: "serverScansPerDay" },
  { key: "deepChecks", feature: "deep-checks", limit: "deepChecksPerDay" },
  { key: "contractReads", feature: "contractReadsPerDay", limit: "contractReadsPerDay" },
  { key: "pastReads", feature: "pastReadsPerDay", limit: "pastReadsPerDay" },
  { key: "writeTests", feature: "writeTestsPerDay", limit: "writeTestsPerDay" },
  { key: "snapshots", feature: "holder-snapshot", limit: "snapshotsPerDay" },
  { key: "approvalHistories", feature: "approval-history", limit: "approvalHistoriesPerDay" },
  { key: "statements", feature: "wallet-statement", limit: "statementsPerDay" },
  { key: "discoveries", feature: "token-discovery", limit: "discoveriesPerDay" },
  { key: "siteChecks", feature: "siteChecksPerDay", limit: "siteChecksPerDay" },
  { key: "txPreviews", feature: "txPreviewsPerDay", limit: "txPreviewsPerDay" },
  { key: "blockLookups", feature: "blockLookupsPerDay", limit: "blockLookupsPerDay" },
] as const satisfies readonly { key: string; feature: string; limit: keyof Limits }[];

export type TodayKey = (typeof TODAY_COUNTERS)[number]["key"];

/** A tile's meter: used of the plan's limit, "no limit" (Infinity), or not on this plan (0). */
export function meter(
  used: number,
  limit: number,
):
  | { kind: "limited"; used: number; max: number; ratio: number }
  | {
      kind: "unlimited";
      used: number;
    }
  | { kind: "not-included" } {
  if (limit === Infinity) return { kind: "unlimited", used };
  if (limit <= 0) return { kind: "not-included" };
  const shown = Math.min(used, limit);
  return { kind: "limited", used: shown, max: limit, ratio: shown / limit };
}

const DAY = 86_400_000;

/**
 * Length in days of the current paid Pro period (for the "days left" bar): paid Pro payments replayed oldest first the
 * way the server credits them (a payment while Pro is active extends it; one after it ended starts a new period). The
 * period runs from the first payment of the latest run to `planUntil`. null when no payment explains the plan (e.g.
 * Pro given by the owner), so no bar is drawn rather than a made-up one.
 */
export function proPeriodDays(
  planUntil: string,
  payments: readonly {
    product: string;
    status: string;
    paidAt: string | null;
    createdAt: string;
    creditedDays: number | null;
  }[],
): number | null {
  const until = new Date(planUntil).getTime();
  const pro = payments
    .filter((p) => p.status === "paid" && p.product.startsWith("pro-") && (p.creditedDays ?? 0) > 0)
    .map((p) => ({ at: new Date(p.paidAt ?? p.createdAt).getTime(), days: p.creditedDays! }))
    .sort((x, y) => x.at - y.at);
  let start: number | null = null;
  let end = -Infinity;
  for (const p of pro) {
    if (p.at > end) start = p.at;
    end = Math.max(end, p.at) + p.days * DAY;
  }
  if (start === null || until <= start) return null;
  return Math.max(1, Math.round((until - start) / DAY));
}

/** "3 min ago" / "2 h ago" / "yesterday" style text, from Intl.RelativeTimeFormat. */
export function relativeTime(iso: string, locale: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(seconds, "second");
  if (abs < 3600) return format.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), "hour");
  if (abs < 30 * 86_400) return format.format(Math.round(seconds / 86_400), "day");
  if (abs < 365 * 86_400) return format.format(Math.round(seconds / (30 * 86_400)), "month");
  return format.format(Math.round(seconds / (365 * 86_400)), "year");
}

/** Sum of paid payments in US cents (the price at the time of payment), for the "Total paid" line. */
export function totalPaidCents(payments: readonly { status: string; cents: number }[]): number {
  return payments.reduce((sum, p) => sum + (p.status === "paid" ? p.cents : 0), 0);
}
