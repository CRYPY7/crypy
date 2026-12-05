import { type NextRequest } from "next/server";
import { getAddress } from "viem";
import { fail, ok } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedActivity, formatCursor } from "@/server/services/activity";
import { planApiChains, validChainsParam } from "@/server/services/chain-scope";
import { requestAccess } from "@/server/plans/access";
import { observe } from "@/server/outcomes/record";
import { classifyActivity } from "@/lib/outcomes/classify";

/**
 * GET /api/v1/address/{address}/activity?cursor=bsc:123,ethereum:456 — the wallet's transfers on every supported
 * chain, newest first, with the cursor for older ones. Optional ?chains=used|all|bsc,ethereum narrows the chains. Read-only, rate-limited, cached about a minute. Nothing stored.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return fail("INVALID_INPUT");
  const cursor = request.nextUrl.searchParams.get("cursor");
  if (cursor !== null && !/^[a-z0-9]+:\d+(,[a-z0-9]+:\d+)*$/.test(cursor)) return fail("INVALID_INPUT");
  const chainsParam = request.nextUrl.searchParams.get("chains");
  if (chainsParam !== null && !validChainsParam(chainsParam, "activity")) return fail("INVALID_INPUT");
  // Checked after the input: a malformed request costs nothing and gets a clear answer.
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const owner = getAddress(address.toLowerCase());
    // Owner decision 2026-12-05: free plans read only their networks.
    const access = await requestAccess(request);
    const chains = await planApiChains(owner, "activity", chainsParam, access.limits);
    if (chains === null) return fail("INVALID_INPUT");
    // Free plans: the newest activityRows transfers only, no older pages (owner decision 2026-12-05).
    if (cursor !== null && access.limits.activityOlderPages === 0) return fail("FORBIDDEN");
    const report = await observe("activity", () => cachedActivity(owner, cursor, chains), classifyActivity);
    if (access.limits.activityRows !== Infinity) {
      const transfers = report.transfers.slice(0, access.limits.activityRows);
      const more = transfers.length < report.transfers.length || formatCursor(report.chains) !== null;
      return ok({ ...report, transfers, next: more ? "pro" : null }, { sources: ["rpc", "alchemy"] });
    }
    return ok({ ...report, next: formatCursor(report.chains) }, { sources: ["rpc", "alchemy"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
