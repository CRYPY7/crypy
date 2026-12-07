/**
 * Uniswap v4 (Phase 3 step 7) with fixed answers: pool ids, key order, prices from sqrtPriceX96, depth from quoter
 * probes, and the order of a token's pool list.
 */
import { describe, expect, it, vi } from "vitest";
import { zeroAddress } from "viem";
import { MAX_V4_POOLS, type V4PoolFact, feePercent, sortV4Pools } from "@/lib/security/v4-pools";

vi.mock("server-only", () => ({}));

const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const UNI = "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984";

describe("pool keys and ids", () => {
  it("sorts the currencies by address, the coin (address 0) first", async () => {
    const { sortedKey } = await import("@/server/chains/evm/uniswap-v4");
    const key = sortedKey(USDC, zeroAddress, 500, 10);
    expect(key.currency0).toBe(zeroAddress);
    expect(key.currency1).toBe(USDC);
    expect(sortedKey(USDC.toLowerCase(), UNI, 3000, 60).currency0).toBe(UNI);
    expect(key.hooks).toBe(zeroAddress);
  });

  it("matches the ids of real pools on Ethereum", async () => {
    const { poolId, sortedKey } = await import("@/server/chains/evm/uniswap-v4");
    // ETH–USDC 0.05%, the largest v4 pool.
    expect(poolId(sortedKey(zeroAddress, USDC, 500, 10))).toBe(
      "0x21c67e77068de97969ba93d4aab21826d33ca12bb9f565d8496e8fda8a82ca27",
    );
    // UNI–USDC 0.3% (read live from the PoolManager's events).
    expect(poolId(sortedKey(UNI, USDC, 3000, 60))).toBe(
      "0x9a5c1d2f4a7a7962a63259de6fcc1afb1d0aa1abdf5d19c23d22fd78953c5167",
    );
  });

  it("tells pools with hooks apart", async () => {
    const { hasHooks, sortedKey } = await import("@/server/chains/evm/uniswap-v4");
    expect(hasHooks(sortedKey(UNI, USDC, 3000, 60))).toBe(false);
    expect(hasHooks(sortedKey(UNI, USDC, 3000, 60, "0x9C7155D7216454D9d894F792c8B5C564F2c66AcC"))).toBe(true);
  });

  it("quotes a sale in the right direction", async () => {
    const { quoteCall, sortedKey, v4Deployments } = await import("@/server/chains/evm/uniswap-v4");
    const key = sortedKey(zeroAddress, USDC, 500, 10);
    expect(quoteCall(v4Deployments.ethereum!, key, zeroAddress, 1n).args[0].zeroForOne).toBe(true);
    expect(quoteCall(v4Deployments.ethereum!, key, USDC, 1n).args[0].zeroForOne).toBe(false);
  });
});

describe("prices and depth", () => {
  it("reads a price from sqrtPriceX96 either way round", async () => {
    const { v4Price } = await import("@/server/chains/evm/v4-prices");
    const { sortedKey } = await import("@/server/chains/evm/uniswap-v4");
    const key = sortedKey(zeroAddress, USDC, 500, 10);
    // ETH at $2,000: 2,000 × 10^6 raw USDC per 10^18 raw ETH.
    const sqrt = BigInt(Math.round(Math.sqrt(2000e6 / 1e18) * 2 ** 96));
    expect(v4Price(sqrt, key, zeroAddress, 18, 6)).toBeCloseTo(2000, 6);
    // The same pool from USDC's side: 1 USDC = 1/2,000 ETH.
    expect(v4Price(sqrt, key, USDC, 6, 18)).toBeCloseTo(0.0005, 10);
    expect(v4Price(0n, key, zeroAddress, 18, 6)).toBeNull();
  });

  it("depth is the largest probe that lost less than 5%", async () => {
    const { depthFromProbes } = await import("@/server/chains/evm/v4-prices");
    // Price 2 quote units per token: selling 10 quote units should get 5 tokens.
    const probes = (got: (number | null)[]) =>
      [5_000, 50_000, 500_000].map((usd, i) => ({ usd, sold: 10 * 10 ** i, got: got[i]! }));
    expect(depthFromProbes(probes([5, 50, 500]), 2)).toBe(500_000);
    expect(depthFromProbes(probes([4.9, 48, 300]), 2)).toBe(50_000);
    expect(depthFromProbes(probes([4.7, 50, 500]), 2)).toBe(0);
    expect(depthFromProbes(probes([5, null, 500]), 2)).toBe(5_000);
    // The smallest sale couldn't be quoted: not tested, rather than thin.
    expect(depthFromProbes(probes([null, 50, 500]), 2)).toBeNull();
  });
});

describe("a token's pool list", () => {
  const pool = (status: V4PoolFact["status"], depthUsd: number | null, fee = 3000): V4PoolFact => ({
    id: `0x${status}${depthUsd}${fee}`,
    fee,
    tickSpacing: 60,
    hooks: status === "hooks" ? "0x9C7155D7216454D9d894F792c8B5C564F2c66AcC" : null,
    paired: { address: null, symbol: "ETH" },
    priceUsd: status === "priced" ? 1 : null,
    depthUsd,
    status,
  });

  it("lists priced pools by depth, then pools with hooks, then the rest", () => {
    const sorted = sortV4Pools([
      pool("other-pair", null),
      pool("thin", 0),
      pool("hooks", null),
      pool("priced", 5_000),
      pool("priced", 500_000),
    ]);
    expect(sorted.map((p) => `${p.status}:${p.depthUsd}`)).toEqual([
      "priced:500000",
      "priced:5000",
      "hooks:null",
      "thin:0",
      "other-pair:null",
    ]);
  });

  it("keeps at most MAX_V4_POOLS", () => {
    expect(sortV4Pools(Array.from({ length: 15 }, (_, i) => pool("thin", 0, i)))).toHaveLength(MAX_V4_POOLS);
  });

  it("fee percentages; dynamic fees aren't one", () => {
    expect(feePercent(3000)).toBe(0.3);
    expect(feePercent(100)).toBe(0.01);
    expect(feePercent(0x800000)).toBeNull();
  });
});
