/**
 * Token and LP Lock transactions (reviewed module, like create-token.ts). Built and checked in the browser before the
 * wallet opens; every assert decodes the final calldata again and refuses anything else. Unit-tested
 * (tests/unit/token-lock-wallet.test.ts).
 *
 *   approve      to: the token; approve(the configured CRYPY lock, exactly the amount) — never unlimited. Only to
 *                reset a lower allowance first (tokens like USDT require it), approve(lock, 0).
 *   createLock   to: the configured CRYPY lock for that network (config/token-creator.ts, never an address from a
 *                server answer); value: the lock's fee, or a Pro pass fee that is never above it.
 *   owner steps  to: the lock; value 0; withdraw(id), extendLock(id, start, end), transferLock(id, newOwner).
 */
import {
  type Hex,
  decodeFunctionData,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  isAddress,
  isHex,
  zeroAddress,
} from "viem";
import { getChainByEvmId } from "@/config/chains";
import { lockFor } from "@/config/token-creator";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import type { LockAction, LockOrder } from "../types";

export interface LockTx {
  chainId: number;
  to: `0x${string}`;
  data: Hex;
  value: bigint;
}

const EMPTY_PASS = { fee: 0n, nonce: 0n, expiry: 0n, signature: "0x" as Hex };
const MAX_TIME = 2 ** 48 - 1;

/** The configured lock contract for the order's network; throws when there is none. */
export function lockOf(chainId: number): `0x${string}` {
  const chain = getChainByEvmId(chainId);
  const lock = chain ? lockFor(chain.key) : null;
  if (!lock) throw new Error("lock: no CRYPY lock on this network");
  return getAddress(lock);
}

function amountOf(order: LockOrder): bigint {
  if (!/^\d{1,78}$/.test(order.amount)) throw new Error("lock: bad amount");
  const amount = BigInt(order.amount);
  if (amount === 0n || amount >= 2n ** 256n) throw new Error("lock: bad amount");
  return amount;
}

/** What the wallet pays: the lock's fee, or the Pro pass fee, which may only be lower. */
export function lockValue(order: LockOrder): bigint {
  if (!/^\d{1,78}$/.test(order.fee)) throw new Error("lock: bad fee");
  if (!order.pass) return BigInt(order.fee);
  if (!/^\d{1,78}$/.test(order.pass.fee)) throw new Error("lock: bad pass");
  if (BigInt(order.pass.fee) > BigInt(order.fee)) throw new Error("lock: pass above the fee");
  return BigInt(order.pass.fee);
}

function passArg(order: LockOrder) {
  if (!order.pass) return EMPTY_PASS;
  const { fee, nonce, expiry, signature } = order.pass;
  if (!/^\d{1,78}$/.test(fee) || !/^\d{1,78}$/.test(nonce) || !/^\d{1,20}$/.test(expiry))
    throw new Error("lock: bad pass");
  if (!isHex(signature) || signature.length !== 132) throw new Error("lock: bad pass signature");
  return { fee: BigInt(fee), nonce: BigInt(nonce), expiry: BigInt(expiry), signature: signature as Hex };
}

function checkOrder(order: LockOrder) {
  if (!isAddress(order.creator, { strict: false })) throw new Error("lock: bad creator");
  if (!isAddress(order.token, { strict: false }) || getAddress(order.token) === zeroAddress)
    throw new Error("lock: bad token");
  if (!isAddress(order.owner, { strict: false }) || getAddress(order.owner) === zeroAddress)
    throw new Error("lock: bad withdrawal wallet");
  if (getAddress(order.token) === lockOf(order.chainId)) throw new Error("lock: bad token");
  const { startTime, endTime } = order;
  if (!Number.isSafeInteger(startTime) || !Number.isSafeInteger(endTime) || startTime > endTime || endTime > MAX_TIME)
    throw new Error("lock: bad times");
  amountOf(order);
}

// ---- approve (exact amount only) ----

export function buildApprove(order: LockOrder, reset = false): LockTx {
  checkOrder(order);
  const tx: LockTx = {
    chainId: order.chainId,
    to: getAddress(order.token),
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "approve",
      args: [lockOf(order.chainId), reset ? 0n : amountOf(order)],
    }),
    value: 0n,
  };
  assertApprove(tx, order);
  return tx;
}

