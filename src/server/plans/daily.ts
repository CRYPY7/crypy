import "server-only";
import type { NextRequest } from "next/server";
import type { Limits } from "@/lib/plans/plans";
import { requestAccess, takeUse } from "./access";

/**
 * Test runs only (playwright.config.ts): end-to-end tests open hundreds of pages from a few test addresses, so the
 * daily allowances (deep checks, single-lookup tools) would end a run halfway. The plan views (shorter token report,
 * last 20 transactions, free networks) still apply. Never set in production.
 */
export function dailyCapsOff(): boolean {
  return process.env.CRYPY_TEST_NO_DAILY_CAPS === "1";
}

type DailyLimit = "contractReadsPerDay" | "blockLookupsPerDay" | "siteChecksPerDay" | "txPreviewsPerDay";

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
  } catch {
    return true;
  }
}
