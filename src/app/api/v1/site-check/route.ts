import { type NextRequest } from "next/server";
import { hostFromInput } from "@/lib/site-check/domain";
import { classifyLists } from "@/lib/outcomes/classify";
import { fail, ok } from "@/server/http/response";
import { takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { checkSite } from "@/server/security/lists";

/**
 * GET /api/v1/site-check?host=app.example.com → Website Safety Check (X-02). Only a host name is accepted: the page
 * strips the path, query and fragment before asking. Nothing about the request is stored or logged.
 */
export async function GET(request: NextRequest) {
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const raw = request.nextUrl.searchParams.get("host") ?? "";
  const parsed = hostFromInput(raw);
  // A host only: anything with a path or query is refused, so no full link reaches the server by accident.
  if (!parsed.ok || raw.trim().toLowerCase() !== parsed.host) return fail("INVALID_INPUT");
  if (!(await takeDailyLookup(request, "siteChecksPerDay"))) return fail("DAILY_LIMIT");
  try {
    const result = await observe(
      "site-check",
      () => checkSite(parsed.host),
      (r) =>
        classifyLists({
          missing: Object.entries(r.lists)
            .filter(([, at]) => at === null)
            .map(([k]) => k),
        }),
    );
    return ok(result, { sources: ["metamask-eth-phishing-detect", "scamsniffer-scam-database"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
