import { type NextRequest } from "next/server";
import { hostFromInput, siteVerdict } from "@/lib/site-check/domain";
import { classifyLists } from "@/lib/outcomes/classify";
import { fail, ok } from "@/server/http/response";
import { takeDailyLookup } from "@/server/plans/daily";
import { observe } from "@/server/outcomes/record";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { domainAge } from "@/server/security/domain-age";
import { checkSite } from "@/server/security/lists";

/**
 * GET /api/v1/site-check?host=app.example.com → Website Safety Check (X-02). Only a host name is accepted: the page
 * strips the path, query and fragment before asking. Nothing about the request is stored or logged. The domain's
 * registration date comes from RDAP (server/security/domain-age.ts).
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
      async () => {
        // The registry lookup runs beside the list check and never holds it up past 3 seconds.
        const [site, age] = await Promise.all([checkSite(parsed.host), domainAge(parsed.host)]);
        const withAge = { ...site, age: site.known ? ({ status: "skipped" } as const) : age };
        return { ...withAge, verdict: siteVerdict(withAge) };
      },
      (r) =>
        classifyLists({
          missing: Object.entries(r.lists)
            .filter(([, at]) => at === null)
            .map(([k]) => k),
        }),
    );
    return ok(result, { sources: ["metamask-eth-phishing-detect", "scamsniffer-scam-database", "rdap"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
