import { describe, expect, it } from "vitest";
import { chosenPairPool, v2PairPools } from "@/lib/token-creator/onchain";
import { summarizeLiquidity } from "@/server/token-creator/facts";

/**
 * The result page's "Add liquidity" step looks at every pair the token can be added with (coin, USDT, USDC), not only
 * the coin. The owner's SUN token was added as SUN/USDT on PancakeSwap v2 and the step stayed open.
 */

// The owner's token and its real PancakeSwap v2 SUN/USDT pool (factory getPair, read from BNB Chain on 2026-12-08;
// the pool held liquidity, SUN/WBNB and SUN/USDC had none).
const SUN = "0x969e745e9a17b476d0222df6ADfC39c82719b885";
const SUN_USDT = "0xB96059eB20fF644896b1dcc4c62e161Cc35B1c13";

describe("v2PairPools", () => {
  it("lists the coin first, then USDT and USDC, on every v2 exchange", () => {
    const pools = v2PairPools("bsc", SUN);
    expect(pools.map((p) => `${p.dexId}:${p.pairedWith}`)).toEqual([
      "pancakeswap-v2:WBNB",
      "pancakeswap-v2:USDT",
      "pancakeswap-v2:USDC",
    ]);
    // Worked out like PancakeSwap's factory does: the same address it returns for SUN/USDT.
    expect(pools.find((p) => p.pairedWith === "USDT")!.address).toBe(SUN_USDT);
  });

  it("keeps tax tokens to the coin (the pool they mark and tax)", () => {
    expect(v2PairPools("bsc", SUN, true).map((p) => p.pairedWith)).toEqual(["WBNB"]);
  });

  it("pairs every v2 exchange of the network with the network's stablecoins", () => {
    const eth = v2PairPools("ethereum", SUN);
    const exchanges = [...new Set(eth.map((p) => p.dexId))];
    expect(exchanges.length).toBeGreaterThan(1);
    for (const id of exchanges)
      expect(eth.filter((p) => p.dexId === id).map((p) => p.pairedWith)).toEqual(["WETH", "USDT", "USDC"]);
  });
});

describe("summarizeLiquidity", () => {
  const pools = v2PairPools("bsc", SUN);

  it("ticks the exchange when any pair holds liquidity, naming that pair", () => {
    expect(summarizeLiquidity(pools, [false, true, false])).toEqual({
      "pancakeswap-v2": { has: true, pairedWith: "USDT" },
    });
  });

  it("prefers the coin when several pairs hold liquidity", () => {
    expect(summarizeLiquidity(pools, [true, true, null])["pancakeswap-v2"]).toEqual({ has: true, pairedWith: "WBNB" });
  });

  it("says 'no' only when every pair was read, and 'unknown' when one couldn't be", () => {
    expect(summarizeLiquidity(pools, [false, false, false])["pancakeswap-v2"]).toEqual({
      has: false,
      pairedWith: null,
    });
    expect(summarizeLiquidity(pools, [false, null, false])["pancakeswap-v2"]).toEqual({
      has: null,
      pairedWith: null,
    });
    expect(summarizeLiquidity(pools, [null, true, false])["pancakeswap-v2"]).toEqual({
      has: true,
      pairedWith: "USDT",
    });
  });
});

describe("summarizeLiquidity, locked LP", () => {
  const pools = v2PairPools("bsc", SUN);

  it("marks the exchange locked when the pool with liquidity has LP tokens in CRYPY's lock", () => {
    expect(summarizeLiquidity(pools, [false, true, false], [false, true, false])["pancakeswap-v2"]).toEqual({
      has: true,
      pairedWith: "USDT",
      locked: true,
    });
    expect(summarizeLiquidity(pools, [true, false, false], [false, false, false])["pancakeswap-v2"]?.locked).toBe(
      false,
    );
  });

  it("never marks a pool without liquidity as locked", () => {
    expect(
      summarizeLiquidity(pools, [false, false, false], [true, true, true])["pancakeswap-v2"]?.locked,
    ).toBeUndefined();
  });
});

describe("chosenPairPool", () => {
  const pools = v2PairPools("bsc", SUN);

  it("picks the pool with liquidity, so 'Lock the liquidity' opens with that LP token", () => {
    const chosen = chosenPairPool(pools, { "pancakeswap-v2": { has: true, pairedWith: "USDT" } }, "pancakeswap-v2");
    expect(chosen?.address).toBe(SUN_USDT);
    expect(chosen?.pairedWith).toBe("USDT");
  });

  it("falls back to the coin's pool before any liquidity is added", () => {
    const empty = chosenPairPool(pools, { "pancakeswap-v2": { has: false, pairedWith: null } }, "pancakeswap-v2");
    expect(empty?.pairedWith).toBe("WBNB");
    expect(chosenPairPool(pools, {}, "pancakeswap-v2")?.pairedWith).toBe("WBNB");
  });

  it("has no pool on an exchange without v2 pools", () => {
    expect(chosenPairPool(pools, {}, "pancakeswap-v3")).toBeNull();
    expect(chosenPairPool(pools, {}, undefined)).toBeNull();
  });
});
