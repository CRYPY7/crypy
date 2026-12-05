import "server-only";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { countToday } from "@/server/health/counters";
import { isCrawler } from "@/lib/crawler";
import { clientKey, pageLimiter } from "./rate-limit";

export type PageAccess = "ok" | "limited" | "crawler";

/**
 * For pages that call blockchain providers: known crawlers get no lookups at all (S3, B-021 follow-up), and every
 * visitor is rate-limited, so bots can't drain the free quotas.
 */
export async function pageAccess(): Promise<PageAccess> {
  // The limiter reads the clock, so this must run per request, never during prerendering.
  await connection();
  const list = await headers();
  if (isCrawler(list.get("user-agent"))) {
    countToday("pages.crawler");
    return "crawler";
  }
  if (!pageLimiter(clientKey(list)).allowed) {
    countToday("pages.limited");
    return "limited";
  }
  // U2: browsers that ran CRYPY's scripts before carry the crypy_js marker (navigation-progress.tsx); a first visit
  // doesn't yet, so "no script" also holds new visitors' first page. Counts only.
  countToday((await cookies()).get("crypy_js")?.value === "1" ? "pages.browser" : "pages.noScript");
  return "ok";
}
