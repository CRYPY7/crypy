import "server-only";
import { type Hex, type PublicClient, getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { CURVE_NATIVE, curveMetaRegistry, curvePoolAbi, metaRegistryAbi } from "./curve";
import { chainDex } from "./dex";
import { type Quote, V4_PROBES_USD, depthFromProbes } from "./v4-prices";

/**
 * Curve prices for tokens no other pool could price (Phase 3 step 8). Curve's MetaRegistry names the pools that hold
 * the token and one of the chain's quote coins (stablecoins, the wrapped coin, or the coin itself); each pool is asked
 * what selling $1,000 of the quote coin gets (the price), then $5,000, $50,000 and $500,000 (the depth, as for
 * Uniswap v4: the largest sale losing less than 5% against the $1,000 price). A pool that can't take $5,000 that way
 * isn't used, the same minimum as every other pool. Pools reached only through a "base pool" (underlying coins) are
 * left out.
 *
 * Calls: one multicall to find pools, one for their coin indices, one for the $1,000 sale (both get_dy forms), one for
 * the depth sales.
 */
export const CURVE_REFERENCE_USD = 1_000;
/** Pools read per token and quote coin (the registry lists the oldest first; most pairs have one or two). */
export const MAX_CURVE_POOLS_PER_PAIR = 3;
/** get_dy calls simulate trades: small batches, as for the v4 quoter. */
const PROBE_BATCH_BYTES = 2_600;
const FIND_BATCH_BYTES = 24_000;

export interface CurveCandidate {
  token: { address: string; decimals: number };
  quote: Quote;
  pool: string;
  /** Coin indices in the pool: the quote coin (sold) and the token (bought). */
  i: number;
  j: number;
}

export interface CurveReading {
  candidate: CurveCandidate;
  priceInQuote: number;
  usd: number;
  /** Largest test sale (USD) under 5% loss; 0 = too thin; null = the test sales couldn't be quoted. */
  depthUsd: number | null;
}

/** The chain's quote coins as Curve names them (the coin itself is CURVE_NATIVE, priced as the wrapped coin). */
export function curveQuotes(chain: ChainConfig): Quote[] {
  const config = chainDex[chain.key];
  const wrapped = config.quotes.find((q) => q.role === "wrapped-native")!;
  return [
    ...config.quotes.map((q) => ({ currency: q.address, decimals: q.decimals, usdKey: q.address })),
    { currency: CURVE_NATIVE, decimals: chain.nativeDecimals, usdKey: wrapped.address },
  ];
}

/** Pools holding each token and a quote coin, with both coins' indices (one registry multicall each step). */
export async function findCurveCandidates(
  client: PublicClient,
  chain: ChainConfig,
  tokens: { address: string; decimals: number }[],
  blockNumber?: bigint,
  quotes: Quote[] = curveQuotes(chain),
): Promise<CurveCandidate[]> {
  const registry = await curveMetaRegistry(client, chain);
  if (!registry || tokens.length === 0) return [];
  const pairs = tokens.flatMap((token) =>
    quotes.filter((q) => q.currency.toLowerCase() !== token.address.toLowerCase()).map((quote) => ({ token, quote })),
  );
  const found = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: FIND_BATCH_BYTES,
    contracts: pairs.map((p) => ({
      address: registry as Hex,
      abi: metaRegistryAbi,
      functionName: "find_pools_for_coins" as const,
      args: [getAddress(p.quote.currency), getAddress(p.token.address)] as const,
    })),
  });
  const withPool = pairs.flatMap((p, k) => {
    const r = found[k];
    const pools = r?.status === "success" ? (r.result as readonly string[]) : [];
    return [...new Set(pools.map((a) => a.toLowerCase()))]
      .filter((a) => !/^0x0{40}$/.test(a))
      .slice(0, MAX_CURVE_POOLS_PER_PAIR)
      .map((pool) => ({ ...p, pool }));
  });
  if (withPool.length === 0) return [];
  const indices = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: FIND_BATCH_BYTES,
    contracts: withPool.map((p) => ({
      address: registry as Hex,
      abi: metaRegistryAbi,
      functionName: "get_coin_indices" as const,
      args: [getAddress(p.pool), getAddress(p.quote.currency), getAddress(p.token.address)] as const,
    })),
  });
  return withPool.flatMap((p, k) => {
    const r = indices[k];
    if (r?.status !== "success") return [];
    const [i, j, underlying] = r.result as readonly [bigint, bigint, boolean];
    if (underlying || i < 0n || j < 0n || i > 7n || j > 7n || i === j) return [];
    return [{ token: p.token, quote: p.quote, pool: getAddress(p.pool), i: Number(i), j: Number(j) }];
  });
}

