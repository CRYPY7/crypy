/**
 * Uniswap v4 live (LIVE=1): every configured chain's StateView, PositionManager and V4Quoter report the configured
 * PoolManager, and Ethereum's best-known hook-free pool (ETH–USDC, 0.05%) answers with a price and a quote.
 */
import { describe, expect, it, vi } from "vitest";
import { getAddress, zeroAddress } from "viem";

vi.mock("server-only", () => ({}));

describe.skipIf(process.env.LIVE !== "1")("Uniswap v4 deployments (live)", () => {
  it("each chain's lens, position manager and quoter point at its PoolManager", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const v4 = await import("@/server/chains/evm/uniswap-v4");
    const report: Record<string, string> = {};
    for (const [key, d] of Object.entries(v4.v4Deployments)) {
      const client = getEvmClient(getChain(key)!);
      const answers = await client.multicall({
        allowFailure: true,
        contracts: [
          { address: getAddress(d!.stateView) as `0x${string}`, abi: v4.stateViewAbi, functionName: "poolManager" },
          {
            address: getAddress(d!.positionManager) as `0x${string}`,
            abi: v4.positionManagerAbi,
            functionName: "poolManager",
          },
          { address: getAddress(d!.quoter) as `0x${string}`, abi: v4.quoterAbi, functionName: "poolManager" },
        ],
      });
      const ok = answers.every(
        (a) => a.status === "success" && String(a.result).toLowerCase() === d!.poolManager.toLowerCase(),
      );
      report[key] = ok ? "ok" : JSON.stringify(answers.map((a) => (a.status === "success" ? a.result : a.status)));
    }
    console.log(report);
    expect(Object.values(report).every((v) => v === "ok")).toBe(true);
  }, 120_000);

  it("Ethereum ETH–USDC 0.05% (no hooks): price, liquidity, a quote, and its key from the position manager", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const v4 = await import("@/server/chains/evm/uniswap-v4");
    const d = v4.v4Deployments.ethereum!;
    const key = v4.sortedKey(zeroAddress, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 500, 10);
    const id = v4.poolId(key);
    const client = getEvmClient(getChain("ethereum")!);
    const [slot0, liquidity, stored, quote] = await client.multicall({
      allowFailure: true,
      contracts: [
        {
          address: getAddress(d.stateView) as `0x${string}`,
          abi: v4.stateViewAbi,
          functionName: "getSlot0",
          args: [id],
        },
        {
          address: getAddress(d.stateView) as `0x${string}`,
          abi: v4.stateViewAbi,
          functionName: "getLiquidity",
          args: [id],
        },
        {
          address: getAddress(d.positionManager) as `0x${string}`,
          abi: v4.positionManagerAbi,
          functionName: "poolKeys",
          args: [id.slice(0, 52) as `0x${string}`],
        },
        v4.quoteCall(d, key, zeroAddress, 10n ** 18n),
      ],
    });
    console.log({ id, slot0, liquidity, stored, quote });
    expect(slot0.status).toBe("success");
    const sqrt = slot0.result![0];
    expect(sqrt > 0n).toBe(true);
    // 1 ETH in USDC (6 decimals), between $500 and $20,000.
    const usdc = Number(quote.result![0]) / 1e6;
    expect(usdc).toBeGreaterThan(500);
    expect(usdc).toBeLessThan(20_000);
    expect(String((stored.result as readonly unknown[])[1]).toLowerCase()).toBe(key.currency1.toLowerCase());
  }, 60_000);

  it("recent hook-free pools on Base and Ethereum: tokens v2/v3 can't price get a v4 price (or none, if too thin)", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient, logsClient } = await import("@/server/chains/evm/providers");
    const { getOnchainPrices } = await import("@/server/chains/evm/prices");
    const v4 = await import("@/server/chains/evm/uniswap-v4");
    for (const chainKey of ["base", "ethereum"] as const) {
      const chain = getChain(chainKey)!;
      const client = getEvmClient(chain);
      const head = await client.getBlockNumber();
      const logs = (await logsClient(chain).request({
        method: "eth_getLogs",
        params: [
          {
            address: v4.v4Deployments[chainKey]!.poolManager as `0x${string}`,
            fromBlock: `0x${(head - (chainKey === "base" ? 3_000n : 1_000n)).toString(16)}`,
            toBlock: `0x${head.toString(16)}`,
            topics: [v4.V4_EVENTS.initialize],
          },
        ],
      })) as { topics: string[]; data: string }[];
      // currency0 = address 0 (the coin) and no hooks (the 3rd data word).
      const tokens = [
        ...new Set(
          logs
            .filter((l) => BigInt(l.topics[2]!) === 0n && BigInt("0x" + l.data.slice(2 + 64 * 2, 2 + 64 * 3)) === 0n)
            .map((l) => "0x" + l.topics[3]!.slice(26)),
        ),
      ].slice(0, 15);
      const prices = await getOnchainPrices(
        client,
        chain,
        tokens.map((address) => ({ address, decimals: null })),
      );
      const fromV4 = [...prices.tokens].filter(([, q]) => q.dex === "Uniswap v4");
      console.log(chainKey, { initialized: logs.length, hookFreeCoinPools: tokens.length, fromV4 });
      expect(logs.length).toBeGreaterThan(0);
    }
  }, 180_000);

  it("well-known tokens priced from v4 alone agree with the v2/v3 price within 3%", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient } = await import("@/server/chains/evm/providers");
    const { getOnchainPrices } = await import("@/server/chains/evm/prices");
    const { v4Prices } = await import("@/server/chains/evm/v4-prices");
    const chain = getChain("ethereum")!;
    const client = getEvmClient(chain);
    const tokens = [
      { address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 }, // WBTC
      { address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", decimals: 18 }, // UNI
      { address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", decimals: 18 }, // LINK
      { address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", decimals: 18 }, // PEPE
    ];
    const reference = await getOnchainPrices(client, chain, tokens);
    const quoteUsd = new Map<string, number>([
      ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", 1],
      ["0xdac17f958d2ee523a2206206994597c13d831ec7", 1],
      ["0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", reference.native!.usd],
    ]);
    const v4 = await v4Prices(client, chain, tokens, quoteUsd);
    const rows = tokens.map((t) => {
      const k = t.address.toLowerCase();
      return {
        token: k.slice(0, 8),
        ref: reference.tokens.get(k)?.usd,
        v4: v4.get(k)?.usd,
        depth: v4.get(k)?.depthUsd,
      };
    });
    console.log(rows);
    const both = rows.filter((r) => r.ref && r.v4);
    expect(both.length).toBeGreaterThan(0);
    for (const r of both) expect(Math.abs(r.v4! / r.ref! - 1)).toBeLessThan(0.03);
  }, 120_000);

  it("a token's pool list: UNI's hook-free pools are priced; a recent pool with hooks is found and labelled", async () => {
    const { getChain } = await import("@/config/chains");
    const { getEvmClient, logsClient } = await import("@/server/chains/evm/providers");
    const { getEvmV4Pools } = await import("@/server/chains/evm/v4-pools");
    const v4 = await import("@/server/chains/evm/uniswap-v4");
    const uni = await getEvmV4Pools(getChain("ethereum")!, "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984");
    console.log("UNI", JSON.stringify(uni, null, 1).slice(0, 1500));
    expect(uni!.pools.some((p) => p.status === "priced")).toBe(true);

    const base = getChain("base")!;
    const head = await getEvmClient(base).getBlockNumber();
    const logs = (await logsClient(base).request({
      method: "eth_getLogs",
      params: [
        {
          address: v4.v4Deployments.base!.poolManager as `0x${string}`,
          fromBlock: `0x${(head - 3_000n).toString(16)}`,
          toBlock: `0x${head.toString(16)}`,
          topics: [v4.V4_EVENTS.initialize],
        },
      ],
    })) as { topics: string[]; data: string }[];
    const hooked = logs.find(
      (l) => BigInt("0x" + l.data.slice(2 + 64 * 2, 2 + 64 * 3)) !== 0n && BigInt(l.topics[2]!) === 0n,
    );
    if (!hooked) return console.log("no recent hooked coin pool on Base");
    const token = "0x" + hooked.topics[3]!.slice(26);
    const found = await getEvmV4Pools(base, token);
    console.log("hooked", token, JSON.stringify(found, null, 1).slice(0, 1500));
    expect(found!.recentSearched).toBe(true);
    expect(found!.pools.some((p) => p.status === "hooks" && p.hooks !== null && p.priceUsd === null)).toBe(true);
  }, 180_000);
});
