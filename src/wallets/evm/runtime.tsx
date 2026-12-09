"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { WagmiProvider, useConnection } from "wagmi";
import { WALLET_FLAG_KEY, type WalletActions, type WalletState, type WalletStrings } from "../types";
import { createWalletConfig } from "./config";
import { previewRevoke, runRevoke } from "./revoke-runner";
import { batchSupport, runBatchRevoke } from "./batch-revoke-runner";
import { runSignIn } from "./sign-in-runner";
import { runAddNetwork, runAddToken } from "./wallet-add-runner";
import { runPayment } from "./pay-runner";
import { previewCreateToken, runCreateToken, runTokenOwnerAction } from "./create-token-runner";
import { previewLock, runCreateLock, runLockAction } from "./token-lock-runner";
import { liquidityState, previewAddLiquidity, runAddLiquidity } from "./add-liquidity-runner";
import { previewRemoveLiquidity, removalState, runRemoveLiquidity } from "./remove-liquidity-runner";
import { runContractWrite, switchNetwork, writeBalances } from "./contract-write-runner";
import { WalletDialog } from "./wallet-dialog";

const config = createWalletConfig();
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

interface RuntimeProps {
  strings: WalletStrings;
  locale: string;
  dialogOpen: boolean;
  onDialogOpenChange: (open: boolean) => void;
  onStateChange: (state: WalletState) => void;
  onActions: (actions: WalletActions) => void;
}

/**
 * The only wallet actions: revoke (M6), sign-in (M8), add network/token (X-03), payments (X-26), Token Creator and Token Lock. Nothing runs until the person clicks Revoke or Sign in and
 * confirms in their wallet.
 */
const actions: WalletActions = {
  previewRevoke: (request) => previewRevoke(config, request),
  revoke: (request, onStep) => runRevoke(config, request, onStep),
  signIn: (signal) => runSignIn(config, signal),
  addNetwork: (chainId, chain) => runAddNetwork(config, chainId, chain),
  addToken: (chainId, token) => runAddToken(config, chainId, token),
  pay: (quote) => runPayment(config, quote),
  batchSupport: (chainId) => batchSupport(config, chainId),
  batchRevoke: (requests, fee, onStep) => runBatchRevoke(config, requests, fee, onStep),
  previewCreateToken: (order) => previewCreateToken(config, order),
  createToken: (order, onStep) => runCreateToken(config, order, onStep),
  tokenOwnerAction: (action, onStep) => runTokenOwnerAction(config, action, onStep),
  previewLock: (order) => previewLock(config, order),
  createLock: (order, onStep) => runCreateLock(config, order, onStep),
  lockAction: (action, onStep) => runLockAction(config, action, onStep),
  liquidityState: (request) => liquidityState(config, request),
  previewAddLiquidity: (order) => previewAddLiquidity(config, order),
  addLiquidity: (order, onStep) => runAddLiquidity(config, order, onStep),
  removalState: (request) => removalState(config, request),
  previewRemoveLiquidity: (order) => previewRemoveLiquidity(config, order),
  removeLiquidity: (order, onStep) => runRemoveLiquidity(config, order, onStep),
  writeBalances: (chainId, owner, token) => writeBalances(config, chainId, owner, token),
  switchNetwork: (chainId) => switchNetwork(config, chainId),
  contractWrite: (request, onStep) => runContractWrite(config, request, onStep),
};

/**
 * Loaded on demand. Owns wagmi and reports a simple state to the rest of the app.
 * It never requests a signature or a transaction on its own; revoke (revoke-runner.ts) and sign-in (sign-in-runner.ts)
 * run only when the person asks for them.
 */
export default function EvmWalletRuntime(props: RuntimeProps) {
  const { onActions } = props;
  useEffect(() => onActions(actions), [onActions]);
  return (
    <WagmiProvider config={config} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <StateBridge onStateChange={props.onStateChange} />
        <WalletDialog {...props} />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

/** How long wagmi gets to start restoring a saved session before "disconnected" is believed. */
const RESTORE_GRACE_MS = 5_000;

function StateBridge({ onStateChange }: { onStateChange: (state: WalletState) => void }) {
  const connection = useConnection();
  const lastKey = useRef("");
  // Right after loading, wagmi reads "disconnected" until its reconnect starts. Passing that on would show
  // "Connect wallet" for a moment and forget the saved session (the flag below) if the page changed in that moment.
  const answered = useRef(false);
  const [graceOver, setGraceOver] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGraceOver(true), RESTORE_GRACE_MS);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (connection.status !== "disconnected") answered.current = true;
    if (!answered.current && !graceOver) return;
    const next: WalletState =
      connection.status === "connected"
        ? {
            status: "connected",
            family: "evm",
            address: connection.address,
            chainId: connection.chainId,
            walletName: connection.connector?.name,
          }
        : { status: connection.status };
    const key = JSON.stringify(next);
    if (key === lastKey.current) return;
    lastKey.current = key;
    onStateChange(next);
    try {
      if (next.status === "connected") window.localStorage.setItem(WALLET_FLAG_KEY, "1");
      if (next.status === "disconnected") window.localStorage.removeItem(WALLET_FLAG_KEY);
    } catch {
      // Storage unavailable (private mode): the user simply reconnects next time.
    }
  }, [connection.status, connection.address, connection.chainId, connection.connector?.name, onStateChange, graceOver]);

  return null;
}
