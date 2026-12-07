/**
 * A token's Curve pools (Phase 3 step 8, F-105), for the token page's Market tab: the pools Curve's own registry lists
 * for the token and one of the chain's quote coins (stablecoins, the wrapped coin or the coin itself), each with its
 * price and tested depth. Family-neutral facts; the EVM adapter reads them.
 */
export interface CurvePoolFact {
  /** The pool contract. */
  pool: string;
  /** The pool's name in Curve's registry (third-party text, sanitized); empty when it has none. */
  name: string;
  /** The quote coin: an address, or null for the chain's own coin. */
  paired: { address: string | null; symbol: string };
  /** USD price of the token in this pool; null when it isn't used for a price (see `status`). */
  priceUsd: number | null;
  /** The largest test sale (USD) the pool took with less than 5% loss; null when not tested. */
  depthUsd: number | null;
  /**
   * priced: deep enough to give a price;
   * thin: took less than the smallest test sale;
   * no-trade: the pool didn't answer even a $1,000 test sale (it may be empty or closed);
   * untested: the test sales couldn't be quoted just now.
   */
  status: "priced" | "thin" | "no-trade" | "untested";
}

export interface CurvePools {
  chain: string;
  token: string;
  pools: CurvePoolFact[];
}

export const MAX_CURVE_POOLS = 10;

/** Order: priced pools by depth, then untested, thin and no-trade; at most MAX_CURVE_POOLS. */
export function sortCurvePools(pools: CurvePoolFact[]): CurvePoolFact[] {
  const rank = { priced: 0, untested: 1, thin: 2, "no-trade": 3 } as const;
  return [...pools]
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.depthUsd ?? 0) - (a.depthUsd ?? 0))
    .slice(0, MAX_CURVE_POOLS);
}
