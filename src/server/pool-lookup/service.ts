import "server-only";
import { cacheLife } from "next/cache";
import { getAddress } from "viem";
import { getChain, liveChains } from "@/config/chains";
import type { PairLookup, PairLookupError } from "@/lib/pools/pair-lookup";
import { poolLookupChains, wrappedCoin } from "@/lib/pools/v2-exchanges";
import { getEvmClient } from "@/server/chains/evm/providers";
import { readV2Pairs } from "@/server/chains/evm/v2-pairs";

/** Networks the pool lookup works on: live site networks with a v2 exchange in the Token Creator's list. */
export const POOL_LOOKUP_CHAINS = poolLookupChains(liveChains.map((c) => c.key));

/**
 * Pool lookup (F-104). API cost: one multicall per lookup (4 token reads + 3 per exchange, at most 3 exchanges), kept a
 * minute: light, Free, behind the search rate limit. Token B defaults to the network's wrapped coin.
 */
export async function lookupPools(
  chainKey: string,
  tokenA: string,
  tokenB: string | null,
): Promise<{ ok: true; value: PairLookup } | { ok: false; error: PairLookupError }> {
  const chain = getChain(chainKey);
  const coin = wrappedCoin(chainKey);
  if (!chain || chain.status !== "live" || !coin || !POOL_LOOKUP_CHAINS.includes(chainKey))
    return { ok: false, error: "unsupported" };
  const a = getAddress(tokenA);
  const b = getAddress(tokenB ?? coin.address);
  if (a === b) return { ok: false, error: "same-token" };
  const result = await cachedRead(chainKey, a, b);
  return "lookup" in result ? { ok: true, value: result.lookup } : { ok: false, error: result.error };
}

async function cachedRead(chainKey: string, a: string, b: string) {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  return readV2Pairs(getEvmClient(getChain(chainKey)!), chainKey, a, b);
}
