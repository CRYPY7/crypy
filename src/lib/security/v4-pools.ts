/**
 * A token's Uniswap v4 pools (Phase 3 step 7, F-105), for the token page's Market tab. Family-neutral facts: the EVM
 * adapter finds them (standard hook-free pools, plus any pool the token traded or added liquidity in recently) and
 * reads each pool's price.
 */
export interface V4PoolFact {
  /** The pool's id (bytes32 hex). */
  id: string;
  /** Fee in hundredths of a basis point (3000 = 0.3%); dynamic-fee pools report their current fee. */
  fee: number;
  tickSpacing: number;
  /** The hooks contract, or null for a pool without hooks. */
  hooks: string | null;
  /** The other currency: an address, or null for the chain's own coin. */
  paired: { address: string | null; symbol: string };
  /** USD price of the token in this pool; null when it isn't used for a price (see `status`). */
  priceUsd: number | null;
  /** The largest test sale (USD) the pool took with less than 5% loss; null when not tested. */
  depthUsd: number | null;
  /**
   * priced: hook-free, paired with a stablecoin or the coin, deep enough;
   * hooks: custom code runs on every trade, so it isn't used for a price;
   * thin: hook-free but took less than the smallest test sale;
   * untested: hook-free, but the test sales couldn't be quoted just now;
   * other-pair: paired with a token CRYPY has no USD price for.
   */
  status: "priced" | "hooks" | "thin" | "untested" | "other-pair";
}

export interface V4Pools {
  chain: string;
  token: string;
  pools: V4PoolFact[];
  /** False when the token's recent v4 activity couldn't be searched (only standard hook-free pools were looked for). */
  recentSearched: boolean;
}

export const MAX_V4_POOLS = 10;

/**
 * Order: priced pools by depth, then pools with hooks (a warning worth seeing even in a short list), then the others;
 * at most MAX_V4_POOLS.
 */
export function sortV4Pools(pools: V4PoolFact[]): V4PoolFact[] {
  const rank = { priced: 0, hooks: 1, untested: 2, thin: 3, "other-pair": 4 } as const;
  return [...pools]
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.depthUsd ?? 0) - (a.depthUsd ?? 0) || a.fee - b.fee)
    .slice(0, MAX_V4_POOLS);
}

/** "0.3%" from 3000; dynamic fees (above 1,000,000) aren't a percentage. */
export function feePercent(fee: number): number | null {
  return fee >= 0 && fee <= 1_000_000 ? fee / 10_000 : null;
}
