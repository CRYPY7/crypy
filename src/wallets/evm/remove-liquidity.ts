/**
 * Remove-liquidity transactions (TC-3 part 2; reviewed module, like add-liquidity.ts). Built and checked in the browser
 * before the wallet opens; every assert decodes the final calldata again and refuses anything else. Unit-tested
 * (tests/unit/remove-liquidity.test.ts) and run against the real routers on a local fork (tests/fork/).
 *
 *   approve        to: the pool's LP token (its address fixed by CREATE2 from the configured factory); approve(the
 *                  exchange's configured router, exactly the LP amount) — never unlimited.
 *   removeLiquidityETH / removeLiquidityETHSupportingFeeOnTransferTokens
 *                  to: the router from lib/token-creator/onchain.ts; value 0; to: the connected wallet itself;
 *                  both minimums above zero; deadline within 30 minutes. The second form is for tokens that take a
 *                  fee on transfers (the router forwards what it actually received).
 *   removeLiquidity  the same for a stablecoin pair (the pool pays the wallet directly, so taxed tokens work too).
 */
import {
  type Hex,
  decodeFunctionData,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  isAddress,
  parseAbi,
  zeroAddress,
} from "viem";
import type { RemovalOrder } from "../types";
import { type LiquidityTx, routeOf } from "./add-liquidity";

export const removeAbi = parseAbi([
  "function removeLiquidity(address tokenA, address tokenB, uint256 liquidity, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline) returns (uint256 amountA, uint256 amountB)",
  "function removeLiquidityETH(address token, uint256 liquidity, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) returns (uint256 amountToken, uint256 amountETH)",
  "function removeLiquidityETHSupportingFeeOnTransferTokens(address token, uint256 liquidity, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) returns (uint256 amountETH)",
]);

/** Longest deadline the module accepts (the page uses 20 minutes). */
const MAX_DEADLINE_AHEAD = 30 * 60;
const MAX_AMOUNT = 2n ** 128n;

function amount(text: string, what: string): bigint {
  if (!/^\d{1,40}$/.test(text)) throw new Error(`liquidity: bad ${what}`);
  const value = BigInt(text);
  if (value === 0n || value >= MAX_AMOUNT) throw new Error(`liquidity: bad ${what}`);
  return value;
}

function checkRemoval(order: RemovalOrder, now: number) {
  if (!isAddress(order.account, { strict: false }) || getAddress(order.account) === zeroAddress)
    throw new Error("liquidity: bad account");
  if (typeof order.feeOnTransfer !== "boolean") throw new Error("liquidity: bad order");
  // Zero minimums would let the pool pay anything: both sides must be protected.
  const liquidity = amount(order.liquidity, "amount");
  const tokenMin = amount(order.tokenMin, "minimum");
  const pairMin = amount(order.pairMin, "minimum");
  if (!Number.isSafeInteger(order.deadline) || order.deadline <= now || order.deadline > now + MAX_DEADLINE_AHEAD)
    throw new Error("liquidity: bad deadline");
  return { liquidity, tokenMin, pairMin };
}

/** The removal: removeLiquidityETH (or its fee-on-transfer form) for the network's coin, else removeLiquidity. */
export function buildRemoveLiquidity(order: RemovalOrder, now = Math.floor(Date.now() / 1000)): LiquidityTx {
  const route = routeOf(order);
  const a = checkRemoval(order, now);
  const to = getAddress(order.account);
  const deadline = BigInt(order.deadline);
  let data: Hex;
  if (route.native)
    data = encodeFunctionData({
      abi: removeAbi,
      functionName: order.feeOnTransfer ? "removeLiquidityETHSupportingFeeOnTransferTokens" : "removeLiquidityETH",
      args: [route.token, a.liquidity, a.tokenMin, a.pairMin, to, deadline],
    });
  else {
    if (order.feeOnTransfer) throw new Error("liquidity: fee form is for the coin pool only");
    data = encodeFunctionData({
      abi: removeAbi,
      functionName: "removeLiquidity",
      args: [route.token, route.pairCoin, a.liquidity, a.tokenMin, a.pairMin, to, deadline],
    });
  }
  const tx = { chainId: order.chainId, to: route.router, data, value: 0n };
  assertRemoveLiquidity(tx, order, now);
  return tx;
}

/** Decodes the removal again and refuses anything but the order: router, function, amounts, recipient, no value. */
export function assertRemoveLiquidity(tx: LiquidityTx, order: RemovalOrder, now = Math.floor(Date.now() / 1000)): void {
  const route = routeOf(order);
  const a = checkRemoval(order, now);
  if (tx.chainId !== order.chainId || getAddress(tx.to) !== route.router) throw new Error("liquidity: wrong router");
  if (tx.value !== 0n) throw new Error("liquidity: a removal sends no coin");
  const call = decodeFunctionData({ abi: removeAbi, data: tx.data });
  const me = getAddress(order.account);
  const deadline = BigInt(order.deadline);
  if (route.native) {
    const expected = order.feeOnTransfer ? "removeLiquidityETHSupportingFeeOnTransferTokens" : "removeLiquidityETH";
    if (call.functionName !== expected) throw new Error("liquidity: wrong function");
    const [token, liquidity, tokenMin, ethMin, to, when] = call.args as readonly [
      string,
      bigint,
      bigint,
      bigint,
      string,
      bigint,
    ];
    if (
      getAddress(token) !== route.token ||
      liquidity !== a.liquidity ||
      tokenMin !== a.tokenMin ||
      ethMin !== a.pairMin ||
      getAddress(to) !== me ||
      when !== deadline
    )
      throw new Error("liquidity: transaction differs from the order");
  } else {
    if (call.functionName !== "removeLiquidity") throw new Error("liquidity: wrong function");
    const [tokenA, tokenB, liquidity, minA, minB, to, when] = call.args;
    if (
      getAddress(tokenA) !== route.token ||
      getAddress(tokenB) !== route.pairCoin ||
      liquidity !== a.liquidity ||
      minA !== a.tokenMin ||
      minB !== a.pairMin ||
      getAddress(to) !== me ||
      when !== deadline
    )
      throw new Error("liquidity: transaction differs from the order");
  }
}

/** The exact LP approval for the router (v2 LP tokens change an allowance directly; no reset is needed). */
export function buildApproveLp(order: RemovalOrder): LiquidityTx {
  const route = routeOf(order);
  const value = amount(order.liquidity, "amount");
  const tx = {
    chainId: order.chainId,
    to: route.pool,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [route.router, value] }),
    value: 0n,
  };
  const call = decodeFunctionData({ abi: erc20Abi, data: tx.data });
  if (
    call.functionName !== "approve" ||
    getAddress(tx.to) !== getAddress(route.pool) ||
    getAddress(call.args[0]) !== route.router ||
    call.args[1] !== value
  )
    throw new Error("liquidity: approval differs from the order");
  return tx;
}
