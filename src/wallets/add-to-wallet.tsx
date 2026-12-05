"use client";

import { Loader2, PlusCircle } from "lucide-react";
import { useState } from "react";
import { getChain } from "@/config/chains";
import { type TcChainKey, testnetConfig } from "@/config/token-creator";
import { cn } from "@/lib/utils";
import { type TokenToAdd, type WalletAddOutcome, addNetworkVia, addTokenVia, injectedRequest } from "./evm/wallet-add";
import { useWallet } from "./wallet-root";

export interface AddToWalletStrings {
  /** {chain} */
  network: string;
  /** {symbol} */
  token: string;
  working: string;
  /** {chain} */
  networkAdded: string;
  /** {chain} */
  networkAlready: string;
  /** {symbol}, {chain} */
  tokenAdded: string;
  rejected: string;
  unsupported: string;
  failed: string;
  connectFirst: string;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

/**
 * "Add to wallet" (X-03). Uses the connected wallet when there is one, otherwise the browser wallet in the page
 * (MetaMask, Trust Wallet's browser); with neither, opens the connect dialog. The wallet shows its own confirmation.
 */
export function AddToWallet({
  chain: chainKey,
  token,
  strings,
  variant = "outline",
  className,
}: {
  chain: TcChainKey;
  token?: TokenToAdd;
  strings: AddToWalletStrings;
  variant?: "outline" | "primary";
  className?: string;
}) {
  const { state, actions, openWallet } = useWallet();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const chain = getChain(chainKey) ?? testnetConfig(chainKey);
  if (!chain) return null;
  const values = { chain: chain.name, symbol: token?.symbol ?? "" };

  const say = (outcome: WalletAddOutcome) => {
    const text =
      outcome.status === "added"
        ? fill(token ? strings.tokenAdded : strings.networkAdded, values)
        : outcome.status === "already"
          ? fill(strings.networkAlready, values)
          : strings[outcome.status];
    setResult({ text, tone: outcome.status === "added" || outcome.status === "already" ? "ok" : "warn" });
  };

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      let outcome: WalletAddOutcome | null = null;
      if (state.status === "connected" && actions) {
        outcome = token ? await actions.addToken(chain.evmChainId, token) : await actions.addNetwork(chain.evmChainId);
      }
      const injected = outcome ? null : injectedRequest();
      if (!outcome && injected)
        outcome = token ? await addTokenVia(injected, chain, token) : await addNetworkVia(injected, chain);
      if (outcome) say(outcome);
      else {
        setResult({ text: strings.connectFirst, tone: "warn" });
        openWallet();
      }
    } catch {
      setResult({ text: strings.failed, tone: "warn" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        data-testid="add-to-wallet"
        className={cn(
          "inline-flex h-9 w-fit items-center gap-1.5 rounded-lg px-3 text-sm font-medium disabled:opacity-60",
          variant === "primary"
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "border border-border-strong bg-card hover:bg-muted",
        )}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <PlusCircle className="size-4" aria-hidden="true" />
        )}
        {busy ? strings.working : fill(token ? strings.token : strings.network, values)}
      </button>
      <p
        aria-live="polite"
        className={cn("text-sm empty:hidden", result?.tone === "warn" ? "text-high" : "text-low")}
        data-testid="add-to-wallet-result"
      >
        {result?.text ?? ""}
      </p>
    </div>
  );
}
