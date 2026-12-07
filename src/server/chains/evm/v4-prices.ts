import "server-only";
import { type PublicClient, getAddress, zeroAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { chainDex } from "./dex";
import {
  type PoolKey,
  STANDARD_KEYS,
  hasHooks,
  poolId,
  quoteCall,
  sortedKey,
  stateViewAbi,
  v4Deployments,
} from "./uniswap-v4";

/**
 * Uniswap v4 prices for tokens the v2 / v3 pools couldn't price (Phase 3 step 7). Only hook-free pools with the
 * standard fee and tick-spacing pairs are used: a pool with hooks runs custom code on every trade, so its quoted price
 * may not be what a trade gets. v4 pools have no balance of their own (everything sits in one PoolManager), so the
 * depth is tested instead: the V4Quoter sells $5,000, $50,000 and $500,000 worth of the paired currency into the pool,
 * and the largest amount that loses less than 5% to price impact and fees is the pool's depth. A pool that can't take
 * $5,000 that way isn't used (the same minimum as the other pools).
 *
 * Two multicalls: every candidate pool's slot0 on the StateView, then the quoter probes of the pools that exist.
 */
export const V4_PROBES_USD = [5_000, 50_000, 500_000] as const;
/** Most of a probe's value that may be lost to price impact and fees for the pool to count at that size. */
export const MAX_PROBE_LOSS = 0.05;
const MULTICALL_BYTES = 24_000;
/**
 * Quotes are heavy (each simulates a trade): some providers refuse one eth_call holding dozens of them ("Transaction
 * creation failed"), so the probes go in small batches of about six.
 */
const PROBE_BATCH_BYTES = 2_600;

export interface Quote {
  /** The currency in the pool: an ERC-20, or address 0 for the chain's own coin. */
  currency: string;
  decimals: number;
  /** The address whose USD price prices this currency (the wrapped coin for the coin itself). */
  usdKey: string;
}

export interface V4Candidate {
  token: { address: string; decimals: number };
  quote: Quote;
  key: PoolKey;
}

export interface V4Quote {
  usd: number;
  depthUsd: number;
  dex: string;
}

/** Price of a whole token in whole quote units from sqrtPriceX96 (currencies sorted by address, coin = address 0). */
export function v4Price(
  sqrtPriceX96: bigint,
  key: PoolKey,
  token: string,
  tokenDecimals: number,
  quoteDecimals: number,
) {
  if (sqrtPriceX96 === 0n) return null;
  const ratio = (Number(sqrtPriceX96) / 2 ** 96) ** 2; // raw currency1 per raw currency0
  const tokenIs0 = key.currency0.toLowerCase() === token.toLowerCase();
  const rawQuotePerRawToken = tokenIs0 ? ratio : 1 / ratio;
  const price = rawQuotePerRawToken * 10 ** (tokenDecimals - quoteDecimals);
  return Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * The largest probe the pool took without losing more than MAX_PROBE_LOSS: `got` tokens for `sold` quote units,
 * against what the pool's own price promised. 0 when even the smallest lost too much; null when the smallest couldn't
 * be quoted at all (a failed call says nothing about the pool).
 */
export function depthFromProbes(
  probes: { usd: number; sold: number; got: number | null }[],
  priceInQuote: number,
): number | null {
  if (probes[0]?.got === null) return null;
  let depth = 0;
  for (const p of probes) {
    if (p.got === null || p.sold <= 0) break;
    const promised = p.sold / priceInQuote;
    if (p.got < promised * (1 - MAX_PROBE_LOSS)) break;
    depth = p.usd;
  }
  return depth;
}

/** A USD price a test sale can be sized from: a finite number above zero. */
export function usableUsd(usd: unknown): usd is number {
  return typeof usd === "number" && Number.isFinite(usd) && usd > 0;
}

export function v4Candidates(chain: ChainConfig, tokens: { address: string; decimals: number }[]): V4Candidate[] {
  if (!v4Deployments[chain.key]) return [];
  const config = chainDex[chain.key];
  const wrapped = config.quotes.find((q) => q.role === "wrapped-native")!;
  const quotes: Quote[] = [
    ...config.quotes.map((q) => ({ currency: q.address, decimals: q.decimals, usdKey: q.address })),
    { currency: zeroAddress, decimals: chain.nativeDecimals, usdKey: wrapped.address },
  ];
  const out: V4Candidate[] = [];
  for (const token of tokens)
    for (const quote of quotes) {
      if (quote.currency.toLowerCase() === token.address.toLowerCase()) continue;
      for (const s of STANDARD_KEYS)
        out.push({ token, quote, key: sortedKey(token.address, quote.currency, s.fee, s.tickSpacing) });
    }
  return out;
}

/**
 * Reads hook-free candidate pools: each one that exists gets its price (in quote units) and its tested depth in USD
 * (0 = too thin to price, null = couldn't be tested). Candidates whose quote has no USD price are skipped.
 */
export async function readV4Candidates(
  client: PublicClient,
  chain: ChainConfig,
  candidates: V4Candidate[],
  quoteUsd: ReadonlyMap<string, number>,
  blockNumber?: bigint,
): Promise<{ candidate: V4Candidate; priceInQuote: number; usd: number; depthUsd: number | null }[]> {
  const deployment = v4Deployments[chain.key];
  const usable = candidates.filter((c) => quoteUsd.has(c.quote.usdKey.toLowerCase()) && !hasHooks(c.key));
  if (!deployment || usable.length === 0) return [];
  const stateView = getAddress(deployment.stateView);
  const slots = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: MULTICALL_BYTES,
    contracts: usable.map((c) => ({
      address: stateView,
      abi: stateViewAbi,
      functionName: "getSlot0" as const,
      args: [poolId(c.key)] as const,
    })),
  });
  const found = usable.flatMap((c, i) => {
    const r = slots[i];
    const sqrt = r?.status === "success" ? r.result[0] : 0n;
    const priceInQuote = sqrt > 0n ? v4Price(sqrt, c.key, c.token.address, c.token.decimals, c.quote.decimals) : null;
    return priceInQuote === null ? [] : [{ c, priceInQuote, quoteUsd: quoteUsd.get(c.quote.usdKey.toLowerCase())! }];
  });
  if (found.length === 0) return [];

  // Depth probes: sell each probe's worth of the paired currency into the pool.
  const amountOf = (usd: number, f: (typeof found)[number]) =>
    BigInt(Math.floor((usd / f.quoteUsd) * 10 ** Math.min(f.c.quote.decimals, 18))) *
    10n ** BigInt(Math.max(0, f.c.quote.decimals - 18));
  const probes = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: PROBE_BATCH_BYTES,
    contracts: found.flatMap((f) =>
      V4_PROBES_USD.map((usd) => quoteCall(deployment, f.c.key, f.c.quote.currency, amountOf(usd, f))),
    ) as never[],
  });
  return found.map((f, i) => ({
    candidate: f.c,
    priceInQuote: f.priceInQuote,
    usd: f.priceInQuote * f.quoteUsd,
    depthUsd: depthFromProbes(
      V4_PROBES_USD.map((usd, j) => {
        const r = probes[i * V4_PROBES_USD.length + j] as { status: string; result?: unknown } | undefined;
        const out = r?.status === "success" ? (r.result as readonly [bigint])[0] : null;
        return { usd, sold: usd / f.quoteUsd, got: out === null ? null : Number(out) / 10 ** f.c.token.decimals };
      }),
      f.priceInQuote,
    ),
  }));
}

/** v4 prices for the given tokens (known decimals); quoteUsd holds USD prices by lower-case quote address. */
export async function v4Prices(
  client: PublicClient,
  chain: ChainConfig,
  tokens: { address: string; decimals: number }[],
  quoteUsd: ReadonlyMap<string, number>,
  blockNumber?: bigint,
): Promise<Map<string, V4Quote>> {
  const best = new Map<string, V4Quote>();
  const read = await readV4Candidates(client, chain, v4Candidates(chain, tokens), quoteUsd, blockNumber);
  for (const r of read) {
    if (!r.depthUsd) continue;
    const key = r.candidate.token.address.toLowerCase();
    const current = best.get(key);
    if (!current || r.depthUsd > current.depthUsd)
      best.set(key, { usd: r.usd, depthUsd: r.depthUsd, dex: "Uniswap v4" });
  }
  return best;
}