/** Raw quote-coin amount worth `usd`. */
function quoteAmount(usd: number, quoteUsd: number, decimals: number): bigint {
  return (
    BigInt(Math.floor((usd / quoteUsd) * 10 ** Math.min(decimals, 18))) * 10n ** BigInt(Math.max(0, decimals - 18))
  );
}

const dyCall = (c: CurveCandidate, form: "int128" | "uint256", amount: bigint) => ({
  address: c.pool as Hex,
  abi: [curvePoolAbi[form === "int128" ? 0 : 1]] as const,
  functionName: "get_dy" as const,
  args: [BigInt(c.i), BigInt(c.j), amount] as const,
});

/** Price and tested depth of each candidate pool whose quote coin has a USD price. */
export async function readCurveCandidates(
  client: PublicClient,
  candidates: CurveCandidate[],
  quoteUsd: ReadonlyMap<string, number>,
  blockNumber?: bigint,
): Promise<CurveReading[]> {
  const usable = candidates
    .map((c) => ({ c, usd: quoteUsd.get(c.quote.usdKey.toLowerCase()) }))
    .filter((x): x is { c: CurveCandidate; usd: number } => x.usd !== undefined && x.usd > 0);
  if (usable.length === 0) return [];

  // The $1,000 sale in both get_dy forms: whichever answers is the pool's form.
  const reference = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: PROBE_BATCH_BYTES,
    contracts: usable.flatMap(({ c, usd }) => {
      const amount = quoteAmount(CURVE_REFERENCE_USD, usd, c.quote.decimals);
      return [dyCall(c, "int128", amount), dyCall(c, "uint256", amount)];
    }) as never[],
  });
  const found = usable.flatMap(({ c, usd }, k) => {
    const pick = [reference[2 * k], reference[2 * k + 1]].findIndex(
      (r) => (r as { status: string } | undefined)?.status === "success",
    );
    if (pick < 0) return [];
    const out = (reference[2 * k + pick] as { result: bigint }).result;
    const got = Number(out) / 10 ** c.token.decimals;
    const sold = CURVE_REFERENCE_USD / usd;
    if (!(got > 0)) return [];
    return [{ c, usd, form: pick === 0 ? ("int128" as const) : ("uint256" as const), priceInQuote: sold / got }];
  });
  if (found.length === 0) return [];

  const probes = await client.multicall({
    blockNumber,
    allowFailure: true,
    batchSize: PROBE_BATCH_BYTES,
    contracts: found.flatMap((f) =>
      V4_PROBES_USD.map((usd) => dyCall(f.c, f.form, quoteAmount(usd, f.usd, f.c.quote.decimals))),
    ) as never[],
  });
  return found.map((f, k) => ({
    candidate: f.c,
    priceInQuote: f.priceInQuote,
    usd: f.priceInQuote * f.usd,
    depthUsd: depthFromProbes(
      V4_PROBES_USD.map((usd, n) => {
        const r = probes[k * V4_PROBES_USD.length + n] as { status: string; result?: unknown } | undefined;
        const out = r?.status === "success" ? (r.result as bigint) : null;
        return { usd, sold: usd / f.usd, got: out === null ? null : Number(out) / 10 ** f.c.token.decimals };
      }),
      f.priceInQuote,
    ),
  }));
}

/** Curve prices for the given tokens (known decimals); quoteUsd holds USD prices by lower-case quote address. */
export async function curvePrices(
  client: PublicClient,
  chain: ChainConfig,
  tokens: { address: string; decimals: number }[],
  quoteUsd: ReadonlyMap<string, number>,
  blockNumber?: bigint,
): Promise<Map<string, { usd: number; depthUsd: number; dex: string }>> {
  const best = new Map<string, { usd: number; depthUsd: number; dex: string }>();
  const candidates = await findCurveCandidates(client, chain, tokens, blockNumber);
  const read = await readCurveCandidates(client, candidates, quoteUsd, blockNumber);
  for (const r of read) {
    if (!r.depthUsd) continue;
    const key = r.candidate.token.address.toLowerCase();
    const current = best.get(key);
    if (!current || r.depthUsd > current.depthUsd) best.set(key, { usd: r.usd, depthUsd: r.depthUsd, dex: "Curve" });
  }
  return best;
}
