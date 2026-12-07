/**
 * Add-liquidity transactions (TC-3; reviewed module, like token-lock.ts). Built and checked in the browser before the
 * wallet opens; every assert decodes the final calldata again and refuses anything else. Unit-tested
 * (tests/unit/add-liquidity.test.ts) and run against the real routers on a local fork (tests/fork/).
 *
 *   approve        to: the token (or the stablecoin paired with it); approve(the exchange's configured router, exactly
 *                  the amount) — never unlimited. Only to reset a lower allowance first (tokens like USDT require it),
 *                  approve(router, 0).
 *   addLiquidityETH  to: the router from lib/token-creator/onchain.ts (checked on-chain; never an address from a server
 *                  answer); value: exactly the coin amount; to: the connected wallet itself; deadline within 30 minutes.
 *   addLiquidity   the same for a stablecoin pair; value 0.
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
import { tcKeyByEvmId } from "@/config/token-creator";
import { STABLE_PAIR_COINS, V2_POOLS, liquidityDexes, v2PairAddress } from "@/lib/token-creator/onchain";
import type { LiquidityOrder, LiquidityRequest } from "../types";

export const routerAbi = parseAbi([
  "function addLiquidityETH(address token, uint256 amountTokenDesired, uint256 amountTokenMin, uint256 amountETHMin, address to, uint256 deadline) payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity)",
  "function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline) returns (uint256 amountA, uint256 amountB, uint256 liquidity)",
]);

export interface LiquidityTx {
  chainId: number;
  to: `0x${string}`;
  data: Hex;
  value: bigint;
}

/** Longest deadline the module accepts (the page uses 20 minutes). */
const MAX_DEADLINE_AHEAD = 30 * 60;
const MAX_AMOUNT = 2n ** 112n;

/** The exchange, router, pool and pair coin of a request, from the configuration only; throws for anything else. */
export function routeOf(request: Pick<LiquidityRequest, "chainId" | "dexId" | "token" | "pair">) {
  const chain = tcKeyByEvmId(request.chainId);
  if (!chain) throw new Error("liquidity: unknown network");
  const dex = liquidityDexes(chain).find((d) => d.id === request.dexId);
  const wrapped = V2_POOLS[chain]?.wrapped;
  if (!dex || !dex.router || !dex.factory || !dex.initCodeHash || !wrapped) throw new Error("liquidity: no router");
  if (!isAddress(request.token, { strict: false })) throw new Error("liquidity: bad token");
  const token = getAddress(request.token);
  let pairCoin: `0x${string}`;
  let native = false;
  if (request.pair === "native") {
    pairCoin = getAddress(wrapped);
    native = true;
  } else {
    const stable = (STABLE_PAIR_COINS[chain] ?? []).find((c) => c.address.toLowerCase() === request.pair.toLowerCase());
    if (!stable) throw new Error("liquidity: bad pair coin");
    pairCoin = getAddress(stable.address);
  }
  if (token === zeroAddress || token === pairCoin || token === getAddress(dex.router))
    throw new Error("liquidity: bad token");
  const pool = v2PairAddress(
    { factory: dex.factory, initCodeHash: dex.initCodeHash, solidly: dex.solidly },
    token,
    pairCoin,
  );
  return {
    chain,
    dex,
    router: getAddress(dex.router),
    factory: getAddress(dex.factory),
    token,
    pairCoin,
    native,
    pool,
  };
}

function amount(text: string, what: string): bigint {
  if (!/^\d{1,40}$/.test(text)) throw new Error(`liquidity: bad ${what}`);
  const value = BigInt(text);
  if (value >= MAX_AMOUNT) throw new Error(`liquidity: bad ${what}`);
  return value;
}

function checkOrder(order: LiquidityOrder, now: number) {
  if (!isAddress(order.account, { strict: false }) || getAddress(order.account) === zeroAddress)
    throw new Error("liquidity: bad account");
  const tokenAmount = amount(order.tokenAmount, "amount");
  const pairAmount = amount(order.pairAmount, "amount");
  const tokenMin = amount(order.tokenMin, "minimum");
  const pairMin = amount(order.pairMin, "minimum");
  if (tokenAmount === 0n || pairAmount === 0n) throw new Error("liquidity: bad amount");
  if (tokenMin > tokenAmount || pairMin > pairAmount) throw new Error("liquidity: minimum above amount");
  // The minimums protect the person: more than 5% below the amounts is refused (the page offers up to 5%).
  if (tokenMin * 10_000n < tokenAmount * 9_500n || pairMin * 10_000n < pairAmount * 9_500n)
    throw new Error("liquidity: minimum too low");
  if (!Number.isSafeInteger(order.deadline) || order.deadline <= now || order.deadline > now + MAX_DEADLINE_AHEAD)
    throw new Error("liquidity: bad deadline");
  return { tokenAmount, pairAmount, tokenMin, pairMin };
}

