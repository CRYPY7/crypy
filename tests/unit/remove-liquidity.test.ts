import { readFileSync } from "node:fs";
import { decodeFunctionData, erc20Abi, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { DEADLINE_SECONDS, withdrawal } from "@/lib/liquidity/v2";
import { STABLE_PAIR_COINS, V2_POOLS, liquidityDexes, v2PairAddress } from "@/lib/token-creator/onchain";
import { assertRemoveLiquidity, buildApproveLp, buildRemoveLiquidity, removeAbi } from "@/wallets/evm/remove-liquidity";
import { removalReason } from "@/wallets/evm/remove-liquidity-runner";
import type { RemovalOrder } from "@/wallets/types";

const E18 = 10n ** 18n;

describe("v2 removal math", () => {
  const pool = { tokenReserve: 1_000_000n * E18, pairReserve: 50n * E18, totalSupply: 7_000n * E18 };

  it("pays each side's reserve × LP ÷ supply, rounded down like the pool", () => {
    const w = withdrawal(pool, 700n * E18, 50)!;
    expect(w.token).toBe(100_000n * E18);
    expect(w.pair).toBe(5n * E18);
    expect(w.tokenMin).toBe((100_000n * E18 * 9_950n) / 10_000n);
    expect(w.pairMin).toBe((5n * E18 * 9_950n) / 10_000n);
    expect(w.sharePpm).toBe(100_000);
    // All the LP: the whole pool.
    const all = withdrawal(pool, pool.totalSupply, 0)!;
    expect(all.token).toBe(pool.tokenReserve);
    expect(all.sharePpm).toBe(1_000_000);
  });

  it("refuses what the pool would refuse", () => {
    expect(withdrawal(pool, 0n, 50)).toBeNull();
    expect(withdrawal(pool, pool.totalSupply + 1n, 50)).toBeNull();
    expect(withdrawal(null, E18, 50)).toBeNull();
    expect(withdrawal({ ...pool, totalSupply: 0n }, E18, 50)).toBeNull();
    // One side rounding down to zero (INSUFFICIENT_LIQUIDITY_BURNED).
    expect(withdrawal({ tokenReserve: E18, pairReserve: 10n, totalSupply: E18 }, 1000n, 50)).toBeNull();
    expect(() => withdrawal(pool, E18, 600)).toThrow("slippage");
  });
});

describe("remove-liquidity transactions", () => {
  const ME = "0x00000000000000000000000000000000000000A1";
  const TOKEN = "0x701a181dc607448D6a8c0c8aE45bdf9A9cA1b0bA";
  const NOW = 1_800_000_000;
  const order: RemovalOrder = {
    chainId: 56,
    dexId: "pancakeswap-v2",
    account: ME,
    token: TOKEN,
    pair: "native",
    liquidity: (10n * E18).toString(),
    tokenMin: (995n * E18).toString(),
    pairMin: ((E18 * 995n) / 1000n).toString(),
    deadline: NOW + DEADLINE_SECONDS,
    feeOnTransfer: false,
  };
  const ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
  const pancake = liquidityDexes("bsc").find((d) => d.id === "pancakeswap-v2")!;
  const POOL = v2PairAddress(
    { factory: pancake.factory!, initCodeHash: pancake.initCodeHash! },
    TOKEN,
    V2_POOLS.bsc!.wrapped,
  );

  it("calls only the configured router with removeLiquidityETH, no value, the wallet as recipient", () => {
    const tx = buildRemoveLiquidity(order, NOW);
    expect(tx.to).toBe(ROUTER);
    expect(tx.value).toBe(0n);
    const call = decodeFunctionData({ abi: removeAbi, data: tx.data });
    expect(call.functionName).toBe("removeLiquidityETH");
    expect(call.args).toEqual([TOKEN, 10n * E18, 995n * E18, (E18 * 995n) / 1000n, ME, BigInt(NOW + DEADLINE_SECONDS)]);
  });

  it("uses the fee-on-transfer form for taxed tokens, and only for the coin pool", () => {
    const tx = buildRemoveLiquidity({ ...order, feeOnTransfer: true }, NOW);
    const call = decodeFunctionData({ abi: removeAbi, data: tx.data });
    expect(call.functionName).toBe("removeLiquidityETHSupportingFeeOnTransferTokens");
    // The two forms can't be swapped after building.
    expect(() => assertRemoveLiquidity(tx, order, NOW)).toThrow("wrong function");
    const usdt = STABLE_PAIR_COINS.bsc!.find((c) => c.symbol === "USDT")!;
    expect(() => buildRemoveLiquidity({ ...order, pair: usdt.address, feeOnTransfer: true }, NOW)).toThrow();
  });

  it("uses removeLiquidity for a stablecoin pair (the pool pays the wallet directly)", () => {
    const usdc = STABLE_PAIR_COINS.ethereum!.find((c) => c.symbol === "USDC")!;
    const tx = buildRemoveLiquidity(
      { ...order, chainId: 1, dexId: "uniswap-v2", pair: usdc.address, pairMin: "995000" },
      NOW,
    );
    expect(tx.to).toBe("0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D");
    const call = decodeFunctionData({ abi: removeAbi, data: tx.data });
    expect(call.functionName).toBe("removeLiquidity");
    expect(call.args.slice(0, 3)).toEqual([TOKEN, getAddress(usdc.address), 10n * E18]);
    expect(call.args[5]).toBe(ME);
  });

  it("refuses anything outside the order", () => {
    const tx = buildRemoveLiquidity(order, NOW);
    expect(() =>
      assertRemoveLiquidity({ ...tx, to: "0x0000000000000000000000000000000000000Bad" }, order, NOW),
    ).toThrow("wrong router");
    expect(() => assertRemoveLiquidity({ ...tx, value: 1n }, order, NOW)).toThrow("no coin");
    expect(() => assertRemoveLiquidity(tx, { ...order, account: TOKEN }, NOW)).toThrow();
    expect(() => assertRemoveLiquidity(tx, { ...order, liquidity: (11n * E18).toString() }, NOW)).toThrow();
    // Zero minimums (no protection), zero LP, bad deadlines, unknown exchanges and networks.
    expect(() => buildRemoveLiquidity({ ...order, tokenMin: "0" }, NOW)).toThrow("minimum");
    expect(() => buildRemoveLiquidity({ ...order, pairMin: "0" }, NOW)).toThrow("minimum");
    expect(() => buildRemoveLiquidity({ ...order, liquidity: "0" }, NOW)).toThrow();
    expect(() => buildRemoveLiquidity({ ...order, deadline: NOW }, NOW)).toThrow("deadline");
    expect(() => buildRemoveLiquidity({ ...order, deadline: NOW + 31 * 60 }, NOW)).toThrow("deadline");
    expect(() => buildRemoveLiquidity({ ...order, dexId: "pancakeswap-v3" }, NOW)).toThrow();
    expect(() => buildRemoveLiquidity({ ...order, chainId: 10 }, NOW)).toThrow();
    expect(() => buildRemoveLiquidity({ ...order, pair: TOKEN }, NOW)).toThrow();
    expect(() => buildRemoveLiquidity({ ...order, feeOnTransfer: "yes" as unknown as boolean }, NOW)).toThrow();
  });

  it("approves exactly the LP amount on the pool the router burns from, for that router", () => {
    const tx = buildApproveLp(order);
    expect(tx.to).toBe(POOL);
    expect(tx.value).toBe(0n);
    const call = decodeFunctionData({ abi: erc20Abi, data: tx.data });
    expect(call.functionName).toBe("approve");
    expect(call.args).toEqual([ROUTER, 10n * E18]);
  });

  it("explains the pool's and router's refusals", () => {
    expect(removalReason(new Error("execution reverted: UniswapV2: INSUFFICIENT_LIQUIDITY_BURNED"))).toBe("too-small");
    expect(removalReason(new Error("execution reverted: ds-math-sub-underflow"))).toBe("lp-balance");
    expect(removalReason(new Error("execution reverted: TransferHelper: TRANSFER_FAILED"))).toBe("transfer-failed");
    expect(removalReason(new Error("execution reverted: PancakeRouter: INSUFFICIENT_A_AMOUNT"))).toBe("price-moved");
    expect(removalReason(new Error("execution reverted: PancakeRouter: EXPIRED"))).toBe("expired");
    expect(removalReason(new Error("something else"))).toBeNull();
  });
});

describe("My pools", () => {
  it("reads positions without an index: created tokens plus one lookup, multicalls only", () => {
    const source = readFileSync("src/server/liquidity/positions.ts", "utf8");
    expect(source).toMatch(/^import "server-only";/);
    expect(source).toMatch(/MAX_CREATED = 10/);
    expect(source).not.toMatch(/getLogs|fetch\(/);
    const route = readFileSync("src/app/api/v1/liquidity/positions/route.ts", "utf8");
    expect(route).toMatch(/tokenCreatorLimiter/);
  });
});
