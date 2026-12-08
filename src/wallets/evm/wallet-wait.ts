/**
 * Waits for a wallet transaction without trusting the wallet's answer to arrive. Phone wallets connected through
 * WalletConnect (Trust Wallet, MetaMask mobile) often confirm a transaction but the answer never reaches the page, so
 * the page also reads the chain itself: every few seconds, and again when the tab comes back into view (after the
 * person switches back from the wallet app). Whichever comes first wins:
 *   - the chain shows the transaction's effect (an allowance that covers the amount, LP tokens gone…) → done;
 *   - the wallet's hash and then a successful receipt → done (a failed receipt → reverted);
 *   - the wallet says no → rejected (unless the chain already shows the effect);
 *   - nothing after `slowMs` → slow: the page explains and offers "Check again" instead of an endless spinner.
 * This module never asks the wallet for anything: the runner sends and passes the wallet's pending answer in.
 */
import type { Hex } from "viem";

/** How often the chain is read while waiting. */
export const WAIT_POLL_MS = 3_000;
/** After this long without an answer from the wallet or the chain, the page stops spinning and explains. */
export const WAIT_SLOW_MS = 90_000;

export type WaitResult =
  | { status: "done"; hash: Hex | null }
  | { status: "reverted"; hash: Hex }
  | { status: "rejected"; error: unknown }
  | { status: "slow"; hash: Hex | null };

export interface WaitOptions {
  /** The wallet's pending answer: the transaction hash. */
  sent: Promise<Hex>;
  /** The receipt of a hash: true for success, false for reverted; throws when it doesn't come (it is then ignored). */
  receipt: (hash: Hex) => Promise<boolean>;
  /** Reads the chain: true once the transaction's effect is there. Errors count as "not yet". */
  settled: () => Promise<boolean>;
  /** Told as soon as the wallet's hash is known (the button then says it is waiting for the network). */
  onHash?: (hash: Hex) => void;
  pollMs?: number;
  slowMs?: number;
  /** Subscribes to "look again now" signals; returns the unsubscribe. Defaults to the tab's focus and visibility. */
  wake?: (check: () => void) => () => void;
}

/** Calls `check` when the page becomes visible or focused again (e.g. back from the wallet app). */
export function pageWake(check: () => void): () => void {
  if (typeof document === "undefined" || typeof window === "undefined") return () => {};
  const onVisible = () => {
    if (document.visibilityState === "visible") check();
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", check);
  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", check);
  };
}

export function waitForWallet({
  sent,
  receipt,
  settled,
  onHash,
  pollMs = WAIT_POLL_MS,
  slowMs = WAIT_SLOW_MS,
  wake = pageWake,
}: WaitOptions): Promise<WaitResult> {
  return new Promise<WaitResult>((resolve) => {
    let over = false;
    let hash: Hex | null = null;
    let checking = false;
    let unwake: () => void = () => {};

    const finish = (result: WaitResult) => {
      if (over) return;
      over = true;
      clearInterval(timer);
      clearTimeout(slowTimer);
      unwake();
      resolve(result);
    };
    const onChain = async (): Promise<boolean> => {
      try {
        return await settled();
      } catch {
        return false;
      }
    };
    const check = () => {
      if (over || checking) return;
      checking = true;
      void onChain().then((yes) => {
        checking = false;
        if (yes) finish({ status: "done", hash });
      });
    };

    // Declared after `finish`, which only runs later (from a timer or an answer), so they are set by then.
    const timer = setInterval(check, pollMs);
    const slowTimer = setTimeout(() => {
      void onChain().then((yes) => finish(yes ? { status: "done", hash } : { status: "slow", hash }));
    }, slowMs);
    unwake = wake(check);

    sent.then(
      (h) => {
        if (over) return;
        hash = h;
        onHash?.(h);
        receipt(h).then(
          (ok) => finish(ok ? { status: "done", hash: h } : { status: "reverted", hash: h }),
          // No receipt (the node's wait ran out): the chain reads and the slow timer still decide.
          () => {},
        );
      },
      (error: unknown) => {
        if (over) return;
        // Some wallets report an error after sending; the chain has the last word.
        void onChain().then((yes) => finish(yes ? { status: "done", hash } : { status: "rejected", error }));
      },
    );
  });
}

/** A flow's failure outcome (the shape every runner returns). */
export interface WaitFailure {
  status: "wrong-account" | "wrong-network" | "rejected" | "test-failed" | "insufficient-funds" | "failed" | "reverted";
  hash?: string;
  reason?: string;
}

/**
 * The flow's outcome for a wait that didn't end in "done" (null when it did). "slow" becomes a failure with reason
 * "slow" and the hash when known, so the page can explain, link the explorer and offer "Check again".
 */
export function waitFailure(result: WaitResult, fail: (error: unknown) => WaitFailure): WaitFailure | null {
  if (result.status === "done") return null;
  if (result.status === "reverted") return { status: "reverted", hash: result.hash };
  if (result.status === "slow")
    return { status: "failed", reason: "slow", ...(result.hash ? { hash: result.hash } : {}) };
  const f = fail(result.error);
  return f.status === "test-failed" ? { status: "failed" } : f;
}

/** How long a signature request may stay unanswered before the page stops waiting. */
export const SIGN_ANSWER_MS = 60_000;
/** Back on the page (from the wallet app) with no answer after this long: the answer was lost. */
export const SIGN_RETURN_GRACE_MS = 10_000;

export type AnswerResult<T> =
  | { status: "answer"; value: T }
  | { status: "error"; error: unknown }
  | { status: "no-answer" }
  | { status: "cancelled" };

/**
 * For wallet requests with nothing to read on the chain (a signature): the wallet's answer, or give up after `ms`, when
 * the person cancels (`signal`), or `graceMs` after the page becomes visible again with still no answer (on a phone
 * the person signs in the wallet app and comes back; a lost answer never arrives). A late answer is ignored: the
 * caller must not use it (a sign-in code is single-use on the server anyway).
 */
export function answerOrGiveUp<T>(
  answer: Promise<T>,
  {
    ms = SIGN_ANSWER_MS,
    graceMs = SIGN_RETURN_GRACE_MS,
    signal,
    visible = pageVisible,
  }: {
    ms?: number;
    graceMs?: number;
    signal?: AbortSignal;
    /** Subscribes to "the page became visible again"; returns the unsubscribe. */
    visible?: (onVisible: () => void) => () => void;
  } = {},
): Promise<AnswerResult<T>> {
  return new Promise((resolve) => {
    let over = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const cleanups: (() => void)[] = [];
    const finish = (result: AnswerResult<T>) => {
      if (over) return;
      over = true;
      clearTimeout(grace);
      for (const c of cleanups) c();
      resolve(result);
    };
    if (signal?.aborted) return finish({ status: "cancelled" });
    const timer = setTimeout(() => finish({ status: "no-answer" }), ms);
    cleanups.push(() => clearTimeout(timer));
    const onAbort = () => finish({ status: "cancelled" });
    signal?.addEventListener("abort", onAbort);
    cleanups.push(() => signal?.removeEventListener("abort", onAbort));
    cleanups.push(
      visible(() => {
        clearTimeout(grace);
        grace = setTimeout(() => finish({ status: "no-answer" }), graceMs);
      }),
    );
    answer.then(
      (value) => finish({ status: "answer", value }),
      (error: unknown) => finish({ status: "error", error }),
    );
  });
}

/** Calls `onVisible` when the page becomes visible again (not on focus: a desktop wallet's popup doesn't hide it). */
export function pageVisible(onVisible: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const handler = () => {
    if (document.visibilityState === "visible") onVisible();
  };
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}
