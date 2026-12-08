"use client";

import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { WALLET_FLAG_KEY, type WalletActions, type WalletState, type WalletStrings } from "./types";

// The wallet runtime (wagmi, viem, WalletConnect) is downloaded only when it's needed.
const EvmWalletRuntime = lazy(() => import("./evm/runtime"));

interface WalletContextValue {
  state: WalletState;
  openWallet: () => void;
  /** Closes the wallet window (used when a flow continues on the page after connecting). */
  closeWallet: () => void;
  /** Loaded with the wallet runtime; null until then. */
  actions: WalletActions | null;
  /** The wallet's words (null outside a WalletRoot). */
  strings: WalletStrings | null;
}

const WalletContext = createContext<WalletContextValue>({
  state: { status: "disconnected" },
  openWallet: () => {},
  closeWallet: () => {},
  actions: null,
  strings: null,
});

export function useWallet() {
  return useContext(WalletContext);
}

const noSubscribe = () => () => {};

function wasUsedBefore(): boolean {
  try {
    return window.localStorage.getItem(WALLET_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

export function WalletRoot({
  strings,
  locale,
  children,
}: {
  strings: WalletStrings;
  locale: string;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<WalletState>({ status: "disconnected" });
  const [loadRuntime, setLoadRuntime] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [actions, setActions] = useState<WalletActions | null>(null);

  // Returning user who connected before: load the runtime when the browser is idle and reconnect silently.
  useEffect(() => {
    if (!wasUsedBefore()) return;
    const start = () => setLoadRuntime(true);
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(start, 1500);
    return () => clearTimeout(id);
  }, []);

  const openWallet = useCallback(() => {
    setLoadRuntime(true);
    setDialogOpen(true);
  }, []);

  const closeWallet = useCallback(() => setDialogOpen(false), []);

  // Until the runtime first answers, a returning user's wallet shows as reconnecting, never as "Connect wallet".
  const usedBefore = useSyncExternalStore(noSubscribe, wasUsedBefore, () => false);
  const [answered, setAnswered] = useState(false);
  const onStateChange = useCallback((next: WalletState) => {
    setAnswered(true);
    setState(next);
  }, []);
  const restoring = usedBefore && !answered && state.status === "disconnected";

  const value = useMemo(
    () => ({
      state: restoring ? ({ status: "reconnecting" } as WalletState) : state,
      openWallet,
      closeWallet,
      actions,
      strings,
    }),
    [restoring, state, openWallet, closeWallet, actions, strings],
  );

  return (
    <WalletContext.Provider value={value}>
      {children}
      {loadRuntime && (
        <Suspense fallback={null}>
          <EvmWalletRuntime
            strings={strings}
            locale={locale}
            dialogOpen={dialogOpen}
            onDialogOpenChange={setDialogOpen}
            onStateChange={onStateChange}
            onActions={setActions}
          />
        </Suspense>
      )}
    </WalletContext.Provider>
  );
}
