import "server-only";
import { type Hex, erc20Abi, getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type BalancerPoolFact, type BalancerPools, sortBalancerPools } from "@/lib/security/balancer-pools";
import {
  BALANCER_EVENTS,
  BALANCER_V2_VAULT,
  balancerVaultAbi,
  balancerVaultOn,
  boughtAmount,
  querySaleCall,
} from "./balancer";
import { chainDex } from "./dex";
import { getOnchainPrices } from "./prices";
import { getEvmClient } from "./providers";
import { recentTransferHashes } from "./recent-pool-txs";
import { V4_PROBES_USD, depthFromProbes, usableUsd } from "./v4-prices";

/**
 * A token's Balancer v2 pools for the Market tab (Phase 3 step 8b). Pools have no contract per pair to look up, so they
 * are found the way Uniswap v4's are: the token's newest transfers to or from the Vault, and the Vault's Swap and
 * PoolBalanceChanged events in those transactions. Each pool's coins come from the Vault (getPoolTokens). Pools that
 * also hold a stablecoin or the wrapped coin are priced with a $1,000 test sale through the Vault's own query and
 * depth-tested with $5,000, $50,000 and $500,000 (under 5% loss), as for Uniswap v4 and Curve.
 *
 * Not used by the price engine: finding a token's Balancer pools needs a transfer search for each token.
 * Cost: 2 transfer-index pages (240 CU) or 2 log searches, up to 6 receipts, and 3 to 4 multicalls.
 */
const MAX_RECEIPTS = 6;
const MAX_POOL_IDS = 12;
const REFERENCE_USD = 1_000;
/** Each query simulates a swap: small batches, as for the other quoters. */
const PROBE_BATCH_BYTES = 2_600;

/** The pool itself refused the sale (a revert), as opposed to the read failing on the way. */
function refusedByPool(answer: { status: string; error?: unknown } | undefined): boolean {
  if (!answer || answer.status === "success") return false;
  const error = answer.error as { name?: string; message?: string; walk?: (f: (e: unknown) => boolean) => unknown };
  const text = (e: unknown) => `${(e as { name?: string })?.name ?? ""} ${(e as { message?: string })?.message ?? ""}`;
  return /revert/i.test(text(error)) || !!error?.walk?.((e) => /revert/i.test(text(e)));
}

const amountFor = (usd: number, quoteUsd: number, decimals: number) =>
  BigInt(Math.floor((usd / quoteUsd) * 10 ** Math.min(decimals, 18))) * 10n ** BigInt(Math.max(0, decimals - 18));

