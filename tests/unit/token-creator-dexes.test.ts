/** The exchange choice on the Token Creator result page and in the lock picker (lib/token-creator/onchain.ts). */
import { describe, expect, it } from "vitest";
import { DEXES, addLiquidityUrl, dexOptions, v2PairAddress, v2Pools } from "@/lib/token-creator/onchain";

const TOKEN = "0x1234567890abcdef1234567890abcdef12345678";

describe("exchanges per network", () => {
  it("recommends a v2 exchange first on every network, so its LP token can be locked", () => {
    for (const [chain, list] of Object.entries(DEXES)) {
      expect(list!.length, chain).toBeGreaterThan(0);
      expect(list![0]!.kind, chain).toBe("v2");
      for (const d of list!) {
        expect(d.url(TOKEN).startsWith("https://"), d.id).toBe(true);
        if (d.kind === "v2") expect(d.factory && d.initCodeHash, d.id).toBeTruthy();
      }
    }
  });

  it("offers PancakeSwap v2 and v3 on BNB Chain, and Uniswap v2, SushiSwap v2 and Uniswap v3/v4 on Ethereum", () => {
    expect(dexOptions("bsc").map((d) => d.id)).toEqual(["pancakeswap-v2", "pancakeswap-v3"]);
    expect(dexOptions("ethereum").map((d) => d.id)).toEqual(["uniswap-v2", "sushiswap-v2", "uniswap-v3-v4"]);
    expect(dexOptions("base")).toEqual([]);
  });

  it("opens each exchange with the token chosen where the exchange allows it", () => {
    const [pancakeV2, pancakeV3] = dexOptions("bsc");
    expect(pancakeV2!.url(TOKEN)).toBe(
      "https://pancakeswap.finance/v2/add/BNB/0x1234567890AbcdEF1234567890aBcdef12345678?chain=bsc",
    );
    expect(pancakeV3!.url(TOKEN)).toContain("/add/BNB/0x1234567890AbcdEF1234567890aBcdef12345678?chain=bsc");
    const sushi = dexOptions("ethereum").find((d) => d.id === "sushiswap-v2")!;
    expect(sushi.prefill).toBe(false);
    // The recommended exchange is still the result page's default link.
    expect(addLiquidityUrl("ethereum", TOKEN)).toBe(dexOptions("ethereum")[0]!.url(TOKEN));
  });

  it("computes SushiSwap v2 pools like its factory does (WETH/USDC, read from the chain on 2026-12-06)", () => {
    const sushi = dexOptions("ethereum").find((d) => d.id === "sushiswap-v2")!;
    const pair = v2PairAddress(
      { factory: sushi.factory!, initCodeHash: sushi.initCodeHash! },
      "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
      "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    );
    expect(pair).toBe("0x397FF1542f962076d0BFE58eA045FfA2d347ACa0");
  });

  it("lists the token's pool on every v2 exchange, main exchange first", () => {
    const pools = v2Pools("ethereum", TOKEN);
    expect(pools.map((p) => p.dexId)).toEqual(["uniswap-v2", "sushiswap-v2"]);
    expect(pools.every((p) => p.pairedWith === "WETH")).toBe(true);
    expect(new Set(pools.map((p) => p.address)).size).toBe(2);
    expect(v2Pools("bsc", TOKEN).map((p) => p.dexId)).toEqual(["pancakeswap-v2"]);
  });
});
