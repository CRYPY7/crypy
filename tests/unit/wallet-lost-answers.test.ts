import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every wallet step without an endless wait (owner, 2026-12-08: Trust Wallet on a phone loses answers). Each runner is
 * driven with a wallet whose answer never arrives, and must end from the chain or after a bounded wait.
 */

const actions = vi.hoisted(() => ({
  readContract: vi.fn(),
  getBalance: vi.fn(),
  getBlockNumber: vi.fn(),
  getTransactionCount: vi.fn(),
  call: vi.fn(),
  estimateGas: vi.fn(),
  getGasPrice: vi.fn(),
  getConnection: vi.fn(),
  sendTransaction: vi.fn(),
  switchChain: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
vi.mock("wagmi/actions", () => actions);

const { runRevoke } = await import("@/wallets/evm/revoke-runner");
const { runPayment } = await import("@/wallets/evm/pay-runner");
const { TREASURY_ADDRESS } = await import("@/config/payments");
const { onRightNetwork, sendOwnerTransaction } = await import("@/wallets/evm/create-token-runner");

const OWNER = "0x24d0000000000000000000000000000000000b20" as const;
const TOKEN = "0x55d398326f99059fF775485246999027B3197955" as const;
const SPENDER = "0x10ED43C718714eb63d5aA57B78B54704E256024E" as const;
const config = {} as never;
const never = () => new Promise<never>(() => {});

beforeEach(() => {
  vi.useFakeTimers();
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.getConnection.mockReturnValue({ status: "connected", address: OWNER, chainId: 56 });
});
afterEach(() => vi.useRealTimers());

describe("revoke", () => {
  const request = { chainId: 56, owner: OWNER, kind: "token" as const, token: TOKEN, spender: SPENDER };

  it("ends as revoked when the allowance reads zero, though the wallet never answers", async () => {
    actions.call.mockResolvedValue({ data: "0x" });
    actions.sendTransaction.mockReturnValue(never());
    actions.getBlockNumber.mockResolvedValue(100n);
    actions.readContract.mockResolvedValue(0n);
    const done = runRevoke(config, request, () => {});
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await done).toEqual({ status: "revoked", hash: null, block: "100", feePaid: null, cleared: true });
  });

  it("stops after 90 s with no answer and the allowance unchanged", async () => {
    actions.call.mockResolvedValue({ data: "0x" });
    actions.sendTransaction.mockReturnValue(never());
    actions.getBlockNumber.mockResolvedValue(100n);
    actions.readContract.mockResolvedValue(5n);
    const done = runRevoke(config, request, () => {});
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await done).toEqual({ status: "failed", reason: "slow" });
  });

  it("still reports a rejection", async () => {
    actions.call.mockResolvedValue({ data: "0x" });
    actions.sendTransaction.mockRejectedValue(Object.assign(new Error("User rejected"), { code: 4001 }));
    actions.readContract.mockResolvedValue(5n);
    actions.getBlockNumber.mockResolvedValue(100n);
    const done = runRevoke(config, request, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(await done).toEqual({ status: "rejected" });
  });
});

describe("Pro payment", () => {
  it("asks for the transaction hash when the wallet's answer never arrives", async () => {
    actions.sendTransaction.mockReturnValue(never());
    const quote = {
      id: "q1",
      chain: "bsc",
      coin: "native",
      token: null,
      to: TREASURY_ADDRESS,
      payer: OWNER,
      amountRaw: "1000",
    };
    const done = runPayment(config, quote);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(actions.sendTransaction).toHaveBeenCalledTimes(1);
    expect(await done).toEqual({ status: "no-answer" });
  });
});

describe("owner steps (token owner, lock owner)", () => {
  it("end as done when the account's transaction count moves on, though the wallet never answers", async () => {
    actions.getTransactionCount.mockResolvedValueOnce(7).mockResolvedValue(8);
    actions.sendTransaction.mockReturnValue(never());
    const done = sendOwnerTransaction(config, 56, OWNER, { to: TOKEN, data: "0x" }, () => {});
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await done).toEqual({ status: "done", hash: null });
  });

  it("stop after 90 s with nothing on the chain", async () => {
    actions.getTransactionCount.mockResolvedValue(7);
    actions.sendTransaction.mockReturnValue(never());
    const done = sendOwnerTransaction(config, 56, OWNER, { to: TOKEN, data: "0x" }, () => {});
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await done).toEqual({ status: "failed", reason: "slow" });
  });
});

describe("network switch", () => {
  it("gives up when the wallet never answers a switch", async () => {
    actions.getConnection.mockReturnValue({ status: "connected", address: OWNER, chainId: 1 });
    actions.switchChain.mockReturnValue(never());
    const done = onRightNetwork(config, 56);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await done).toBe(false);
  });
});