/** The deposit transaction: addLiquidityETH for the network's coin, else addLiquidity with the stablecoin. */
export function buildAddLiquidity(order: LiquidityOrder, now = Math.floor(Date.now() / 1000)): LiquidityTx {
  const route = routeOf(order);
  const a = checkOrder(order, now);
  const to = getAddress(order.account);
  const data = route.native
    ? encodeFunctionData({
        abi: routerAbi,
        functionName: "addLiquidityETH",
        args: [route.token, a.tokenAmount, a.tokenMin, a.pairMin, to, BigInt(order.deadline)],
      })
    : encodeFunctionData({
        abi: routerAbi,
        functionName: "addLiquidity",
        args: [
          route.token,
          route.pairCoin,
          a.tokenAmount,
          a.pairAmount,
          a.tokenMin,
          a.pairMin,
          to,
          BigInt(order.deadline),
        ],
      });
  const tx = { chainId: order.chainId, to: route.router, data, value: route.native ? a.pairAmount : 0n };
  assertAddLiquidity(tx, order, now);
  return tx;
}

/** Decodes the deposit again and refuses anything but the order: router, function, amounts, recipient, value. */
export function assertAddLiquidity(tx: LiquidityTx, order: LiquidityOrder, now = Math.floor(Date.now() / 1000)): void {
  const route = routeOf(order);
  const a = checkOrder(order, now);
  if (tx.chainId !== order.chainId || getAddress(tx.to) !== route.router) throw new Error("liquidity: wrong router");
  const call = decodeFunctionData({ abi: routerAbi, data: tx.data });
  const me = getAddress(order.account);
  if (route.native) {
    if (call.functionName !== "addLiquidityETH") throw new Error("liquidity: wrong function");
    const [token, desired, tokenMin, ethMin, to, deadline] = call.args;
    if (
      getAddress(token) !== route.token ||
      desired !== a.tokenAmount ||
      tokenMin !== a.tokenMin ||
      ethMin !== a.pairMin ||
      getAddress(to) !== me ||
      deadline !== BigInt(order.deadline) ||
      tx.value !== a.pairAmount
    )
      throw new Error("liquidity: transaction differs from the order");
  } else {
    if (call.functionName !== "addLiquidity") throw new Error("liquidity: wrong function");
    const [tokenA, tokenB, desiredA, desiredB, minA, minB, to, deadline] = call.args;
    if (
      getAddress(tokenA) !== route.token ||
      getAddress(tokenB) !== route.pairCoin ||
      desiredA !== a.tokenAmount ||
      desiredB !== a.pairAmount ||
      minA !== a.tokenMin ||
      minB !== a.pairMin ||
      getAddress(to) !== me ||
      deadline !== BigInt(order.deadline) ||
      tx.value !== 0n
    )
      throw new Error("liquidity: transaction differs from the order");
  }
}

/**
 * The exact approval of one side for the router: the token, or the stablecoin. `reset`: approve 0 first (a lower,
 * non-zero allowance; tokens like USDT refuse to change it otherwise).
 */
export function buildApproveForRouter(order: LiquidityOrder, side: "token" | "pair", reset: boolean): LiquidityTx {
  const route = routeOf(order);
  if (side === "pair" && route.native) throw new Error("liquidity: the coin needs no approval");
  const value = amount(side === "token" ? order.tokenAmount : order.pairAmount, "amount");
  const tx = {
    chainId: order.chainId,
    to: side === "token" ? route.token : route.pairCoin,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [route.router, reset ? 0n : value] }),
    value: 0n,
  };
  const call = decodeFunctionData({ abi: erc20Abi, data: tx.data });
  if (
    call.functionName !== "approve" ||
    getAddress(call.args[0]) !== route.router ||
    call.args[1] !== (reset ? 0n : value) ||
    tx.value !== 0n
  )
    throw new Error("liquidity: approval differs from the order");
  return tx;
}
