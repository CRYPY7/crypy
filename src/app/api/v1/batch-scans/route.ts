import { type NextRequest } from "next/server";
import { z } from "zod";
import { getChain } from "@/config/chains";
import { MAX_BATCH_TOKENS } from "@/server/chains/evm/batch";
import { evmBlockAtTime } from "@/server/chains/evm/block-time";
import { getEvmClient } from "@/server/chains/evm/providers";
import { sameOrigin } from "@/server/auth/request";
import { scanManager } from "@/server/batch-scan/service";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { clientKey, scanStartLimiter } from "@/server/rate-limit";
import { MAX_SCAN_WALLETS, nextUtcMidnight, scanCost } from "@/lib/plans/plans";
import { requestAccess, returnUse, takeUse, usedToday } from "@/server/plans/access";
import { returnScanCredits, takeScanCredits } from "@/server/plans/credits";
import { recordUsage } from "@/server/plans/usage";

/** Room for the largest plan; the person's own plan limit is checked below. */
const MAX_ADDRESSES = MAX_SCAN_WALLETS;
const MAX_BODY_BYTES = 600_000;
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);

const body = z.object({
  chains: z.array(z.string().max(32)).min(1).max(10),
  addresses: z.array(address).min(1).max(MAX_ADDRESSES),
  tokens: z.record(z.string().max(32), z.array(address).max(MAX_BATCH_TOKENS)).default({}),
  /** Pro: balances at a past date (Unix seconds, every chain) or block (one chain only). */
  at: z
    .union([
      z.object({ time: z.number().int().min(1_400_000_000).max(10_000_000_000) }),
      z.object({ block: z.string().regex(/^\d{1,12}$/) }),
    ])
    .optional(),
});

const RESOLVE_MS = 20_000;

/** The block to read on each chain for a past-date scan: the last block at or before the time, or the block given. */
async function pastBlocks(
  chains: string[],
  at: { time: number } | { block: string },
): Promise<Record<string, string> | "future" | "unavailable"> {
  try {
    const work = Promise.all(
      chains.map(async (key) => {
        const chain = getChain(key)!;
        const latest = await getEvmClient(chain).getBlockNumber();
        if ("block" in at) {
          if (BigInt(at.block) >= latest || BigInt(at.block) < 1n) return "future" as const;
          return [key, at.block] as const;
        }
        const found = await evmBlockAtTime(chain, at.time);
        if (found.estimate) return "future" as const;
        const block = found.time > at.time ? Math.max(1, found.block - 1) : found.block;
        if (BigInt(block) >= latest) return "future" as const;
        return [key, String(block)] as const;
      }),
    );
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), RESOLVE_MS));
    const results = await Promise.race([work, timeout]);
    if (!results) return "unavailable";
    if (results.some((r) => r === "future")) return "future";
    return Object.fromEntries(results as (readonly [string, string])[]);
  } catch {
    return "unavailable";
  }
}

/**
 * POST /api/v1/batch-scans — start a batch scan on CRYPY's servers (BATCH_SCANNER_DESIGN.md). Answers with the scan's
 * id, or why it can't start now: already running one ("active", with its id), too many wallets, the visitor's daily
 * allowance, or the line is full ("busy"). The list is kept in memory only while the scan runs and for 1 hour after.
 * Plan limits (lib/plans/plans.ts): wallets per scan ("plan-limit"; prepaid scan credits cover the wallets above it)
 * and scans per day ("daily-scans").
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const owner = clientKey(request.headers);
  const limit = scanStartLimiter(owner);
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return fail("INVALID_INPUT");
  const chains = [...new Set(parsed.data.chains)];
  for (const key of chains) {
    const chain = getChain(key);
    if (!chain || chain.family !== "evm" || chain.status !== "live" || !chain.capabilities.tokenBalances) {
      return fail("INVALID_INPUT");
    }
  }
  const addresses = [...new Map(parsed.data.addresses.map((a) => [a.toLowerCase(), a])).values()];
  const tokens = Object.fromEntries(
    chains.map((chain) => [chain, [...new Set((parsed.data.tokens[chain] ?? []).map((t) => t.toLowerCase()))]]),
  );
  const access = await requestAccess(request);
  const resetsAt = nextUtcMidnight();
  const signedIn = !!access.userId;
  // The cost rule is shared with the page (lib/plans/plans.ts scanCost), which shows it before the scan starts.
  const costFor = (usedToday: number) =>
    scanCost({
      limits: access.limits,
      signedIn,
      usedToday,
      credits: access.scanCredits,
      wallets: addresses.length,
    });
  const refuse = (reason: "plan-limit" | "daily-scans", creditsNeeded: number) =>
    ok(
      {
        refused: reason,
        tier: access.tier,
        maxWallets: access.limits.serverScanWallets,
        perDay: access.limits.serverScansPerDay,
        credits: access.scanCredits,
        creditsNeeded,
        resetsAt: resetsAt.toISOString(),
      },
      { sources: [] },
    );

  // A past date (Pro): the block per chain is worked out before anything is charged.
  let at: Record<string, string> | undefined;
  if (parsed.data.at) {
    if (!access.limits.pastScans) return ok({ refused: "past-pro" as const }, { sources: [] });
    if ("block" in parsed.data.at && chains.length !== 1) return fail("INVALID_INPUT");
    const blocks = await pastBlocks(chains, parsed.data.at);
    if (blocks === "unavailable") return fail("UPSTREAM_UNAVAILABLE");
    if (blocks === "future") return ok({ refused: "past-future" as const }, { sources: [] });
    at = blocks;
  }

  let cost: ReturnType<typeof scanCost>;
  try {
    cost = costFor(await usedToday(access.subject, "server-scan"));
    if (!cost.ok) return refuse(cost.reason, cost.creditsNeeded);
    // Take the free daily use atomically; if another scan took the last one meanwhile, price it on credits.
    if (cost.freeUse && !(await takeUse(access.subject, "server-scan", access.limits.serverScansPerDay))) {
      cost = costFor(access.limits.serverScansPerDay);
      if (!cost.ok) return refuse(cost.reason, cost.creditsNeeded);
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  const giveBackUse = async () => {
    if (cost.ok && cost.freeUse) await returnUse(access.subject, "server-scan").catch(() => {});
  };
  if (cost.credits > 0 && !(await takeScanCredits(access.userId!, cost.credits).catch(() => false))) {
    await giveBackUse();
    return refuse(cost.freeUse ? "plan-limit" : "daily-scans", cost.credits);
  }
  const result = scanManager().create(owner, { chains, addresses, tokens, at });
  if (result.refused) {
    // The scan didn't start: the day's use and any credits are given back.
    await giveBackUse();
    if (cost.credits > 0) await returnScanCredits(access.userId!, cost.credits).catch(() => {});
    return ok(result, { sources: [] });
  }
  if (access.userId) {
    await recordUsage(access.userId, {
      kind: "server-scan",
      wallets: addresses.length,
      chains: chains.length,
      freeUse: cost.freeUse,
      credits: cost.credits,
    }).catch(() => {});
  }
  return ok({ ...result, creditsUsed: cost.credits, freeUse: cost.freeUse, at: at ?? null }, { sources: [] });
}
