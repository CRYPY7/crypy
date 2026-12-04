import "server-only";
import { type Hex, getAddress, parseAbi } from "viem";

/**
 * How to find and read a pool of each exchange design, shared by the price engine (dex.ts / prices.ts) and token
 * security (security/pools.ts). A design is about the contracts' interface, not the brand:
 *   - v2:      Uniswap v2 and its forks — factory.getPair(a, b); one pair per token pair.
 *   - solidly: Solidly-style pairs (Velodrome / Aerodrome v2, Etherex and Lynex legacy) — volatile pools only,
 *              factory.getPool(a, b, false) or, on older forks, factory.getPair(a, b, false). Stable pools follow a
 *              different curve, so their balances don't give a price; they are left out.
 *   - v3:      Uniswap v3 and forks with fee tiers — factory.getPool(a, b, fee).
 *   - cl:      concentrated-liquidity forks keyed by tick spacing (Velodrome / Aerodrome Slipstream, Etherex and Nile
 *              CL) — factory.getPool(a, b, tickSpacing).
 *   - algebra: Algebra pools (Lynex) — factory.poolByPair(a, b); one pool per token pair.
 * Every concentrated pool's price is the first value of slot0() (globalState() for Algebra): sqrtPriceX96. Only that
 * first value is decoded, because the rest of the answer differs between forks.
 */
export type PoolDesign = "v2" | "solidly" | "v3" | "cl" | "algebra";

export interface PoolSource {
  design: PoolDesign;
  factory: string;
  /** v3: fee tiers to look for. */
  fees?: number[];
  /** cl: tick spacings to look for. */
  tickSpacings?: number[];
  /** solidly: the factory's lookup function (Velodrome and Aerodrome: getPool; older forks: getPair). */
  solidlyLookup?: "getPool" | "getPair";
}

const v2Factory = parseAbi(["function getPair(address, address) view returns (address)"]);
const solidlyGetPool = parseAbi(["function getPool(address, address, bool) view returns (address)"]);
const solidlyGetPair = parseAbi(["function getPair(address, address, bool) view returns (address)"]);
const v3Factory = parseAbi(["function getPool(address, address, uint24) view returns (address)"]);
const clFactory = parseAbi(["function getPool(address, address, int24) view returns (address)"]);
const algebraFactory = parseAbi(["function poolByPair(address, address) view returns (address)"]);
const slot0Price = parseAbi(["function slot0() view returns (uint160)"]);
const globalStatePrice = parseAbi(["function globalState() view returns (uint160)"]);

export const isConcentrated = (design: PoolDesign) => design === "v3" || design === "cl" || design === "algebra";

export interface PoolQuery {
  /** Fee tier (v3) or tick spacing (cl); null for designs with one pool per pair. */
  variant: number | null;
  call: { address: Hex; abi: readonly unknown[]; functionName: string; args: readonly unknown[] };
}

/** The factory calls that find the pools of `token` against `quote` for one exchange. */
export function poolQueries(source: PoolSource, token: string, quote: string): PoolQuery[] {
  const factory = getAddress(source.factory);
  const [t, q] = [getAddress(token), getAddress(quote)];
  switch (source.design) {
    case "v2":
      return [{ variant: null, call: { address: factory, abi: v2Factory, functionName: "getPair", args: [t, q] } }];
    case "solidly":
      return [
        {
          variant: null,
          call:
            source.solidlyLookup === "getPair"
              ? { address: factory, abi: solidlyGetPair, functionName: "getPair", args: [t, q, false] }
              : { address: factory, abi: solidlyGetPool, functionName: "getPool", args: [t, q, false] },
        },
      ];
    case "v3":
      return (source.fees ?? []).map((fee) => ({
        variant: fee,
        call: { address: factory, abi: v3Factory, functionName: "getPool", args: [t, q, fee] },
      }));
    case "cl":
      return (source.tickSpacings ?? []).map((spacing) => ({
        variant: spacing,
        call: { address: factory, abi: clFactory, functionName: "getPool", args: [t, q, spacing] },
      }));
    case "algebra":
      return [
        { variant: null, call: { address: factory, abi: algebraFactory, functionName: "poolByPair", args: [t, q] } },
      ];
  }
}

/** The call that reads a concentrated pool's sqrtPriceX96. */
export function priceCall(design: PoolDesign, pool: string) {
  return design === "algebra"
    ? { address: getAddress(pool), abi: globalStatePrice, functionName: "globalState" as const }
    : { address: getAddress(pool), abi: slot0Price, functionName: "slot0" as const };
}
