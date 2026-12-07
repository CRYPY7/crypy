/**
 * Curve live (LIVE=1): the AddressProvider names a MetaRegistry on the networks Curve runs on, and well-known tokens
 * priced from Curve alone agree with their price from the other pools.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe.skipIf(process.env.LIVE !== "1")("Curve (live)", () => {
  it("each network's MetaRegistry, from Curve's AddressProvider", async () => {
    const { liveChains } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { curveMetaRegistry, metaRegistryAbi } = await import("@/server/chains/evm/curve");
    const report: Record<string, string> = {};
    for (const chain of liveChains.filter((c) => c.family === "evm")) {
      const client = getEvmClient(chain);
      const registry = await curveMetaRegistry(client, chain);
      const count = registry
        ? await client.readContract({
            address: registry as `0x${string}`,
            abi: metaRegistryAbi,
            functionName: "pool_count",
          })
        : null;
      report[chain.key] = registry ? `${registry} (${count} pools)` : "none";
    }
    console.log(report);
    expect(report.ethereum).toMatch(/0xF98B45FA17DE75FB1aD0e7aFD971b0ca00e379fC/);
    expect(report.bsc).not.toBe("none");
  }, 120_000);

  it("tokens priced from Curve alone agree with the other pools within 3%", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { getOnchainPrices } = await import("@/server/chains/evm/prices");
    const { curvePrices } = await import("@/server/chains/evm/curve-prices");
    const chain = getChain("ethereum")!;
    const client = getEvmClient(chain);
    const tokens = [
      { address: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", decimals: 18 }, // stETH (Curve's ETH pool)
      { address: "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E", decimals: 18 }, // crvUSD
      { address: "0xD533a949740bb3306d119CC777fa900bA034cd52", decimals: 18 }, // CRV
      { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 }, // WBTC
    ];
    const reference = await getOnchainPrices(client, chain, tokens);
    const quoteUsd = new Map<string, number>([
      ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 1],
      ["0xdac17f958d2ee523a2206206994597c13d831ec7", 1],
      ["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", reference.native!.usd],
    ]);
    const curve = await curvePrices(client, chain, tokens, quoteUsd);
    const rows = tokens.map((t) => {
      const k = t.address.toLowerCase();
      return {
        token: k.slice(0, 8),
        ref: reference.tokens.get(k)?.usd,
        refDex: reference.tokens.get(k)?.dex,
        curve: curve.get(k)?.usd,
        depth: curve.get(k)?.depthUsd,
      };
    });
    console.log(rows);
    const both = rows.filter((r) => r.ref && r.curve);
    expect(curve.size).toBeGreaterThan(0);
    for (const r of both) expect(Math.abs(r.curve! / r.ref! - 1)).toBeLessThan(0.03);
  }, 120_000);

  it("a token's Curve pools: stETH's ETH pool is priced; names and paired coins are read", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmCurvePools } = await import("@/server/chains/evm/curve-pools");
    const found = await getEvmCurvePools(getChain("ethereum")!, "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84");
    console.log(JSON.stringify(found, null, 1).slice(0, 2500));
    expect(found!.pools.some((p) => p.status === "priced" && p.paired.symbol === "ETH")).toBe(true);
    const crvusd = await getEvmCurvePools(getChain("ethereum")!, "0xf939E0A03FB07F59A73314E73794Be0E57ac1b4E");
    console.log(crvusd!.pools.map((p) => `${p.name} ${p.paired.symbol} ${p.status} ${p.depthUsd}`));
    expect(crvusd!.pools.length).toBeGreaterThan(0);
    // Linea: Curve's registry there has no pools; BNB Chain's has some.
    expect(
      (await getEvmCurvePools(getChain("linea")!, "0x176211869cA2b568f2A7D4EE941E073a821EE1ff"))?.pools ?? [],
    ).toEqual([]);
  }, 180_000);
});
