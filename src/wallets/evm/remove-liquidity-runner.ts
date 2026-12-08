/**
 * Removes liquidity in the user's wallet (TC-3 part 2). Reviewed module (eslint.config.mjs): it may only send the
 * transactions remove-liquidity.ts built and checked. A removal takes up to two wallet steps:
 *   1. approve the exchange's router for exactly the LP amount (skipped when the allowance already covers it) — never
 *      an unlimited approval;
 *   2. removeLiquidity / removeLiquidityETH (or its fee-on-transfer form) on the router, tested first with eth_call; if
 *      it would fail, the wallet isn't opened.
 * What the pool paid is read from its own Burn event in the receipt.
 */
import type { Config } from "wagmi";
import {
  call,
  estimateGas,
  getConnection,
  getGasPrice,
  readContract,
  readContracts,
  sendTransaction,
} from "wagmi/actions";
import { decodeEventLog, erc20Abi, getAddress, parseAbi } from "viem";
import { lockFor, tcKeyByEvmId } from "@/config/token-creator";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import type {
  CreateFailure,
  LiquidityRequest,
  RemovalOrder,
  RemovalOutcome,
  RemovalPreview,
  RemovalState,
  RemovalStep,
} from "../types";
import { routeOf } from "./add-liquidity";
import { liquidityState, routerReason } from "./add-liquidity-runner";
import { failure, onRightNetwork, receiptOf, receiptOk } from "./create-token-runner";
import { waitFailure, waitForWallet } from "./wallet-wait";
import { buildApproveLp, buildRemoveLiquidity } from "./remove-liquidity";

type ChainId = Config["chains"][number]["id"];

const burnAbi = parseAbi(["event Burn(address indexed sender, uint256 amount0, uint256 amount1, address indexed to)"]);
/** Locks read for one wallet (a page of the lock contract's list; more is very unusual for one wallet). */
const MAX_LOCKS = 50;

/** Router error texts of a removal (UniswapV2Router02 and forks) → short codes the page explains. */
export function removalReason(error: unknown): string | null {
  let e = error as { message?: unknown; details?: unknown; shortMessage?: unknown; cause?: unknown } | undefined;
  for (let i = 0; e && i < 8; i++) {
    const text = `${String(e.shortMessage ?? "")} ${String(e.message ?? "")} ${String(e.details ?? "")}`;
    if (/INSUFFICIENT_LIQUIDITY_BURNED/.test(text)) return "too-small";
    // The pool's own LP transfer underflows: not enough LP tokens, or not enough allowance yet.
    if (/ds-math-sub-underflow/.test(text)) return "lp-balance";
    // The router forwarding the token failed (it received less: a fee on transfers) or the token refused it.
    if (/TRANSFER_FAILED|exceeds balance|ERC20InsufficientBalance/i.test(text)) return "transfer-failed";
    e = e.cause as typeof e;
  }
  return routerReason(error);
}

function removalFailure(error: unknown): { status: CreateFailure; reason?: string } {
  const f = failure(error);
  if (f.status !== "test-failed") return f;
  const reason = removalReason(error) ?? f.reason;
  return reason ? { status: "test-failed", reason } : { status: "test-failed" };
}

/** LP tokens of `pool` held for `owner` in CRYPY's lock on this network: still locked, and withdrawable now. */
async function lockedLp(config: Config, chainId: ChainId, owner: `0x${string}`, pool: string) {
  const chain = tcKeyByEvmId(chainId);
  const lock = chain ? lockFor(chain) : null;
  if (!lock) return { locked: 0n, withdrawable: 0n };
  const ids = await readContract(config, {
    chainId,
    address: lock,
    abi: lockAbi,
    functionName: "locksByOwner",
    args: [owner, 0n, BigInt(MAX_LOCKS)],
  });
  if (ids.length === 0) return { locked: 0n, withdrawable: 0n };
  const r = await readContracts(config, {
    allowFailure: false,
    contracts: ids.flatMap((id) => [
      { chainId, address: lock, abi: lockAbi, functionName: "getLock", args: [id] } as const,
      { chainId, address: lock, abi: lockAbi, functionName: "withdrawable", args: [id] } as const,
    ]),
  });
  let locked = 0n;
  let withdrawable = 0n;
  for (let i = 0; i < ids.length; i++) {
    const info = r[2 * i] as { token: string; amount: bigint; withdrawn: bigint };
    if (info.token.toLowerCase() !== pool.toLowerCase()) continue;
    locked += info.amount - info.withdrawn;
    withdrawable += r[2 * i + 1] as bigint;
  }
  return { locked, withdrawable };
}

export async function removalState(config: Config, request: LiquidityRequest): Promise<RemovalState> {
  const base = await liquidityState(config, request);
  if (base.status !== "ok" || !request.account || !base.pool) return { ...base, lp: null };
  const chainId = request.chainId as ChainId;
  const account = getAddress(request.account);
  const route = routeOf(request);
  try {
    const [r, locks] = await Promise.all([
      readContracts(config, {
        allowFailure: false,
        contracts: [
          { chainId, address: route.pool, abi: erc20Abi, functionName: "balanceOf", args: [account] },
          { chainId, address: route.pool, abi: erc20Abi, functionName: "allowance", args: [account, route.router] },
        ],
      }),
      // The lock is extra information: without it the removal still works.
      lockedLp(config, chainId, account, route.pool).catch(() => ({ locked: 0n, withdrawable: 0n })),
    ]);
    return {
      ...base,
      lp: {
        balance: String(base.exists ? r[0] : 0n),
        allowance: String(r[1]),
        locked: String(locks.locked),
        withdrawable: String(locks.withdrawable),
      },
    };
  } catch {
    return { ...base, status: "unreachable", lp: null };
  }
}

