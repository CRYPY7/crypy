import "server-only";
import type { NextRequest } from "next/server";
import type { Limits } from "@/lib/plans/plans";
import { requestAccess, takeUse, usedToday } from "./access";

/**
 * Test runs only (playwright.config.ts): end-to-end tests open hundreds of pages from a few test addresses, so the
 * daily allowances (deep checks, single-lookup tools) would end a run halfway. The plan views (shorter token report,
 * last 20 transactions, free networks) still apply. Never set in production.
 */
export function dailyCapsOff(): boolean {
  return process.env.CRYPY_TEST_NO_DAILY_CAPS === "1";
}

type DailyLimit =
  | "contractReadsPerDay"
  | "pastReadsPerDay"
  | "writeTestsPerDay"
  | "blockLookupsPerDay"
  | "siteChecksPerDay"
  | "txPreviewsPerDay";

/**
 * Owner decision 2026-12-05: single lookups that read a blockchain or a data service have a daily cap on free plans
 * (Pro: none). Takes one use of `limit` for this request's visitor or account; false when today's uses are spent. A
 * counting problem lets the request through: a database hiccup must not lock people out.
 */
export async function takeDailyLookup(request: NextRequest, limit: DailyLimit): Promise<boolean> {
  if (dailyCapsOff()) return true;
  try {
    const access = await requestAccess(request);
    const max: Limits[DailyLimit] = access.limits[limit];
    return await takeUse(access.subject, limit, max);
  } catch (error) {
    // Let it through, but leave a trace: a counting outage shouldn't go unnoticed.
    console.warn(`[daily-limit] ${limit} check failed, allowed: ${error instanceof Error ? error.name : "error"}`);
    return true;
  }
}

/** Today's uses of `limit` and the plan's cap (Infinity = none), for a "used today" counter. null when unknown. */
export async function dailyLookupUsage(
  request: NextRequest,
  limit: DailyLimit,
): Promise<{ used: number; max: number | null } | null> {
  try {
    const access = await requestAccess(request);
    const max = access.limits[limit];
    if (max === Infinity) return { used: 0, max: null };
    return { used: await usedToday(access.subject, limit), max };
  } catch {
    return null;
  }
}
