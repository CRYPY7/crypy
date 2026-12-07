/**
 * A token's Balancer v2 pools (Phase 3 step 8b, F-105), for the token page's Market tab: pools the token was recently
 * traded in or added to, found through Balancer's Vault, each priced and depth-tested when it also holds a stablecoin
 * or the wrapped coin. Family-neutral facts; the EVM adapter reads them.
 */
export interface BalancerPoolFact {
  /** The pool id (bytes32 hex). */
  id: string;
  /** The pool's own contract (its share token). */
  pool: string;
  /** The pool's share-token symbol (third-party text, sanitized); empty when it has none. */
  name: string;
  /** The coin the price is quoted in, or for "other-pair" the pool's first other coin. */
  paired: { address: string; symbol: string };
  /** How many coins the pool holds (Balancer pools can hold 2 to 8). */
  coins: number;
  /** USD price of the token in this pool; null when it isn't used for a price (see `status`). */
  priceUsd: number | null;
  /** The largest test sale (USD) the pool took with less than 5% loss; null when not tested. */
  depthUsd: number | null;
  /**
   * priced: deep enough to give a price;
   * thin: took less than the smallest test sale;
   * no-trade: the pool didn't answer even a $1,000 test sale (paused, empty or closed);
   * untested: the test sales couldn't be quoted just now;
   * other-pair: the pool holds no stablecoin or wrapped coin, so CRYPY has no USD price to test it with.
   */
  status: "priced" | "thin" | "no-trade" | "untested" | "other-pair";
}

export interface BalancerPools {
  chain: string;
  token: string;
  pools: BalancerPoolFact[];
  /** False when the token's recent Balancer activity couldn't be searched. */
  recentSearched: boolean;
}

export const MAX_BALANCER_POOLS = 10;

/** Order: priced pools by depth, then untested, thin, other-pair and no-trade; at most MAX_BALANCER_POOLS. */
export function sortBalancerPools(pools: BalancerPoolFact[]): BalancerPoolFact[] {
  const rank = { priced: 0, untested: 1, thin: 2, "other-pair": 3, "no-trade": 4 } as const;
  return [...pools]
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.depthUsd ?? 0) - (a.depthUsd ?? 0))
    .slice(0, MAX_BALANCER_POOLS);
}