async function lpAllowance(config: Config, order: RemovalOrder): Promise<bigint> {
  const route = routeOf(order);
  return readContract(config, {
    chainId: order.chainId as ChainId,
    address: route.pool,
    abi: erc20Abi,
    functionName: "allowance",
    args: [getAddress(order.account), route.router],
  });
}

async function lpBalance(config: Config, order: RemovalOrder): Promise<bigint> {
  return readContract(config, {
    chainId: order.chainId as ChainId,
    address: routeOf(order).pool,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [getAddress(order.account)],
  });
}

export async function previewRemoveLiquidity(config: Config, order: RemovalOrder): Promise<RemovalPreview> {
  const empty: RemovalPreview = { tested: false, approve: false, gasCost: null, reason: null };
  let tx;
  try {
    tx = buildRemoveLiquidity(order);
  } catch {
    return { ...empty, reason: "invalid-order" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);
  let allowance: bigint;
  try {
    allowance = await lpAllowance(config, order);
  } catch {
    return { ...empty, reason: "unreachable" };
  }
  if (allowance < BigInt(order.liquidity)) {
    // The removal can't be tested before the approval; test the approval instead.
    try {
      const approve = buildApproveLp(order);
      await call(config, { chainId, account, to: approve.to, data: approve.data, value: 0n });
    } catch (error) {
      return { ...empty, approve: true, reason: removalFailure(error).reason ?? "approve-failed" };
    }
    return { ...empty, approve: true };
  }
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    const f = removalFailure(error);
    return { ...empty, reason: f.status === "insufficient-funds" ? "insufficient-funds" : (f.reason ?? "test-failed") };
  }
  let gasCost: string | null = null;
  try {
    const [gas, price] = await Promise.all([
      estimateGas(config, { chainId, account, to: tx.to, data: tx.data, value: 0n }),
      getGasPrice(config, { chainId }),
    ]);
    gasCost = String(gas * price);
  } catch {
    // Tested, but no estimate.
  }
  return { tested: true, approve: false, gasCost, reason: null };
}

export async function runRemoveLiquidity(
  config: Config,
  order: RemovalOrder,
  onStep: (step: RemovalStep) => void,
): Promise<RemovalOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildRemoveLiquidity(order);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== order.account.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== order.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, order.chainId))) return { status: "wrong-network" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.account);
  const route = routeOf(order);

  // Step 1: the exact LP approval, only when the allowance doesn't cover the amount yet.
  let allowance: bigint;
  try {
    allowance = await lpAllowance(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  const approved = allowance < BigInt(order.liquidity);
  if (approved) {
    onStep("approve");
    const approve = buildApproveLp(order);
    try {
      await call(config, { chainId, account, to: approve.to, data: approve.data, value: 0n });
    } catch (error) {
      return removalFailure(error);
    }
    // The wallet's answer may never arrive (phone wallets): the allowance read from the chain also ends the wait.
    const need = BigInt(order.liquidity);
    const waited = await waitForWallet({
      sent: sendTransaction(config, { chainId, account, to: approve.to, data: approve.data, value: 0n }),
      receipt: receiptOk(config, order.chainId),
      settled: async () => (await lpAllowance(config, order)) >= need,
      onHash: () => onStep("approveWait"),
    });
    const stop = waitFailure(waited, removalFailure);
    if (stop) return stop;
  }

  // Step 2: the removal, tested first (a few tries right after an approval, while nodes catch up).
  onStep("testing");
  for (let attempt = 0; ; attempt++) {
    try {
      await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
      break;
    } catch (error) {
      if (!approved || attempt >= 3) return removalFailure(error);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  // The removal: the LP tokens leaving the wallet, read from the chain, also end the wait.
  let lpBefore: bigint;
  try {
    lpBefore = await lpBalance(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: 0n }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => (await lpBalance(config, order)) + BigInt(order.liquidity) <= lpBefore,
    onHash: () => onStep("pending"),
  });
  const stop = waitFailure(waited, removalFailure);
  if (stop) return stop;
  // Done on the chain, but the wallet's answer never came: nothing to read the amounts from.
  if (waited.status !== "done" || !waited.hash) return { status: "failed", reason: "unseen" };
  const hash = waited.hash;
  let result;
  try {
    result = await receiptOf(config, order.chainId, hash);
  } catch {
    return { status: "sent", hash };
  }
  if (result.cancelled || result.receipt.status !== "success") return { status: "reverted", hash: result.hash };
  // The pool's Burn event: amounts in the pool's token order (token0 is the lower address), before any token tax.
  let tokenOut: string | null = null;
  let pairOut: string | null = null;
  const tokenFirst = route.token.toLowerCase() < route.pairCoin.toLowerCase();
  for (const log of result.receipt.logs) {
    if (log.address.toLowerCase() !== route.pool.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: burnAbi, data: log.data, topics: log.topics });
      tokenOut = String(tokenFirst ? event.args.amount0 : event.args.amount1);
      pairOut = String(tokenFirst ? event.args.amount1 : event.args.amount0);
    } catch {
      // Transfer, Sync or another event of the pool.
    }
  }
  return { status: "removed", hash: result.hash, pool: route.pool, token: tokenOut, pair: pairOut };
}
