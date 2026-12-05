import type { NextRequest } from "next/server";
import { fail, ok } from "@/server/http/response";
import { takeDeepCheck } from "@/server/plans/page";
import { requestAccess } from "@/server/plans/access";
import { clientKey, tokenCreatorLimiter } from "@/server/rate-limit";
import { tcChain } from "@/server/token-creator/networks";
import { lockCandidates } from "@/server/token-lock/candidates";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * GET /api/v1/token-lock/candidates?chain=bsc&wallet=0x…[&list=wallet] — what the lock form's picker offers: tokens
 * the wallet created with CRYPY, the v2 pool tokens it holds for them and, with `list=wallet`, its other tokens and
 * their pool tokens. Public on-chain facts; no sign-in.
 *
 * API cost: multicalls only (balances, names, totals locked). `list=wallet` reads the wallet's balances through the
 * address pages' cached balance service, and counts as one deep check of that wallet (the same count as opening its
 * address page, once per day); over the daily allowance the list says so and the other tabs keep working.
 */
export async function GET(request: NextRequest) {
  const limit = tokenCreatorLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const params = request.nextUrl.searchParams;
  const chain = tcChain(params.get("chain") ?? "");
  const wallet = params.get("wallet") ?? "";
  if (!chain || !ADDRESS.test(wallet)) return fail("INVALID_INPUT");

  let list: "skipped" | "ok" | "testnet" | "limit" | "unavailable" = "skipped";
  let walletTokens: string[] = [];
  if (params.get("list") === "wallet") {
    if (chain.testnet) list = "testnet";
    else {
      const check = await takeDeepCheck(await requestAccess(request), wallet);
      if (!check.ok) list = "limit";
      else {
        try {
          const { cachedAddressOverview } = await import("@/server/services/overview");
          const overview = await cachedAddressOverview(wallet, [chain.key]);
          const holdings = overview.chains.find((c) => c.chain === chain.key);
          if (!holdings) list = "unavailable";
          else {
            walletTokens = holdings.visible.flatMap((h) => (h.kind === "token" && h.address ? [h.address] : []));
            list = "ok";
          }
        } catch {
          list = "unavailable";
        }
      }
    }
  }
  try {
    const items = await lockCandidates(chain.key, wallet, walletTokens);
    if (!items) return fail("NOT_FOUND");
    return ok({ items, list }, { sources: [chain.key] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