export async function getEvmBalancerPools(chain: ChainConfig, token: string): Promise<BalancerPools | null> {
  const client = getEvmClient(chain);
  if (!(await balancerVaultOn(client, chain))) return null;
  const address = getAddress(token);
  const [decimalsAnswer, hashes, prices] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "decimals" }).catch(() => null),
    recentTransferHashes(chain, address, BALANCER_V2_VAULT).catch(() => null),
    getOnchainPrices(client, chain, []).catch(() => null),
  ]);
  const empty = (searched: boolean): BalancerPools => ({
    chain: chain.key,
    token: address,
    pools: [],
    recentSearched: searched,
  });
  if (decimalsAnswer === null) return empty(hashes !== null);
  if (hashes === null) return empty(false);
  const decimals = Number(decimalsAnswer);

  // Pool ids named by the Vault's events in those transactions.
  const receipts = await Promise.all(
    hashes.slice(0, MAX_RECEIPTS).map((h) => client.getTransactionReceipt({ hash: h as Hex }).catch(() => null)),
  );
  const vault = BALANCER_V2_VAULT.toLowerCase();
  const ids = new Set<string>();
  for (const receipt of receipts)
    for (const log of receipt?.logs ?? []) {
      const [topic0, id] = log.topics;
      if (log.address.toLowerCase() !== vault || !id) continue;
      if (topic0 === BALANCER_EVENTS.swap || topic0 === BALANCER_EVENTS.poolBalanceChanged) ids.add(id.toLowerCase());
    }
  const idList = [...ids].slice(0, MAX_POOL_IDS);
  if (idList.length === 0) return empty(true);

  const info = await client.multicall({
    allowFailure: true,
    contracts: idList.flatMap((id) => [
      {
        address: BALANCER_V2_VAULT as Hex,
        abi: balancerVaultAbi,
        functionName: "getPoolTokens" as const,
        args: [id as Hex] as const,
      },
      {
        address: BALANCER_V2_VAULT as Hex,
        abi: balancerVaultAbi,
        functionName: "getPool" as const,
        args: [id as Hex] as const,
      },
    ]),
  });
  const t = address.toLowerCase();
  const pools = idList.flatMap((id, k) => {
    const tokensAnswer = info[2 * k];
    const poolAnswer = info[2 * k + 1];
    if (tokensAnswer?.status !== "success" || poolAnswer?.status !== "success") return [];
    const [coins] = tokensAnswer.result as readonly [readonly string[], readonly bigint[], bigint];
    const pool = getAddress((poolAnswer.result as readonly [string, number])[0]);
    // The pool's own share token sits among its coins in some designs: it isn't a coin of the pair.
    const list = coins.map((c) => c.toLowerCase()).filter((c) => c !== pool.toLowerCase());
    return list.includes(t) ? [{ id, pool, coins: list }] : [];
  });
  if (pools.length === 0) return empty(true);

  // The coin each pool is priced in: a stablecoin first, else the wrapped coin.
  const config = chainDex[chain.key];
  const stables = config.quotes.filter((q) => q.role === "stable");
  const wrapped = config.quotes.find((q) => q.role === "wrapped-native")!;
  const quoteUsd = new Map<string, number>(stables.map((q) => [q.address.toLowerCase(), 1]));
  // The coin's price sizes the test sales: zero or a broken number would make them impossible to size.
  if (usableUsd(prices?.native?.usd)) quoteUsd.set(wrapped.address.toLowerCase(), prices.native.usd);
  const quoteFor = (coins: string[]) =>
    [...stables, wrapped].find((q) => coins.includes(q.address.toLowerCase()) && quoteUsd.has(q.address.toLowerCase()));
  const tested = pools.flatMap((p) => {
    const quote = quoteFor(p.coins);
    return quote ? [{ ...p, quote, usd: quoteUsd.get(quote.address.toLowerCase())! }] : [];
  });

  // $1,000 test sale, then the depth sales, for pools with a quote coin.
  const reference = tested.length
    ? await client.multicall({
        allowFailure: true,
        batchSize: PROBE_BATCH_BYTES,
        contracts: tested.map((p) =>
          querySaleCall(p.id, p.quote.address, address, amountFor(REFERENCE_USD, p.usd, p.quote.decimals)),
        ),
      })
    : [];
  const answered = tested.flatMap((p, k) => {
    const r = reference[k];
    const out = r?.status === "success" ? boughtAmount(r.result as readonly bigint[]) : null;
    const got = out === null ? 0 : Number(out) / 10 ** decimals;
    return got > 0 ? [{ ...p, priceInQuote: REFERENCE_USD / p.usd / got }] : [];
  });
  const probes = answered.length
    ? await client.multicall({
        allowFailure: true,
        batchSize: PROBE_BATCH_BYTES,
        contracts: answered.flatMap((p) =>
          V4_PROBES_USD.map((usd) =>
            querySaleCall(p.id, p.quote.address, address, amountFor(usd, p.usd, p.quote.decimals)),
          ),
        ),
      })
    : [];
  const readings = new Map(
    answered.map((p, k) => [
      p.id,
      {
        usd: p.priceInQuote * p.usd,
        depthUsd: depthFromProbes(
          V4_PROBES_USD.map((usd, n) => {
            const r = probes[k * V4_PROBES_USD.length + n];
            const out = r?.status === "success" ? boughtAmount(r.result as readonly bigint[]) : null;
            // A sale the pool refuses (weighted pools take at most 30% of a balance) is a failed test, not an unknown.
            const got = out !== null ? Number(out) / 10 ** decimals : refusedByPool(r) ? 0 : null;
            return { usd, sold: usd / p.usd, got };
          }),
          p.priceInQuote,
        ),
      },
    ]),
  );

  // Share-token symbols (pool names) and the paired coins' symbols.
  const paired = pools.map((p) => {
    const quote = tested.find((x) => x.id === p.id)?.quote.address.toLowerCase();
    return quote ?? p.coins.find((c) => c !== t)!;
  });
  const lookup = [...new Set([...pools.map((p) => p.pool.toLowerCase()), ...paired])];
  const symbols = await client.multicall({
    allowFailure: true,
    contracts: lookup.map((a) => ({ address: getAddress(a), abi: erc20Abi, functionName: "symbol" as const })),
  });
  const symbolOf = new Map(
    lookup.map((a, i) => {
      const r = symbols[i];
      return [a, r?.status === "success" ? sanitizeTokenText(r.result, 32) : ""];
    }),
  );

  const facts: BalancerPoolFact[] = pools.map((p, k) => {
    const withQuote = tested.some((x) => x.id === p.id);
    const r = readings.get(p.id);
    const status: BalancerPoolFact["status"] = !withQuote
      ? "other-pair"
      : !r
        ? refusedByPool(reference[tested.findIndex((x) => x.id === p.id)])
          ? "no-trade"
          : "untested"
        : r.depthUsd === null
          ? "untested"
          : r.depthUsd > 0
            ? "priced"
            : "thin";
    return {
      id: p.id,
      pool: p.pool,
      name: symbolOf.get(p.pool.toLowerCase()) ?? "",
      paired: { address: getAddress(paired[k]!), symbol: symbolOf.get(paired[k]!) || "?" },
      coins: p.coins.length,
      priceUsd: status === "priced" ? r!.usd : null,
      depthUsd: r ? r.depthUsd : null,
      status,
    };
  });
  return { chain: chain.key, token: address, pools: sortBalancerPools(facts), recentSearched: true };
}
