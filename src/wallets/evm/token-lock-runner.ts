/**
 * Runs Token and LP Lock transactions in the user's wallet. Reviewed module (eslint.config.mjs): it may only send the
 * transactions token-lock.ts built and checked. Creating a lock takes two wallet steps:
 *   1. approve the CRYPY lock for exactly the amount (skipped when the allowance already covers it; a lower,
 *      non-zero allowance is first reset to 0, which tokens like USDT require) — never an unlimited approval;
 *   2. createLock, tested first with eth_call; if it would fail, the wallet isn't opened.
 * The lock's id is read from the LockCreated event in the lock contract's own log in the receipt.
 */
import type { Config } from "wagmi";
import {
  call,
  estimateGas,
  getConnection,
  getGasPrice,
  readContract,
  sendTransaction,
} from "wagmi/actions";
import { type Hex, decodeEventLog, erc20Abi, getAddress } from "viem";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import type {
  CreateStep,
  LockAction,
  LockOrder,
  LockOutcome,
  LockPreview,
  LockStep,
  OwnerActionOutcome,
} from "../types";
import { coinBalance, failure, failureReason, onRightNetwork, receiptOf, receiptOk } from "./create-token-runner";
import { waitFailure, waitForWallet } from "./wallet-wait";
import { buildApprove, buildCreateLock, buildLockAction, lockOf } from "./token-lock";

type ChainId = Config["chains"][number]["id"];

async function allowanceOf(config: Config, order: LockOrder): Promise<bigint> {
  return readContract(config, {
    chainId: order.chainId as ChainId,
    address: getAddress(order.token),
    abi: erc20Abi,
    functionName: "allowance",
    args: [getAddress(order.creator), lockOf(order.chainId)],
  });
}

async function tokenBalanceOf(config: Config, order: LockOrder): Promise<bigint> {
  return readContract(config, {
    chainId: order.chainId as ChainId,
    address: getAddress(order.token),
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [getAddress(order.creator)],
  });
}

export async function previewLock(config: Config, order: LockOrder): Promise<LockPreview> {
  const empty: LockPreview = { tested: false, needsApproval: false, fee: null, gasCost: null, reason: null };
  let tx;
  try {
    tx = buildCreateLock(order);
  } catch {
    return { ...empty, reason: "invalid-order" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.creator);
  let fee: string;
  let allowance: bigint;
  let balance: bigint;
  try {
    [fee, allowance, balance] = await Promise.all([
      readContract(config, { chainId, address: tx.to, abi: lockAbi, functionName: "fee" }).then(String),
      allowanceOf(config, order),
      readContract(config, {
        chainId,
        address: getAddress(order.token),
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [account],
      }),
    ]);
  } catch {
    return { ...empty, reason: "unreachable" };
  }
  if (!order.pass && fee !== order.fee) return { ...empty, fee, reason: "fee-changed" };
  if (balance < BigInt(order.amount)) return { ...empty, fee, reason: "not-enough-tokens" };
  // The wallet's coins for the fee: a test without enough of them only fails, and some nodes don't say why.
  const coins = await coinBalance(config, chainId, account);
  if (coins !== null && coins < tx.value)
    return { ...empty, fee, reason: "insufficient-funds", balance: String(coins), need: String(tx.value) };
  if (allowance < BigInt(order.amount)) {
    // The lock call can't be tested before the approval; test the approval itself instead.
    try {
      // A token like USDT refuses a new non-zero approval over a non-zero one; the lock then resets it to 0 first
      // (runCreateLock), so that reset is the first transaction to test.
      const approve = buildApprove(order, allowance > 0n);
      await call(config, { chainId, account, to: approve.to, data: approve.data, value: 0n });
    } catch (error) {
      return { ...empty, fee, reason: failureReason(error) ?? "approve-failed" };
    }
    return { ...empty, fee, needsApproval: true };
  }
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
  } catch (error) {
    return { ...empty, fee, reason: failureReason(error) ?? "test-failed" };
  }
  let gasCost: string | null = null;
  try {
    const [gas, price] = await Promise.all([
      estimateGas(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
      getGasPrice(config, { chainId }),
    ]);
    gasCost = String(gas * price);
  } catch {
    // Tested, but no estimate.
  }
  return { tested: true, needsApproval: false, fee, gasCost, reason: null };
}

async function sendApprove(
  config: Config,
  order: LockOrder,
  reset: boolean,
  onStep: (step: LockStep) => void,
): Promise<"ok" | LockOutcome> {
  const tx = buildApprove(order, reset);
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.creator);
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    return failure(error);
  }
  // The wallet's answer may never arrive (phone wallets): the allowance read from the chain also ends the wait.
  const need = reset ? 0n : BigInt(order.amount);
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: 0n }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => {
      const now = await allowanceOf(config, order);
      return reset ? now === 0n : now >= need;
    },
    onHash: () => onStep("approveWait"),
  });
  return waitFailure(waited, failure) ?? "ok";
}

