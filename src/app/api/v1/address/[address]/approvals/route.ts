import { type NextRequest } from "next/server";
import { getAddress } from "viem";
import { fail, ok } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedApprovals } from "@/server/services/approvals";
import { planApiChains, validChainsParam } from "@/server/services/chain-scope";
import { requestAccess } from "@/server/plans/access";
import { observe } from "@/server/outcomes/record";
import { classifyApprovals } from "@/lib/outcomes/classify";

/**
 * GET /api/v1/address/{address}/approvals — a wallet's approvals on every supported chain, each allowance read
 * on-chain, with risks. Optional ?chains=used|all|bsc,ethereum narrows the chains (default: all). Read-only, rate-limited, cached about 20 seconds. Nothing is stored.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return fail("INVALID_INPUT");
  const chainsParam = request.nextUrl.searchParams.get("chains");
  if (chainsParam !== null && !validChainsParam(chainsParam, "approvals")) return fail("INVALID_INPUT");
  // Checked after the input: a malformed request costs nothing and gets a clear answer.
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const owner = getAddress(address.toLowerCase());
    // Owner decision 2026-12-05: free plans read only their networks.
    const access = await requestAccess(request);
    const chains = await planApiChains(owner, "approvals", chainsParam, access.limits);
    if (chains === null) return fail("INVALID_INPUT");
    // Owner decision 2026-12-08: the full-history search is Pro only.
    const report = await observe(
      "approvals",
      () => cachedApprovals(owner, chains, "page", access.limits.fullApprovalHistory),
      classifyApprovals,
    );
    return ok(report, { sources: ["rpc", "goplus"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
