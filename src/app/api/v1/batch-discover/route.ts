import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain, liveChains } from "@/config/chains";
import { nextUtcMidnight } from "@/lib/plans/plans";
import { sameOrigin } from "@/server/auth/request";
import { discoveryChains, discoveryHasBudget, startRun } from "@/server/batch-scan/discover";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { requestAccess, takeUse } from "@/server/plans/access";
import { clientKey, scanStartLimiter } from "@/server/rate-limit";

const body = z.object({
  chains: z.array(z.string().max(32)).min(1).max(10),
  wallets: z.number().int().min(1).max(100_000),
});

/**
 * POST /api/v1/batch-discover {chains, wallets} — starts a token discovery run for the Batch Balance Scanner: one of
 * today's runs (plan limit `discoveriesPerDay`) for up to `discoverWallets` wallets on the chains where it works.
 * Answers {id, wallets, chains} or a refusal: "daily" (no runs left today) or "unavailable" (no chain supports it).
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = scanStartLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 2_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const asked = [...new Set(parsed.data.chains)];
  const configs = asked.map((key) => getChain(key));
  if (configs.some((c) => !c || c.family !== "evm" || c.status !== "live")) return fail("INVALID_INPUT");
  const chains = discoveryChains(liveChains.filter((c) => asked.includes(c.key)));
  if (chains.length === 0) return ok({ refused: "unavailable" as const }, { sources: [] });
  // Alchemy's daily allowance is used up: refuse before a daily search is counted.
  if (!discoveryHasBudget(chains)) {
    return ok({ refused: "budget" as const, resetsAt: nextUtcMidnight().toISOString() }, { sources: [] });
  }
  const access = await requestAccess(request);
  const wallets = Math.min(parsed.data.wallets, access.limits.discoverWallets);
  if (!(await takeUse(access.subject, "token-discovery", access.limits.discoveriesPerDay))) {
    return ok(
      {
        refused: "daily" as const,
        perDay: access.limits.discoveriesPerDay,
        resetsAt: nextUtcMidnight().toISOString(),
      },
      { sources: [] },
    );
  }
  return ok({ id: startRun(access.subject, chains, wallets), wallets, chains }, { sources: [] });
}
