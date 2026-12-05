import { describe, expect, it, vi } from "vitest";
import { type Hex, decodeFunctionData, encodeFunctionData, erc20Abi, getAddress, maxUint256, zeroAddress } from "viem";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import type { LockAction, LockOrder } from "@/wallets/types";

const LOCK = "0x6666666666666666666666666666666666666666";
vi.mock("@/config/token-creator", async (original) => {
  const real = await original<typeof import("@/config/token-creator")>();
  return { ...real, lockFor: (chain: string) => (chain === "bsc" ? LOCK : null) };
});
const { assertApprove, assertCreateLock, assertLockAction, buildApprove, buildCreateLock, buildLockAction, lockValue } =
  await import("@/wallets/evm/token-lock");

const ME = "0x1111111111111111111111111111111111111111";
const TOKEN = "0x2222222222222222222222222222222222222222";
const OTHER = "0x3333333333333333333333333333333333333333";
const order = (over: Partial<LockOrder> = {}): LockOrder => ({
  chainId: 56,
  creator: ME,
  token: TOKEN,
  amount: "150000000000000000000000000",
  owner: ME,
  startTime: 1_800_000_000,
  endTime: 1_831_536_000,
  fee: "50000000000000000",
  pass: null,
  ...over,
});
const pass = { fee: "25000000000000000", nonce: "9", expiry: "1800000000", signature: `0x${"ab".repeat(65)}` };

describe("Token Lock approval", () => {
  it("approves the configured lock for exactly the amount, never unlimited", () => {
    const tx = buildApprove(order());
    expect(tx.to).toBe(getAddress(TOKEN));
    expect(tx.value).toBe(0n);
    const { functionName, args } = decodeFunctionData({ abi: erc20Abi, data: tx.data });
    expect(functionName).toBe("approve");
    expect(args).toEqual([getAddress(LOCK), 150000000000000000000000000n]);
  });

  it("can only reset the allowance to zero besides that", () => {
    const { args } = decodeFunctionData({ abi: erc20Abi, data: buildApprove(order(), true).data });
    expect(args).toEqual([getAddress(LOCK), 0n]);
  });

  it("refuses an unlimited, different or misdirected approval", () => {
    const approve = (spender: string, amount: bigint) =>
      encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender as `0x${string}`, amount] });
    const base = { chainId: 56, to: TOKEN, value: 0n };
    expect(() => assertApprove({ ...base, data: approve(LOCK, maxUint256) }, order())).toThrow(/exact amount/);
    expect(() => assertApprove({ ...base, data: approve(LOCK, 1n) }, order())).toThrow(/exact amount/);
    expect(() => assertApprove({ ...base, data: approve(OTHER, 150000000000000000000000000n) }, order())).toThrow(
      /CRYPY lock/,
    );
    expect(() => assertApprove({ ...base, to: OTHER, data: approve(LOCK, 0n) }, order())).toThrow(/not the token/);
    expect(() => assertApprove({ ...base, value: 1n, data: approve(LOCK, 0n) }, order())).toThrow(/value/);
    expect(() => assertApprove({ ...base, chainId: 1, data: approve(LOCK, 0n) }, order())).toThrow(/network/);
  });
});

describe("Token Lock createLock", () => {
  it("calls only the configured lock, with the lock's fee and the order's exact arguments", () => {
    const tx = buildCreateLock(order());
    expect(tx.to).toBe(getAddress(LOCK));
    expect(tx.value).toBe(50000000000000000n);
    const { functionName, args } = decodeFunctionData({ abi: lockAbi, data: tx.data });
    expect(functionName).toBe("createLock");
    expect(args.slice(0, 5)).toEqual([
      getAddress(TOKEN),
      150000000000000000000000000n,
      getAddress(ME),
      1_800_000_000n,
      1_831_536_000n,
    ]);
  });

  it("pays the Pro pass fee, which may only be lower", () => {
    expect(lockValue(order({ pass }))).toBe(25000000000000000n);
    expect(buildCreateLock(order({ pass })).value).toBe(25000000000000000n);
    expect(() => buildCreateLock(order({ pass: { ...pass, fee: "50000000000000001" } }))).toThrow(/pass above/);
    expect(() => buildCreateLock(order({ pass: { ...pass, signature: "0x12" } }))).toThrow();
  });

  it("refuses bad orders before the wallet opens", () => {
    expect(() => buildCreateLock(order({ chainId: 1 }))).toThrow(/no CRYPY lock/);
    expect(() => buildCreateLock(order({ token: zeroAddress }))).toThrow(/token/);
    expect(() => buildCreateLock(order({ token: LOCK }))).toThrow(/token/);
    expect(() => buildCreateLock(order({ owner: zeroAddress }))).toThrow(/withdrawal wallet/);
    expect(() => buildCreateLock(order({ amount: "0" }))).toThrow(/amount/);
    expect(() => buildCreateLock(order({ amount: "1.5" }))).toThrow(/amount/);
    expect(() => buildCreateLock(order({ startTime: 1_900_000_000 }))).toThrow(/times/);
    expect(() => buildCreateLock(order({ endTime: 2 ** 48 }))).toThrow(/times/);
  });

  it("refuses a transaction that differs from the order", () => {
    const tx = buildCreateLock(order());
    expect(() => assertCreateLock({ ...tx, to: OTHER }, order())).toThrow(/CRYPY lock/);
    expect(() => assertCreateLock({ ...tx, value: 1n }, order())).toThrow(/value/);
    expect(() => assertCreateLock(tx, order({ owner: OTHER }))).toThrow(/calldata/);
  });
});

describe("Token Lock owner steps", () => {
  const action = (over: Partial<LockAction>): LockAction => ({
    chainId: 56,
    lockId: "42",
    owner: ME,
    action: "withdraw",
    ...over,
  });

  it("builds withdraw, extendLock and transferLock to the lock with no value", () => {
    const withdraw = buildLockAction(action({}));
    expect(withdraw.to).toBe(getAddress(LOCK));
    expect(withdraw.value).toBe(0n);
    expect(decodeFunctionData({ abi: lockAbi, data: withdraw.data }).args).toEqual([42n]);
    const extend = buildLockAction(action({ action: "extendLock", startTime: 1_900_000_000, endTime: 1_950_000_000 }));
    expect(decodeFunctionData({ abi: lockAbi, data: extend.data }).args).toEqual([42n, 1_900_000_000n, 1_950_000_000n]);
    const transfer = buildLockAction(action({ action: "transferLock", newOwner: OTHER }));
    expect(decodeFunctionData({ abi: lockAbi, data: transfer.data }).args).toEqual([42n, getAddress(OTHER)]);
  });

  it("refuses bad steps", () => {
    expect(() => buildLockAction(action({ lockId: "-1" }))).toThrow(/id/);
    expect(() => buildLockAction(action({ action: "transferLock", newOwner: zeroAddress }))).toThrow(/wallet/);
    expect(() => buildLockAction(action({ action: "extendLock", startTime: 5, endTime: 4 }))).toThrow(/times/);
    const tx = buildLockAction(action({}));
    expect(() => assertLockAction({ ...tx, value: 1n }, action({}))).toThrow(/value/);
    expect(() => assertLockAction(tx, action({ action: "transferLock", newOwner: OTHER }))).toThrow(/function/);
    expect(() => assertLockAction({ ...tx, data: tx.data.replace(/2a$/, "2b") as Hex }, action({}))).toThrow(
      /calldata/,
    );
  });
});
