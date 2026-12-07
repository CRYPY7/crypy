import { describe, expect, it } from "vitest";
import type { PublicClient } from "viem";
import { toPlain } from "@/lib/math/decimal";
import { type PairPool, sortPools, spotPrice } from "@/lib/pools/pair-lookup";
import { poolLookupChains, v2Exchanges, wrappedCoin } from "@/lib/pools/v2-exchanges";
import { v2PairAddress } from "@/lib/token-creator/onchain";
import { readV2Pairs } from "@/server/chains/evm/v2-pairs";

const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const USDC_ETH = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const WETH = "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";

type Call = { address: string; functionName: string };
/** A multicall that answers from a table: `${address}:${functionName}` (lower case) → value; missing → failure. */
function fakeClient(table: Record<string, unknown>, seen: Call[][] = []): PublicClient {
  return {
    multicall: async ({ contracts }: { contracts: Call[] }) => {
      seen.push(contracts);
      return contracts.map((c) => {
        const key = `${c.address.toLowerCase()}:${c.functionName}`;
        return key in table ? { status: "success", result: table[key] } : { status: "failure", error: new Error("x") };
      });
    },
  } as unknown as PublicClient;
}

describe("pool lookup", () => {
  it("covers the live networks with a v2 exchange in the Token Creator's list", () => {
    expect(poolLookupChains(["ethereum", "bsc", "optimism", "base"])).toEqual(["ethereum", "bsc", "base"]);
    expect(v2Exchanges("ethereum").map((e) => e.id)).toEqual(["uniswap-v2", "sushiswap-v2"]);
    expect(v2Exchanges("base").find((e) => e.id === "aerodrome")?.solidly).toBe(true);
    expect(wrappedCoin("bsc")).toEqual({ address: WBNB, symbol: "WBNB" });
  });

  it("works out the spot price from reserves with each token's decimals", () => {
    const pool: PairPool = {
      dexId: "uniswap-v2",
      exchange: "Uniswap v2",
      address: "0x0",
      exists: true,
      reserveA: "2000000000", // 2,000 USDC (6 decimals)
      reserveB: "1000000000000000000", // 1 WETH
      lpSupply: null,
    };
    const a = { address: USDC_ETH, symbol: "USDC", decimals: 6 };
    const b = { address: WETH, symbol: "WETH", decimals: 18 };
    expect(toPlain(spotPrice(pool, a, b)!)).toBe("0.0005");
    expect(spotPrice({ ...pool, reserveA: "0" }, a, b)).toBeNull();
    expect(spotPrice({ ...pool, exists: false, reserveA: null, reserveB: null }, a, b)).toBeNull();
    const none = { ...pool, dexId: "none", exists: false, reserveA: null, reserveB: null };
    const small = { ...pool, dexId: "small", reserveB: "5" };
    expect(sortPools([none, small, pool]).map((p) => p.dexId)).toEqual(["uniswap-v2", "small", "none"]);
  });

  it("reads tokens and pools in one multicall and orders reserves as A and B", async () => {
    const pancake = v2PairAddress(v2Exchanges("bsc")[0]!, USDT_BSC, WBNB).toLowerCase();
    // USDT (0x55…) sorts before WBNB (0xbb…): token0 is USDT.
    const seen: Call[][] = [];
    const client = fakeClient(
      {
        [`${USDT_BSC.toLowerCase()}:decimals`]: 18,
        [`${USDT_BSC.toLowerCase()}:symbol`]: "USDT\u200b",
        [`${WBNB.toLowerCase()}:decimals`]: 18,
        [`${WBNB.toLowerCase()}:symbol`]: "WBNB",
        [`${pancake}:getReserves`]: [600n, 1n, 0],
        [`${pancake}:token0`]: USDT_BSC,
        [`${pancake}:totalSupply`]: 24n,
      },
      seen,
    );
    const result = await readV2Pairs(client, "bsc", WBNB, USDT_BSC);
    if (!("lookup" in result)) throw new Error("expected a lookup");
    expect(seen).toHaveLength(1);
    expect(result.lookup.a).toEqual({ address: WBNB, symbol: "WBNB", decimals: 18 });
    expect(result.lookup.b.symbol).toBe("USDT");
    expect(result.lookup.pools).toEqual([
      {
        dexId: "pancakeswap-v2",
        exchange: "PancakeSwap v2",
        address: v2PairAddress(v2Exchanges("bsc")[0]!, USDT_BSC, WBNB),
        exists: true,
        reserveA: "1",
        reserveB: "600",
        lpSupply: "24",
      },
    ]);
  });

  it("reports no pool when the address holds nothing or a different pair, and refuses non-tokens", async () => {
    const uni = v2PairAddress(v2Exchanges("ethereum")[0]!, USDC_ETH, WETH).toLowerCase();
    const tokens = {
      [`${USDC_ETH.toLowerCase()}:decimals`]: 6,
      [`${USDC_ETH.toLowerCase()}:symbol`]: "USDC",
      [`${WETH.toLowerCase()}:decimals`]: 18,
      [`${WETH.toLowerCase()}:symbol`]: "WETH",
    };
    const wrongPair = await readV2Pairs(
      fakeClient({ ...tokens, [`${uni}:getReserves`]: [1n, 1n, 0], [`${uni}:token0`]: WBNB }),
      "ethereum",
      USDC_ETH,
      WETH,
    );
    if (!("lookup" in wrongPair)) throw new Error("expected a lookup");
    expect(wrongPair.lookup.pools.map((p) => [p.dexId, p.exists, p.reserveA])).toEqual([
      ["uniswap-v2", false, null],
      ["sushiswap-v2", false, null],
    ]);
    const notToken = await readV2Pairs(
      fakeClient({ ...tokens, [`${WETH.toLowerCase()}:decimals`]: 300 }),
      "ethereum",
      USDC_ETH,
      WETH,
    );
    expect(notToken).toEqual({ error: "not-token" });
  });
});