export async function runCreateLock(
  config: Config,
  order: LockOrder,
  onStep: (step: LockStep) => void,
): Promise<LockOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildCreateLock(order);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== order.creator.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== order.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, order.chainId))) return { status: "wrong-network" };
  }
  const chainId = order.chainId as ChainId;
  const account = getAddress(order.creator);

  // Step 1: the exact approval, only when the allowance doesn't cover the amount yet.
  let allowance: bigint;
  try {
    allowance = await allowanceOf(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  if (allowance < BigInt(order.amount)) {
    if (allowance > 0n) {
      onStep("approving");
      const reset = await sendApprove(config, order, true, onStep);
      if (reset !== "ok") return reset;
    }
    onStep("approve");
    const approved = await sendApprove(config, order, false, onStep);
    if (approved !== "ok") return approved;
  }

  // Step 2: the lock. Right after an approval, the node answering may not have seen its block yet: the test is
  // tried again a few times before it counts as failed (the approval is already paid for).
  onStep("testing");
  for (let attempt = 0; ; attempt++) {
    try {
      await call(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value });
      break;
    } catch (error) {
      if (allowance >= BigInt(order.amount) || attempt >= 3) return failure(error);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  // The lock: the tokens leaving the wallet, read from the chain, also end the wait.
  let before: bigint;
  try {
    before = await tokenBalanceOf(config, order);
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("confirm");
  const waited = await waitForWallet({
    sent: sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: tx.value }),
    receipt: receiptOk(config, order.chainId),
    settled: async () => (await tokenBalanceOf(config, order)) + BigInt(order.amount) <= before,
    onHash: () => onStep("pending"),
  });
  const stop = waitFailure(waited, failure);
  if (stop) return stop;
  // Done on the chain, but the wallet's answer never came: the lock is in "My locks".
  if (waited.status !== "done" || !waited.hash) return { status: "failed", reason: "unseen" };
  const hash = waited.hash;
  let result;
  try {
    result = await receiptOf(config, order.chainId, hash);
  } catch {
    return { status: "sent", hash };
  }
  if (result.cancelled || result.receipt.status !== "success") return { status: "reverted", hash: result.hash };
  for (const log of result.receipt.logs) {
    if (log.address.toLowerCase() !== tx.to.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: lockAbi, data: log.data, topics: log.topics });
      if (event.eventName === "LockCreated")
        return { status: "locked", hash: result.hash, lockId: String(event.args.lockId) };
    } catch {
      // Another event of the lock contract.
    }
  }
  return { status: "sent", hash: result.hash };
}

export async function runLockAction(
  config: Config,
  action: LockAction,
  onStep: (step: CreateStep) => void,
): Promise<OwnerActionOutcome> {
  onStep("checking");
  let tx;
  try {
    tx = buildLockAction(action);
  } catch {
    return { status: "failed", reason: "invalid-order" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account" };
  if (connection.address.toLowerCase() !== action.owner.toLowerCase()) return { status: "wrong-account" };
  if (connection.chainId !== action.chainId) {
    onStep("switching");
    if (!(await onRightNetwork(config, action.chainId))) return { status: "wrong-network" };
  }
  const chainId = action.chainId as ChainId;
  const account = getAddress(action.owner);
  try {
    const lock = await readContract(config, {
      chainId,
      address: tx.to,
      abi: lockAbi,
      functionName: "getLock",
      args: [BigInt(action.lockId)],
    });
    if (lock.owner.toLowerCase() !== account.toLowerCase()) return { status: "not-owner" };
  } catch {
    return { status: "failed", reason: "unreachable" };
  }
  onStep("testing");
  try {
    await call(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    return failure(error);
  }
  onStep("confirm");
  let hash: Hex;
  try {
    hash = await sendTransaction(config, { chainId, account, to: tx.to, data: tx.data, value: 0n });
  } catch (error) {
    const f = failure(error);
    return f.status === "test-failed" ? { status: "failed" } : f;
  }
  onStep("pending");
  try {
    const result = await receiptOf(config, action.chainId, hash);
    if (result.cancelled || result.receipt.status !== "success") return { status: "reverted", hash: result.hash };
    return { status: "done", hash: result.hash };
  } catch {
    return { status: "failed", hash };
  }
}
