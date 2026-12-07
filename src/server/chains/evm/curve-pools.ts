import "server-only";
import { type Hex, erc20Abi, getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type CurvePoolFact, type CurvePools, sortCurvePools } from "@/lib/security/curve-pools";
import { CURVE_NATIVE, curveMetaRegistry, metaRegistryAbi } from "./curve";
import { curveQuotes, findCurveCandidates, readCurveCandidates } from "./curve-prices";
import { chainDex } from "./dex";
import { getOnchainPrices } from "./prices";
import { getEvmClient } from "./providers";
import { usableUsd } from "./v4-prices";

/**
 * A token's Curve pools for the Market tab (Phase 3 step 8): the pools Curve's MetaRegistry lists for the token and
 * each quote coin (up to 3 per coin), priced and depth-tested like the price engine's Curve round.
 *
 * Cost: 1 read of the AddressProvider (cached a day), then 4 to 5 multicalls (pools, coin indices, the $1,000 sales,
 * the depth sales, names and symbols). Null on networks where Curve has no registry.
 */
export async function getEvmCurvePools(chain: ChainConfig, token: string): Promise<CurvePools | null> {
  const client = getEvmClient(chain);
  const registry = await curveMetaRegistry(client, chain);
  if (!registry) return null;
  const address = getAddress(token);
  const decimals = await client.readContract({ address, abi: erc20Abi, functionName: "decimals" }).catch(() => null);
  if (decimals === null) return { chain: chain.key, token: address, pools: [] };
  const [candidates, prices] = await Promise.all([
    findCurveCandidates(client, chain, [{ address, decimals: Number(decimals) }]),
    getOnchainPrices(client, chain, []).catch(() => null),
  ]);
  if (candidates.length === 0) return { chain: chain.key, token: address, pools: [] };

  const config = chainDex[chain.key];
  const wrapped = config.quotes.find((q) => q.role === "wrapped-native")!;
  const quoteUsd = new Map<string, number>(
    config.quotes.filter((q) => q.role === "stable").map((q) => [q.address.toLowerCase(), 1]),
  );
  // The coin's price sizes the test sales: zero or a broken number would make them impossible to size.
  if (usableUsd(prices?.native?.usd)) quoteUsd.set(wrapped.address.toLowerCase(), prices.native.usd);
  const read = await readCurveCandidates(client, candidates, quoteUsd).catch(() => []);
  const readOf = new Map(read.map((r) => [`${r.candidate.pool}:${r.candidate.quote.currency}`.toLowerCase(), r]));

  // Pool names and the quote coins' symbols.
  const pools = [...new Set(candidates.map((c) => c.pool))];
  const coins = [...new Set(curveQuotes(chain).map((q) => q.currency))].filter((c) => c !== CURVE_NATIVE);
  const [names, symbols] = await Promise.all([
    client.multicall({
      allowFailure: true,
      contracts: pools.map((p) => ({
        address: registry as Hex,
        abi: metaRegistryAbi,
        functionName: "get_pool_name" as const,
        args: [p as Hex] as const,
      })),
    }),
    client.multicall({
      allowFailure: true,
      contracts: coins.map((c) => ({ address: getAddress(c), abi: erc20Abi, functionName: "symbol" as const })),
    }),
  ]);
  const nameOf = new Map(
    pools.map((p, i) => {
      const r = names[i];
      return [p, r?.status === "success" ? sanitizeTokenText(r.result as string, 40) : ""];
    }),
  );
  const symbolOf = new Map(
    coins.map((c, i) => {
      const r = symbols[i];
      return [c.toLowerCase(), r?.status === "success" ? sanitizeTokenText(r.result, 24) || "?" : "?"];
    }),
  );

  const facts: CurvePoolFact[] = candidates.flatMap((c) => {
    const r = readOf.get(`${c.pool}:${c.quote.currency}`.toLowerCase());
    // A quote coin without a USD price (the coin's price couldn't be read): nothing to say about this pool.
    if (!quoteUsd.has(c.quote.usdKey.toLowerCase())) return [];
    const isCoin = c.quote.currency === CURVE_NATIVE;
    // No answer to the $1,000 sale: the pool can't trade (or, when no pool answered at all, the reads failed).
    const status: CurvePoolFact["status"] = !r
      ? read.length === 0
        ? "untested"
        : "no-trade"
      : r.depthUsd === null
        ? "untested"
        : r.depthUsd > 0
          ? "priced"
          : "thin";
    return [
      {
        pool: c.pool,
        name: nameOf.get(c.pool) ?? "",
        paired: {
          address: isCoin ? null : getAddress(c.quote.currency),
          symbol: isCoin ? chain.nativeSymbol : (symbolOf.get(c.quote.currency.toLowerCase()) ?? "?"),
        },
        priceUsd: status === "priced" ? r!.usd : null,
        depthUsd: r ? r.depthUsd : null,
        status,
      },
    ];
  });
  return { chain: chain.key, token: address, pools: sortCurvePools(facts) };
}
