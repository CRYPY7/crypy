/**
 * Balancer v2 live (LIVE=1): which networks' Vault reports that network's wrapped coin, and BAL's pools on Ethereum
 * (the 80/20 BAL–WETH pool) found from recent trades and priced close to its price elsewhere.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const BAL = "0xba100000625a3754423978a60c9317c58a424e3D";

describe.skipIf(process.env.LIVE !== "1")("Balancer v2 (live)", () => {
  it("the Vault runs on the networks whose WETH() is their wrapped coin", async () => {
    const { liveChains } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { balancerVaultOn } = await import("@/server/chains/evm/balancer");
    const report: Record<string, boolean> = {};
    for (const chain of liveChains.filter((c) => c.family === "evm"))
      report[chain.key] = await balancerVaultOn(getEvmClient(chain), chain);
    console.log(report);
    expect(report.ethereum).toBe(true);
    expect(report.arbitrum).toBe(true);
    expect(report.linea).toBe(false);
  }, 120_000);

  it("BAL's pools on Ethereum: a priced pool within 3% of BAL's other price", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { getOnchainPrices } = await import("@/server/chains/evm/prices");
    const { getEvmBalancerPools } = await import("@/server/chains/evm/balancer-pools");
    const chain = getChain("ethereum")!;
    const found = await getEvmBalancerPools(chain, BAL);
    console.log(JSON.stringify(found, null, 1).slice(0, 3000));
    expect(found!.recentSearched).toBe(true);
    const priced = found!.pools.filter((p) => p.status === "priced");
    expect(priced.length).toBeGreaterThan(0);
    const reference = await getOnchainPrices(getEvmClient(chain), chain, [{ address: BAL, decimals: 18 }]);
    const ref = reference.tokens.get(BAL.toLowerCase())?.usd;
    console.log({ ref, balancer: priced[0]!.priceUsd });
    if (ref) expect(Math.abs(priced[0]!.priceUsd! / ref - 1)).toBeLessThan(0.03);
  }, 180_000);

  it("rETH and wstETH on Ethereum: any priced pool agrees with the price elsewhere; mispriced thin pools are not priced", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { getOnchainPrices } = await import("@/server/chains/evm/prices");
    const { getEvmBalancerPools } = await import("@/server/chains/evm/balancer-pools");
    const chain = getChain("ethereum")!;
    const tokens = [
      "0xae78736Cd615f374D3085123A210448E74Fc6393", // rETH
      "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", // wstETH
    ];
    const reference = await getOnchainPrices(
      getEvmClient(chain),
      chain,
      tokens.map((address) => ({ address, decimals: 18 })),
    );
    for (const token of tokens) {
      const found = await getEvmBalancerPools(chain, token);
      const ref = reference.tokens.get(token.toLowerCase())?.usd;
      expect(found!.recentSearched).toBe(true);
      console.log(
        token.slice(0, 8),
        ref,
        found!.pools.map((p) => [p.name, p.paired.symbol, p.status, p.priceUsd, p.depthUsd]),
      );
      for (const p of found!.pools.filter((x) => x.status === "priced")) {
        expect(Math.abs(p.priceUsd! / ref! - 1)).toBeLessThan(0.03);
      }
    }
  }, 180_000);
});
