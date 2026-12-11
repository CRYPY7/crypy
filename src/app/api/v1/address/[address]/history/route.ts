import type { NextRequest } from "next/server";
import { z } from "zod";
import { liveChains } from "@/config/chains";
import { HISTORY_RANGES, MAX_HISTORY_TOKENS, RANGE_DAYS } from "@/lib/portfolio/history";
import { extraList, planChains } from "@/lib/plans/plans";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess } from "@/server/plans/access";
import { archiveLimiter, clientKey } from "@/server/rate-limit";
import { walletHistory } from "@/server/services/portfolio-history";

const body = z.strictObject({
  chain: z.string().regex(/^[a-z0-9-]{2,20}$/),
  range: z.enum(HISTORY_RANGES as [string, ...string[]]),
  /** Tokens held now (from the Portfolio reading), with their decimals. */
  tokens: z
    .array(
      z.strictObject({ address: z.string().regex(/^0x[0-9a-fA-F]{40}$/), decimals: z.number().int().min(0).max(36) }),
    )
    .max(MAX_HISTORY_TOKENS),
  /** Progressive reading: a part of the range counted from the newest day (the page asks newest first). */
  offset: z.number().int().min(0).max(400).optional(),
  count: z.number().int().min(1).max(400).optional(),
  /** The networks the person adds, comma-separated; the plan decides how many count (as on the Portfolio reading). */
  extra: z
    .string()
    .regex(/^[a-z0-9-]{2,20}(,[a-z0-9-]{2,20}){0,9}$/)
    .nullable()
    .optional(),
});

/**
 * POST /api/v1/address/{address}/history — Portfolio history (F-095) for one wallet on one network: its value at the
 * close of past days. Free plans: the last 7 days (preview); Pro: 30 days and a year. Read-only, rate-limited, and the
 * address is not stored (the visitor's wallet list stays in their browser). POST only because of the token list.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ address: string }> }) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const { address } = await params;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return fail("INVALID_INPUT");
  const limit = archiveLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 16_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const { chain, range, tokens, extra, offset, count } = parsed.data;
  try {
    const { limits } = await requestAccess(request);
    const capable = liveChains.filter((c) => c.family === "evm").map((c) => c.key);
    if (!planChains(limits, capable, extraList(extra)).includes(chain)) return fail("FORBIDDEN");
    // Longer periods are Pro (the plan decides; the page shows them locked otherwise).
    if (RANGE_DAYS[range as keyof typeof RANGE_DAYS] > limits.portfolioHistoryDays)
      return ok({ status: "locked" }, { sources: [] });
    const window = count !== undefined ? { offset: offset ?? 0, count } : null;
    const answer = await walletHistory(chain, address, range as keyof typeof RANGE_DAYS, tokens, Date.now(), window);
    return ok(answer, { sources: ["rpc"] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
