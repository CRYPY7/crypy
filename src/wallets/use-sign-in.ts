"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SignInOutcome } from "./types";
import { useWallet } from "./wallet-root";

/**
 * Sign-in with a bounded, cancellable wait (the wallet runtime gives up after a minute, or soon after the person comes
 * back from the wallet app with no answer). `waiting` is true while the wallet is asked; `cancel` stops waiting.
 */
export function useSignIn() {
  const { actions, strings } = useWallet();
  const controller = useRef<AbortController | null>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => () => controller.current?.abort(), []);

  const run = useCallback(async (): Promise<SignInOutcome> => {
    if (!actions) return { status: "no-wallet" };
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setWaiting(true);
    try {
      return await actions.signIn(current.signal);
    } finally {
      if (controller.current === current) {
        controller.current = null;
        setWaiting(false);
      }
    }
  }, [actions]);

  const cancel = useCallback(() => controller.current?.abort(), []);

  return { run, cancel, waiting, strings: strings?.signWait ?? null };
}
