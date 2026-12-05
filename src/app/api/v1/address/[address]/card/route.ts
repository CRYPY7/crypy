import { type NextRequest } from "next/server";
import { getAddress } from "viem";
import { cardImage } from "@/lib/share/card-image";
import { addressCardText } from "@/lib/share/card-text";
import { fail } from "@/server/http/response";
import { clientKey, searchLimiter } from "@/server/rate-limit";
import { cachedApprovals } from "@/server/services/approvals";
import { apiChains } from "@/server/services/chain-scope";

/**
 * GET /api/v1/address/{address}/card — F-237: a PNG summary of the wallet's approvals check on the chains it uses
 * (the same cached check the Approvals tab shows), with its date. Used as the page's preview image and for sharing.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return fail("INVALID_INPUT");
  const limit = searchLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  try {
    const owner = getAddress(address.toLowerCase());
    const chains = await apiChains(owner, "approvals", "used");
    if (chains === null) return fail("INVALID_INPUT");
    const report = await cachedApprovals(owner, chains);
    const text = addressCardText({
      address: owner,
      chains: report.chains.length,
      approvals: report.summary.total,
      attention: report.summary.attention,
      malicious: report.summary.malicious,
      unlimited: report.summary.unlimited,
      checkedAt: new Date(report.checkedAt).toISOString(),
    });
    return cardImage(text, 300);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