/** Throws unless `tx` approves the configured lock for exactly the order's amount (or 0, to reset). */
export function assertApprove(tx: { chainId: number; to: string; data: string; value: bigint }, order: LockOrder) {
  if (tx.chainId !== order.chainId) throw new Error("approve: wrong network");
  if (tx.value !== 0n) throw new Error("approve: value must be 0");
  if (tx.to.toLowerCase() !== order.token.toLowerCase()) throw new Error("approve: not the token");
  const { functionName, args } = decodeFunctionData({ abi: erc20Abi, data: tx.data as Hex });
  if (functionName !== "approve") throw new Error("approve: wrong function");
  const [spender, amount] = args as readonly [string, bigint];
  if (spender.toLowerCase() !== lockOf(order.chainId).toLowerCase()) throw new Error("approve: not the CRYPY lock");
  if (amount !== 0n && amount !== amountOf(order)) throw new Error("approve: not the exact amount");
  const again = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [lockOf(order.chainId), amount] });
  if (again.toLowerCase() !== tx.data.toLowerCase()) throw new Error("approve: calldata differs");
}

// ---- createLock ----

function encodeCreateLock(order: LockOrder): Hex {
  return encodeFunctionData({
    abi: lockAbi,
    functionName: "createLock",
    args: [
      getAddress(order.token),
      amountOf(order),
      getAddress(order.owner),
      BigInt(order.startTime),
      BigInt(order.endTime),
      passArg(order),
    ],
  });
}

export function buildCreateLock(order: LockOrder): LockTx {
  checkOrder(order);
  const tx: LockTx = {
    chainId: order.chainId,
    to: lockOf(order.chainId),
    data: encodeCreateLock(order),
    value: lockValue(order),
  };
  assertCreateLock(tx, order);
  return tx;
}

export function assertCreateLock(tx: { chainId: number; to: string; data: string; value: bigint }, order: LockOrder) {
  if (tx.chainId !== order.chainId) throw new Error("lock: wrong network");
  if (tx.to.toLowerCase() !== lockOf(order.chainId).toLowerCase()) throw new Error("lock: not the CRYPY lock");
  if (tx.value !== lockValue(order)) throw new Error("lock: wrong value");
  const { functionName } = decodeFunctionData({ abi: lockAbi, data: tx.data as Hex });
  if (functionName !== "createLock") throw new Error("lock: wrong function");
  if (encodeCreateLock(order).toLowerCase() !== tx.data.toLowerCase()) throw new Error("lock: calldata differs");
}

// ---- owner steps ----

function encodeLockAction(a: LockAction): Hex {
  if (!/^\d{1,78}$/.test(a.lockId)) throw new Error("lock action: bad id");
  const id = BigInt(a.lockId);
  if (a.action === "withdraw") return encodeFunctionData({ abi: lockAbi, functionName: "withdraw", args: [id] });
  if (a.action === "extendLock") {
    const { startTime, endTime } = a;
    if (
      !Number.isSafeInteger(startTime) ||
      !Number.isSafeInteger(endTime) ||
      startTime! > endTime! ||
      endTime! > MAX_TIME
    )
      throw new Error("lock action: bad times");
    return encodeFunctionData({
      abi: lockAbi,
      functionName: "extendLock",
      args: [id, BigInt(startTime!), BigInt(endTime!)],
    });
  }
  if (!a.newOwner || !isAddress(a.newOwner, { strict: false }) || getAddress(a.newOwner) === zeroAddress)
    throw new Error("lock action: bad wallet");
  return encodeFunctionData({ abi: lockAbi, functionName: "transferLock", args: [id, getAddress(a.newOwner)] });
}

export function buildLockAction(a: LockAction): LockTx {
  if (!isAddress(a.owner, { strict: false })) throw new Error("lock action: bad owner");
  const tx: LockTx = { chainId: a.chainId, to: lockOf(a.chainId), data: encodeLockAction(a), value: 0n };
  assertLockAction(tx, a);
  return tx;
}

export function assertLockAction(tx: { chainId: number; to: string; data: string; value: bigint }, a: LockAction) {
  if (tx.value !== 0n) throw new Error("lock action: value must be 0");
  if (tx.to.toLowerCase() !== lockOf(a.chainId).toLowerCase()) throw new Error("lock action: not the CRYPY lock");
  const { functionName } = decodeFunctionData({ abi: lockAbi, data: tx.data as Hex });
  if (functionName !== a.action) throw new Error("lock action: wrong function");
  if (encodeLockAction(a).toLowerCase() !== tx.data.toLowerCase()) throw new Error("lock action: calldata differs");
}
