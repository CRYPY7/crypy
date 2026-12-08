import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Hex } from "viem";
import { type WaitOptions, answerOrGiveUp, waitFailure, waitForWallet } from "@/wallets/evm/wallet-wait";

/**
 * The owner's case (live, BNB Chain, Remove tab, Trust Wallet): the LP allowance was confirmed in the wallet, but the
 * page stayed on "Confirm the LP allowance in your wallet…" until a refresh. The wallet's answer never arrived; the
 * allowance was already on the chain. The wait must end from the chain alone, and never spin forever.
 */

const HASH = `0x${"ab".repeat(32)}` as Hex;
const never = <T>() => new Promise<T>(() => {});

function setup(over: Partial<WaitOptions> = {}) {
  let wakeUp: () => void = () => {};
  const options: WaitOptions = {
    sent: never<Hex>(),
    receipt: () => never<boolean>(),
    settled: async () => false,
    wake: (check) => {
      wakeUp = check;
      return () => {
        wakeUp = () => {};
      };
    },
    ...over,
  };
  let result: Awaited<ReturnType<typeof waitForWallet>> | undefined;
  void waitForWallet(options).then((r) => (result = r));
  return {
    get result() {
      return result;
    },
    wake: () => wakeUp(),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("waitForWallet", () => {
  it("ends when the allowance shows up on the chain, though the wallet never answers", async () => {
    let onChain = false;
    const w = setup({ settled: async () => onChain });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(w.result).toBeUndefined();
    onChain = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(w.result).toEqual({ status: "done", hash: null });
  });

  it("ends when the allowance arrives before the receipt, keeping the hash", async () => {
    let onChain = false;
    const onHash = vi.fn();
    const w = setup({ sent: Promise.resolve(HASH), settled: async () => onChain, onHash });
    await vi.advanceTimersByTimeAsync(0);
    expect(onHash).toHaveBeenCalledWith(HASH);
    onChain = true;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(w.result).toEqual({ status: "done", hash: HASH });
  });

  it("ends from the receipt when the wallet does answer", async () => {
    const w = setup({ sent: Promise.resolve(HASH), receipt: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.result).toEqual({ status: "done", hash: HASH });
  });

  it("reports a failed receipt as reverted", async () => {
    const w = setup({ sent: Promise.resolve(HASH), receipt: async () => false });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.result).toEqual({ status: "reverted", hash: HASH });
  });

  it("looks again at once when the page comes back from the wallet app", async () => {
    let onChain = false;
    const w = setup({ settled: async () => onChain });
    await vi.advanceTimersByTimeAsync(1_000);
    onChain = true;
    w.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.result).toEqual({ status: "done", hash: null });
  });

  it("returns a rejection, so the button goes back to normal", async () => {
    const error = new Error("User rejected the request.");
    const w = setup({ sent: Promise.reject(error) });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.result).toEqual({ status: "rejected", error });
  });

  it("trusts the chain over a wallet error that came after sending", async () => {
    const w = setup({ sent: Promise.reject(new Error("connection lost")), settled: async () => true });
    await vi.advanceTimersByTimeAsync(0);
    expect(w.result).toEqual({ status: "done", hash: null });
  });

  it("stops spinning after 90 s with no answer and no change on the chain", async () => {
    const w = setup({ sent: Promise.resolve(HASH) });
    await vi.advanceTimersByTimeAsync(89_000);
    expect(w.result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(w.result).toEqual({ status: "slow", hash: HASH });
  });

  it("counts a chain read that fails as 'not yet', not as an error", async () => {
    let calls = 0;
    const w = setup({
      settled: async () => {
        calls++;
        if (calls < 3) throw new Error("rate limited");
        return true;
      },
    });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(w.result).toEqual({ status: "done", hash: null });
  });

  it("stops reading the chain once it is over", async () => {
    const settled = vi.fn(async () => true);
    const w = setup({ settled });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(w.result?.status).toBe("done");
    const calls = settled.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(settled.mock.calls.length).toBe(calls);
  });
});

describe("waitFailure", () => {
  const fail = (error: unknown) =>
    String(error).includes("rejected") ? { status: "rejected" as const } : { status: "test-failed" as const };

  it("maps each ending to the flow's outcome", () => {
    expect(waitFailure({ status: "done", hash: HASH }, fail)).toBeNull();
    expect(waitFailure({ status: "reverted", hash: HASH }, fail)).toEqual({ status: "reverted", hash: HASH });
    expect(waitFailure({ status: "slow", hash: HASH }, fail)).toEqual({ status: "failed", reason: "slow", hash: HASH });
    expect(waitFailure({ status: "slow", hash: null }, fail)).toEqual({ status: "failed", reason: "slow" });
    expect(waitFailure({ status: "rejected", error: new Error("rejected") }, fail)).toEqual({ status: "rejected" });
    // A send that fails for another reason isn't a test failure: the wallet was already open.
    expect(waitFailure({ status: "rejected", error: new Error("boom") }, fail)).toEqual({ status: "failed" });
  });
});

/**
 * The owner's second case (live, Plan and usage, Trust Wallet on a phone): "Sign in with your wallet" stayed on "Check
 * your wallet…" forever. A signature can't be read from the chain, so the wait is bounded and can be cancelled.
 */
describe("answerOrGiveUp", () => {
  function ask(answer: Promise<string>, signal?: AbortSignal) {
    let back: () => void = () => {};
    let result: Awaited<ReturnType<typeof answerOrGiveUp<string>>> | undefined;
    void answerOrGiveUp(answer, {
      signal,
      visible: (onVisible) => {
        back = onVisible;
        return () => {
          back = () => {};
        };
      },
    }).then((r) => (result = r));
    return {
      get result() {
        return result;
      },
      back: () => back(),
    };
  }

  it("passes the wallet's answer on", async () => {
    const a = ask(Promise.resolve("0xsig"));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.result).toEqual({ status: "answer", value: "0xsig" });
  });

  it("passes a rejection on, so the button goes back to normal", async () => {
    const error = new Error("User rejected the request.");
    const a = ask(Promise.reject(error));
    await vi.advanceTimersByTimeAsync(0);
    expect(a.result).toEqual({ status: "error", error });
  });

  it("gives up after a minute without an answer", async () => {
    const a = ask(never<string>());
    await vi.advanceTimersByTimeAsync(59_000);
    expect(a.result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(a.result).toEqual({ status: "no-answer" });
  });

  it("gives up 10 s after coming back from the wallet app with still no answer", async () => {
    const a = ask(never<string>());
    await vi.advanceTimersByTimeAsync(5_000);
    a.back();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(a.result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(a.result).toEqual({ status: "no-answer" });
  });

  it("still takes an answer that arrives just after coming back", async () => {
    let answer: (v: string) => void = () => {};
    const a = ask(new Promise<string>((r) => (answer = r)));
    a.back();
    await vi.advanceTimersByTimeAsync(2_000);
    answer("0xsig");
    await vi.advanceTimersByTimeAsync(0);
    expect(a.result).toEqual({ status: "answer", value: "0xsig" });
  });

  it("stops at once on Cancel, and ignores a late answer", async () => {
    let answer: (v: string) => void = () => {};
    const controller = new AbortController();
    const a = ask(new Promise<string>((r) => (answer = r)), controller.signal);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.result).toEqual({ status: "cancelled" });
    answer("0xlate");
    await vi.advanceTimersByTimeAsync(0);
    expect(a.result).toEqual({ status: "cancelled" });
  });
});
