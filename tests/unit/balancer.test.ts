/**
 * Balancer v2 (Phase 3 step 8b) with fixed answers: the Vault's event topics, the sale query's shape and answer, and
 * the order of a token's pool list.
 */
import { describe, expect, it, vi } from "vitest";
import { type BalancerPoolFact, MAX_BALANCER_POOLS, sortBalancerPools } from "@/lib/security/balancer-pools";

vi.mock("server-only", () => ({}));

describe("Balancer v2 Vault", () => {
  it("event topics match the Vault's Swap and PoolBalanceChanged events", async () => {
    const { BALANCER_EVENTS } = await import("@/server/chains/evm/balancer");
    expect(BALANCER_EVENTS.swap).toBe("0x2170c741c41531aec20e7c107c24eecfdd15e69c9bb0a8dd37b1840b9e0b207b");
    expect(BALANCER_EVENTS.poolBalanceChanged).toBe(
      "0xe5ce249087ce04f05a957192435400fd97868dba0e6a4b4c049abf8af80dae78",
    );
  });

  it("a sale query sells asset 0 for asset 1 in one pool, given the amount in, from no one", async () => {
    const { querySaleCall } = await import("@/server/chains/evm/balancer");
    const id = "0x5c6ee304399dbdb9c8ef030ab642b10820db8f56000200000000000000000014";
    const call = querySaleCall(
      id,
      "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      "0xba100000625a3754423978a60c9317c58a424e3D",
      1_000n,
    );
    const [kind, swaps, assets, funds] = call.args;
    expect(kind).toBe(0);
    expect(swaps).toEqual([{ poolId: id, assetInIndex: 0n, assetOutIndex: 1n, amount: 1_000n, userData: "0x" }]);
    expect(assets).toEqual([
      "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      "0xba100000625a3754423978a60c9317c58a424e3D",
    ]);
    expect(funds.sender).toBe("0x0000000000000000000000000000000000000000");
  });

  it("reads the amount bought from the answer (the bought asset's change is negative)", async () => {
    const { boughtAmount } = await import("@/server/chains/evm/balancer");
    expect(boughtAmount([1_000n, -424n])).toBe(424n);
    expect(boughtAmount([1_000n, 0n])).toBeNull();
    expect(boughtAmount([1_000n])).toBeNull();
  });
});

describe("sizing test sales", () => {
  it("only a finite USD price above zero sizes a test sale (else the sale amount can't be worked out)", async () => {
    const { usableUsd } = await import("@/server/chains/evm/v4-prices");
    expect(usableUsd(3_000)).toBe(true);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined, null, "3000"])
      expect(usableUsd(bad)).toBe(false);
  });
});

describe("a token's Balancer pool list", () => {
  const pool = (status: BalancerPoolFact["status"], depthUsd: number | null, n = 0): BalancerPoolFact => ({
    id: `0x${String(n).padStart(64, "0")}`,
    pool: `0x${String(n).padStart(40, "0")}`,
    name: "",
    paired: { address: "0x" + "1".repeat(40), symbol: "USDC" },
    coins: 2,
    priceUsd: status === "priced" ? 1 : null,
    depthUsd,
    status,
  });

  it("priced pools by depth, then untested, thin, other-pair and no-trade", () => {
    const sorted = sortBalancerPools([
      pool("no-trade", null),
      pool("other-pair", null),
      pool("thin", 0),
      pool("untested", null),
      pool("priced", 5_000),
      pool("priced", 50_000),
    ]);
    expect(sorted.map((p) => `${p.status}:${p.depthUsd}`)).toEqual([
      "priced:50000",
      "priced:5000",
      "untested:null",
      "thin:0",
      "other-pair:null",
      "no-trade:null",
    ]);
  });

  it("keeps at most MAX_BALANCER_POOLS", () => {
    expect(sortBalancerPools(Array.from({ length: 13 }, (_, i) => pool("thin", 0, i)))).toHaveLength(
      MAX_BALANCER_POOLS,
    );
  });
});
