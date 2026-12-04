/**
 * Token Market (M5.5 Stage 1) against real chain data, without Alchemy: a real pool's Transfer logs over recent
 * blocks, read from free nodes, turned into trades by the same code the Market tab uses, then compared with the
 * pool's own Swap events. Run with:  LIVE=1 pnpm test tests/unit/market-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { getAddress, parseAbiItem } from "viem";
import { getChain } from "@/config/chains";
import { type PoolFlow, readFlows } from "@/lib/market/trades";
import { getEvmClient } from "@/server/chains/evm/providers";
import { findPools } from "@/server/chains/evm/security/pools";

vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";
const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
const v2Swap = parseAbiItem(
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
);
const pancakeV3Swap = parseAbiItem(
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint128 protocolFeesToken0, uint128 protocolFeesToken1)",
);
const v3Swap = parseAbiItem(
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
);

const CASES = [
  // Uniswap v2 WETH/USDC on Ethereum (base = WETH, paired with USDC).
  {
    chain: "ethereum",
    base: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    quote: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    dex: "Uniswap v2",
    design: "v2",
    fee: null,
    blocks: 40n,
  },
  // PancakeSwap v3 CAKE/USDT on BNB Chain (USDT has 18 decimals there).
  {
    chain: "bsc",
    base: "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82",
    quote: "0x55d398326f99059fF775485246999027B3197955",
    dex: "PancakeSwap v3",
    design: "v3",
    fee: 2500,
    blocks: 3000n,
  },
] as const;

describe.skipIf(!live)("market trades from real pool transfers", () => {
  for (const c of CASES) {
    it(`${c.dex} on ${c.chain}: every swap transaction becomes one trade, in the right direction`, async () => {
      const chain = getChain(c.chain)!;
      const client = getEvmClient(chain);
      const pools = await findPools(client, chain.key, c.base);
      const pool = pools
        .filter((p) => p.dex.name.startsWith(c.dex) && p.quote.address.toLowerCase() === c.quote.toLowerCase())
        .find((p) => p.fee === c.fee);
      expect(pool, "pool found").toBeTruthy();
      const address = getAddress(pool!.address);
      const head = await client.getBlockNumber();
      // Free nodes search a limited range; a few dozen recent blocks of a busy pool are enough.
      const fromBlock = head - c.blocks;
      const range = { fromBlock, toBlock: head };
      const [into, out, swaps] = await Promise.all([
        client.getLogs({ address: [c.base, c.quote], event: transfer, args: { to: address }, ...range }),
        client.getLogs({ address: [c.base, c.quote], event: transfer, args: { from: address }, ...range }),
        client.getLogs({
          address,
          event: c.design === "v2" ? v2Swap : c.dex.startsWith("PancakeSwap") ? pancakeV3Swap : v3Swap,
          ...range,
        }),
      ]);
      const flows: PoolFlow[] = [...into, ...out].map((log) => ({
        id: `${log.transactionHash}:${log.logIndex}`,
        hash: log.transactionHash!,
        block: Number(log.blockNumber),
        time: Number(log.blockNumber),
        asset: log.address.toLowerCase() === c.base.toLowerCase() ? "base" : "quote",
        incoming: log.args.to!.toLowerCase() === address.toLowerCase(),
        party: (log.args.to!.toLowerCase() === address.toLowerCase() ? log.args.from! : log.args.to!).toLowerCase(),
        value: log.args.value!,
      }));
      const { trades } = readFlows(flows, { base: 18, quote: c.chain === "ethereum" ? 6 : 18 });
      // The pool's own view of each swap transaction: did the base token leave (buy) or arrive (sell)?
      const baseIs0 = c.base.toLowerCase() < c.quote.toLowerCase();
      const expected = new Map<string, bigint>();
      for (const s of swaps) {
        const a = s.args as Record<string, bigint>;
        const baseIntoPool =
          c.design === "v2"
            ? baseIs0
              ? a.amount0In! - a.amount0Out!
              : a.amount1In! - a.amount1Out!
            : baseIs0
              ? a.amount0!
              : a.amount1!;
        expected.set(s.transactionHash!, (expected.get(s.transactionHash!) ?? 0n) + baseIntoPool);
      }
      const swapSides = new Map(
        [...expected].filter(([, net]) => net !== 0n).map(([h, net]) => [h, net < 0n ? "buy" : "sell"]),
      );
      const tradeSides = new Map(trades.map((t) => [t.hash, t.side]));
      expect(swapSides.size, "the pool traded in this window").toBeGreaterThan(0);
      for (const [h, side] of swapSides) expect(tradeSides.get(h), h).toBe(side);
      // A trade with no swap event would be a misread transfer.
      for (const h of tradeSides.keys()) expect(swapSides.has(h), h).toBe(true);
    }, 60_000);
  }
});
