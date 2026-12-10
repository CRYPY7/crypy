import "server-only";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { countToday } from "@/server/health/counters";
import { BROWSER_MARKER } from "@/lib/browser-marker";
import { isCrawler } from "@/lib/crawler";
import { clientKey, pageLimiter } from "./rate-limit";

export type PageAccess = "ok" | "limited" | "crawler" | "unmarked";

/**
 * For pages that call blockchain providers: known crawlers get no lookups at all (S3, B-021 follow-up), and every
 * visitor is rate-limited. Lookups start only for a browser that runs scripts, so bots can't drain the free quotas.
 */
export async function pageAccess(): Promise<PageAccess> {
  // The limiter reads the clock, so this must run per request, never during prerendering.
  await connection();
  const list = await headers();
  if (isCrawler(list.get("user-agent"))) {
    countToday("pages.crawler");
    return "crawler";
  }
  // Owner request 2026-12-10: programs that only download pages (no scripts, so no marker) were about 98% of result
  // pages and used up the day's free data. They get a page that a real browser passes by itself (BrowserCheck).
  if ((await cookies()).get(BROWSER_MARKER)?.value !== "1") {
    countToday("pages.noScript");
    return "unmarked";
  }
  if (!pageLimiter(clientKey(list)).allowed) {
    countToday("pages.limited");
    return "limited";
  }
  countToday("pages.browser");
  return "ok";
}
