import { type Dec, ZERO, cmp, dec, div } from "@/lib/math/decimal";

/**
 * Pool lookup (F-104): a token pair's v2 pools on the exchanges CRYPY already knows from the Token Creator (TC-1/TC-2
 * exchange list in `lib/token-creator/onchain.ts`, read through `./v2-exchanges`). Each pool address is fixed in advance (CREATE2), so it can be shown
 * even before anyone adds liquidity; the chain says whether a pool is there and what it holds.
 */
export interface PairToken {
  address: string;
  /** Third-party text, sanitized; "" when the token gives none. */
  symbol: string;
  decimals: number;
}

export interface PairPool {
  dexId: string;
  exchange: string;
  /** The CREATE2 address (checksummed). */
  address: string;
  /** A pool contract for this pair is at the address. */
  exists: boolean;
  /** Raw amounts (BigInt strings) of token A and token B in the pool; null when there is no pool. */
  reserveA: string | null;
  reserveB: string | null;
  /** LP token supply (raw, 18 decimals on these exchanges); null when unreadable. */
  lpSupply: string | null;
}

export interface PairLookup {
  chain: string;
  a: PairToken;
  b: PairToken;
  pools: PairPool[];
  checkedAt: number;
}

export type PairLookupError = "not-token" | "same-token" | "unsupported";

const amount = (raw: string, decimals: number): Dec => dec(BigInt(raw), decimals);

/** Price of 1 token A in token B from the pool's reserves (spot, before fees); null for an empty pool. */
export function spotPrice(pool: PairPool, a: PairToken, b: PairToken): Dec | null {
  if (!pool.exists || pool.reserveA === null || pool.reserveB === null) return null;
  const ra = amount(pool.reserveA, a.decimals);
  const rb = amount(pool.reserveB, b.decimals);
  if (cmp(ra, ZERO) <= 0 || cmp(rb, ZERO) <= 0) return null;
  return div(rb, ra, 18);
}

/** Pools that hold both tokens, largest token-B side first (comparable within one pair). */
export function sortPools(pools: readonly PairPool[]): PairPool[] {
  const size = (p: PairPool) => (p.exists && p.reserveB ? BigInt(p.reserveB) : -1n);
  return [...pools].sort((x, y) => (size(y) > size(x) ? 1 : size(y) < size(x) ? -1 : 0));
}
