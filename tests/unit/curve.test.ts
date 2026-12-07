/**
 * Curve (Phase 3 step 8) with fixed answers: which registry pools become candidates, which get_dy form a pool
 * answers, prices and depth from test sales, and the order of a token's pool list.
 */
import { describe, expect, it, vi } from "vitest";
import { type CurvePoolFact, MAX_CURVE_POOLS, sortCurvePools } from "@/lib/security/curve-pools";

vi.mock("server-only", () => ({}));

const TOKEN = "0x" + "1".repeat(40);
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const POOL_A = "0x" + "a".repeat(40);
const POOL_B = "0x" + "b".repeat(40);
const POOL_C = "0x" + "c".repeat(40);

type Call = {
  functionName: string;
  args: readonly unknown[];
  address: string;
  abi: readonly { inputs?: { type: string }[] }[];
};

/**
 * A pretend chain: the registry knows POOL_A (stableswap, int128), POOL_B (cryptoswap, uint256) and POOL_C (reached
 * only through a base pool). Each pool sells the token at $2, POOL_B slips past 5% above $5,000.
 */
function fakeClient() {
  return {
    readContract: async () => "0x" + "9".repeat(40),
    multicall: async ({ contracts }: { contracts: Call[] }) =>
      contracts.map((c) => {
        if (c.functionName === "find_pools_for_coins")
          return String(c.args[0]).toLowerCase() === USDC.toLowerCase()
            ? { status: "success", result: [POOL_A, POOL_B, POOL_C] }
            : { status: "success", result: [] };
        if (c.functionName === "get_coin_indices")
          return { status: "success", result: [0n, 1n, String(c.args[0]).toLowerCase() === POOL_C] };
        if (c.functionName === "get_dy") {
          const form = c.abi[0]!.inputs![0]!.type;
          const pool = c.address.toLowerCase();
          if ((pool === POOL_A && form !== "int128") || (pool === POOL_B && form !== "uint256"))
            return { status: "failure", error: new Error("revert") };
          const usdc = Number(c.args[2]) / 1e6;
          const slip = pool === POOL_B && usdc > 5_000 ? 0.9 : 1;
          return { status: "success", result: BigInt(Math.floor((usdc / 2) * slip * 1e6)) * 10n ** 12n };
        }
        return { status: "failure", error: new Error("unexpected") };
      }),
  };
}

describe("Curve candidates and readings", () => {
  it("keeps direct pools, skips base-pool routes, and reads each pool in the form it answers", async () => {
    const { getChain } = await import("@/config/chains");
    const { findCurveCandidates, readCurveCandidates } = await import("@/server/chains/evm/curve-prices");
    const { resetCurveRegistries } = await import("@/server/chains/evm/curve");
    resetCurveRegistries();
    const client = fakeClient() as never;
    const chain = getChain("ethereum")!;
    const quotes = [{ currency: USDC, decimals: 6, usdKey: USDC }];
    const candidates = await findCurveCandidates(client, chain, [{ address: TOKEN, decimals: 18 }], undefined, quotes);
    expect(candidates.map((c) => c.pool.toLowerCase())).toEqual([POOL_A, POOL_B]);

    const read = await readCurveCandidates(client, candidates, new Map([[USDC.toLowerCase(), 1]]));
    const byPool = Object.fromEntries(read.map((r) => [r.candidate.pool.toLowerCase(), r]));
    expect(byPool[POOL_A]!.usd).toBeCloseTo(2, 6);
    expect(byPool[POOL_A]!.depthUsd).toBe(500_000);
    expect(byPool[POOL_B]!.usd).toBeCloseTo(2, 6);
    // POOL_B loses 10% above $5,000.
    expect(byPool[POOL_B]!.depthUsd).toBe(5_000);
  });

  it("quote coins without a USD price aren't read", async () => {
    const { readCurveCandidates } = await import("@/server/chains/evm/curve-prices");
    const candidate = {
      token: { address: TOKEN, decimals: 18 },
      quote: { currency: USDC, decimals: 6, usdKey: USDC },
      pool: POOL_A,
      i: 0,
      j: 1,
    };
    expect(await readCurveCandidates(fakeClient() as never, [candidate], new Map())).toEqual([]);
  });
});

describe("a token's Curve pool list", () => {
  const pool = (status: CurvePoolFact["status"], depthUsd: number | null, n = 0): CurvePoolFact => ({
    pool: `0x${String(n).padStart(40, "0")}`,
    name: "",
    paired: { address: null, symbol: "ETH" },
    priceUsd: status === "priced" ? 1 : null,
    depthUsd,
    status,
  });

  it("priced pools by depth, then untested, thin and no-trade", () => {
    const sorted = sortCurvePools([
      pool("no-trade", null),
      pool("thin", 0),
      pool("untested", null),
      pool("priced", 5_000),
      pool("priced", 500_000),
    ]);
    expect(sorted.map((p) => `${p.status}:${p.depthUsd}`)).toEqual([
      "priced:500000",
      "priced:5000",
      "untested:null",
      "thin:0",
      "no-trade:null",
    ]);
  });

  it("keeps at most MAX_CURVE_POOLS", () => {
    expect(sortCurvePools(Array.from({ length: 14 }, (_, i) => pool("thin", 0, i)))).toHaveLength(MAX_CURVE_POOLS);
  });
});
