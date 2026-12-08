import "server-only";
import { type PublicClient, erc20Abi, parseAbi } from "viem";
import type { TronChainConfig } from "@/config/tron";
import { tronToEvmHex } from "@/lib/chains/tron-address";
import { MIN_DEPTH_USD, type PriceQuote, v2Price } from "../evm/prices";
import { getTronClient } from "./providers";

/**
 * Tron prices (step 1 part B2), the same rule as CRYPY's EVM price engine: each token's SunSwap v2 pools against USDT
 * ($1) and WTRX (priced from its USDT pool), read on-chain; the pool with the deepest quote side counts, and a pool
 * with less than $5,000 on its quote side never sets a price.
 *
 * Calls: one getPair per token and quote coin (pair addresses never change: kept in memory for a day), then two
 * balanceOf per pool found, all as JSON-RPC batches. At most MAX_PRICED tokens per call.
 */
export const MAX_PRICED = 25;
const DAY_MS = 86_400_000;
const ZERO = `0x${"0".repeat(40)}`;
const factoryAbi = parseAbi(["function getPair(address, address) view returns (address)"]);

const pairs = new Map<string, { at: number; pair: `0x${string}` | null }>();

async function pairOf(
  client: PublicClient,
  chain: TronChainConfig,
  token: `0x${string}`,
  quote: `0x${string}`,
  now: number,
): Promise<`0x${string}` | null> {
  const key = `${token}:${quote}`;
  const saved = pairs.get(key);
  if (saved && now - saved.at < DAY_MS) return saved.pair;
  const pair = await client
    .readContract({
      address: tronToEvmHex(chain.sunswapV2.factory),
      abi: factoryAbi,
      functionName: "getPair",
      args: [token, quote],
    })
    .catch(() => undefined);
  if (pair === undefined) return null; // a failed read isn't remembered
  const found = pair.toLowerCase() === ZERO ? null : (pair.toLowerCase() as `0x${string}`);
  pairs.set(key, { at: now, pair: found });
  return found;
}

interface Reading {
  /** 20-byte hex forms (base58 is case-sensitive; these keys are lower-cased). */
  token: string;
  quote: string;
  priceInQuote: number;
  quoteAmount: number;
}

/** Per token, the pool with the deepest quote side (in USD) above MIN_DEPTH_USD: the EVM engine's rule. */
export function deepestPrices(readings: Reading[], quoteUsd: ReadonlyMap<string, number>): Map<string, PriceQuote> {
  const best = new Map<string, PriceQuote>();
  for (const r of readings) {
    const usdPerQuote = quoteUsd.get(r.quote.toLowerCase());
    if (usdPerQuote === undefined) continue;
    const depthUsd = r.quoteAmount * usdPerQuote;
    if (depthUsd < MIN_DEPTH_USD) continue;
    const key = r.token.toLowerCase();
    const current = best.get(key);
    if (!current || depthUsd > current.depthUsd)
      best.set(key, { usd: r.priceInQuote * usdPerQuote, depthUsd, dex: "SunSwap v2" });
  }
  return best;
}

async function readPools(
  client: PublicClient,
  chain: TronChainConfig,
  tokens: { address: string; decimals: number }[],
  quotes: TronChainConfig["quotes"],
  now: number,
): Promise<Reading[]> {
  const jobs = tokens.flatMap((token) =>
    quotes.filter((q) => q.address !== token.address).map((quote) => ({ token, quote })),
  );
  const found = await Promise.all(
    jobs.map(async (job) => ({
      ...job,
      pair: await pairOf(client, chain, tronToEvmHex(job.token.address), tronToEvmHex(job.quote.address), now),
    })),
  );
  const pools = found.filter((f): f is typeof f & { pair: `0x${string}` } => f.pair !== null);
  const readings = await Promise.all(
    pools.map(async (p) => {
      const balance = (holder: string) =>
        client
          .readContract({ address: tronToEvmHex(holder), abi: erc20Abi, functionName: "balanceOf", args: [p.pair] })
          .catch(() => null);
      const [tokenBalance, quoteBalance] = await Promise.all([balance(p.token.address), balance(p.quote.address)]);
      if (tokenBalance === null || quoteBalance === null) return null;
      const price = v2Price(tokenBalance, quoteBalance, p.token.decimals, p.quote.decimals);
      if (price === null) return null;
      return {
        token: tronToEvmHex(p.token.address),
        quote: tronToEvmHex(p.quote.address),
        priceInQuote: price,
        quoteAmount: Number(quoteBalance) / 10 ** p.quote.decimals,
      };
    }),
  );
  return readings.flatMap((r): Reading[] => (r ? [r] : []));
}

export interface TronPrices {
  /** TRX, from the WTRX–USDT pool; null when no pool was deep enough. */
  native: PriceQuote | null;
  /** By token address (base58). */
  tokens: Map<string, PriceQuote>;
}

/** USD prices of TRX and the given TRC-20 tokens (known decimals); tokens without a deep enough pool are left out. */
export async function getTronPrices(
  chain: TronChainConfig,
  tokens: { address: string; decimals: number }[],
  now = Date.now(),
): Promise<TronPrices> {
  const client = getTronClient(chain);
  const stables = chain.quotes.filter((q) => q.role === "stable");
  const wrapped = chain.quotes.find((q) => q.role === "wrapped-native")!;
  const key = (address: string) => tronToEvmHex(address).toLowerCase();
  const quoteUsd = new Map<string, number>(stables.map((q) => [key(q.address), 1]));

  // TRX first: WTRX against the stablecoins.
  const nativeReadings = await readPools(client, chain, [wrapped], stables, now);
  const native = deepestPrices(nativeReadings, quoteUsd).get(key(wrapped.address)) ?? null;
  if (native) quoteUsd.set(key(wrapped.address), native.usd);

  const out = new Map<string, PriceQuote>();
  for (const stable of stables) out.set(stable.address, { usd: 1, depthUsd: Infinity, dex: "stablecoin" });
  if (native) out.set(wrapped.address, native);
  const wanted = tokens.filter((t) => !out.has(t.address)).slice(0, MAX_PRICED);
  const quotes = chain.quotes.filter((q) => quoteUsd.has(key(q.address)));
  const readings = await readPools(client, chain, wanted, quotes, now);
  const best = deepestPrices(readings, quoteUsd);
  for (const token of wanted) {
    const quote = best.get(key(token.address));
    if (quote) out.set(token.address, quote);
  }
  return { native, tokens: out };
}

export { MIN_DEPTH_USD };

/** For tests. */
export function resetTronPairs() {
  pairs.clear();
}
