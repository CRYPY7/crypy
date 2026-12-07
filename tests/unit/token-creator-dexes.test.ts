/** The exchange choice on the Token Creator result page and in the lock picker (lib/token-creator/onchain.ts). */
import { describe, expect, it } from "vitest";
import { tcChainVisible } from "@/config/token-creator";
import {
  DEXES,
  addLiquidityUrl,
  dexOptions,
  dexTakesTaxTokens,
  v2PairAddress,
  v2Pools,
} from "@/lib/token-creator/onchain";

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
    expect(dexOptions("optimism")).toEqual([]);
  });

  it("offers Uniswap v2 and Aerodrome on Base, Uniswap v2 and Camelot on Arbitrum, QuickSwap and Uniswap v2 on Polygon", () => {
    expect(dexOptions("base").map((d) => d.id)).toEqual(["uniswap-v2", "aerodrome", "uniswap-v3-v4"]);
    expect(dexOptions("arbitrum").map((d) => d.id)).toEqual(["uniswap-v2", "camelot-v2", "uniswap-v3-v4"]);
    expect(dexOptions("polygon").map((d) => d.id)).toEqual(["quickswap-v2", "uniswap-v2"]);
  });

  // Pool addresses read from each factory on-chain on 2026-12-06 (getPair / Aerodrome getPool(…, false)).
  it.each([
    [
      "base",
      "uniswap-v2",
      "0x4200000000000000000000000000000000000006",
      "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "0x88A43bbDF9D098eEC7bCEda4e2494615dfD9bB9C",
    ],
    [
      "base",
      "aerodrome",
      "0x4200000000000000000000000000000000000006",
      "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      "0xcDAC0d6c6C59727a65F871236188350531885C43",
    ],
    [
      "arbitrum",
      "uniswap-v2",
      "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
      "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      "0xF64Dfe17C8b87F012FCf50FbDA1D62bfA148366a",
    ],
    [
      "arbitrum",
      "camelot-v2",
      "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
      "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
      "0x54B26fAf3671677C19F70c4B879A6f7B898F732c",
    ],
    [
      "polygon",
      "quickswap-v2",
      "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
      "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174",
      "0x6e7a5FAFcec6BB1e78bAE2A1F0B612012BF14827",
    ],
    [
      "polygon",
      "uniswap-v2",
      "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
      "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
      "0x1f0c5400A3C7E357CC7c9A3D2f7Fe6DDF629D868",
    ],
  ])("computes %s %s pools like the factory does", (chain, id, a, b, pool) => {
    const d = dexOptions(chain).find((x) => x.id === id)!;
    expect(v2PairAddress({ factory: d.factory!, initCodeHash: d.initCodeHash!, solidly: d.solidly }, a, b)).toBe(pool);
  });

  it("keeps tax tokens to plain v2 pools (not v3/v4, not Aerodrome), while Aerodrome LP can still be locked", () => {
    const base = dexOptions("base");
    expect(base.filter(dexTakesTaxTokens).map((d) => d.id)).toEqual(["uniswap-v2"]);
    expect(v2Pools("base", TOKEN).map((p) => p.dexId)).toEqual(["uniswap-v2", "aerodrome"]);
  });

  it("lists the new networks only once CRYPY's contracts are deployed there", () => {
    expect(tcChainVisible("bsc")).toBe(true);
    expect(tcChainVisible("ethereum")).toBe(true);
    for (const key of ["base", "arbitrum", "polygon", "base-sepolia", "arbitrum-sepolia", "polygon-amoy"])
      expect(tcChainVisible(key), key).toBe(false);
    expect(tcChainVisible("sepolia")).toBe(true);
  });

  it("opens each exchange with the token chosen where the exchange allows it", () => {
    const [pancakeV2, pancakeV3] = dexOptions("bsc");
    expect(pancakeV2!.url(TOKEN)).toBe(
      "https://pancakeswap.finance/v2/add/BNB/0x1234567890AbcdEF1234567890aBcdef12345678?chain=bsc&persistChain=1",
    );
    expect(pancakeV3!.url(TOKEN)).toContain(
      "/add/BNB/0x1234567890AbcdEF1234567890aBcdef12345678?chain=bsc&persistChain=1",
    );
    // Every Uniswap v2 link names its network, so a wallet on another one still opens the right chain.
    for (const chain of ["ethereum", "base", "arbitrum", "polygon", "sepolia"] as const) {
      const uni = dexOptions(chain).find((d) => d.id === "uniswap-v2")!;
      expect(uni.url(TOKEN), chain).toContain(`?chain=${chain}&`);
    }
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
