import type { NextRequest } from "next/server";
import { z } from "zod";
import { liveChains } from "@/config/chains";
import { PNL_RANGES, PNL_RANGE_DAYS, type PnlRange } from "@/lib/portfolio/realized";
import { extraList, planChains } from "@/lib/plans/plans";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { archiveLimiter, clientKey } from "@/server/rate-limit";
import { walletRealized } from "@/server/services/realized-pnl";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const body = z.strictObject({
  chain: z.string().regex(/^[a-z0-9-]{2,20}$/),
  range: z.enum(PNL_RANGES as [PnlRange, ...PnlRange[]]),
  /** The visitor's other saved wallets: transfers with them are moves, not sales. */
  own: z.array(z.string().regex(ADDRESS)).max(50),
  /** The networks the person adds, comma-separated; the plan decides how many count (as on the Portfolio reading). */
  extra: z
    .string()
    .regex(/^[a-z0-9-]{2,20}(,[a-z0-9-]{2,20}){0,9}$/)
    .nullable()
    .optional(),
});

/**
 * POST /api/v1/address/{address}/realized — realized profit and loss (F-097) for one wallet on one network. Free
 * plans: the last 7 days (preview); Pro: 30 and 90 days. Read-only, rate-limited; addresses are not stored. POST only
 * because of the wallet list.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const { address } = await params;
  if (!ADDRESS.test(address)) return fail("INVALID_INPUT");
  const limit = archiveLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 8_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const { chain, range, own, extra } = parsed.data;
  try {
    const { limits } = await requestAccess(request);
    const capable = liveChains.filter((c) => c.family === "evm").map((c) => c.key);
    if (!planChains(limits, capable, extraList(extra)).includes(chain)) return fail("FORBIDDEN");
    if (PNL_RANGE_DAYS[range] > limits.realizedPnlDays) return ok({ status: "locked" }, { sources: [] });
    const answer = await walletRealized(chain, address, range, own);
    return ok(answer, { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
