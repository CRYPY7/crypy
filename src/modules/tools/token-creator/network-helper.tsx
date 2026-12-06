"use client";

import { CheckCircle2, ExternalLink, Loader2, RefreshCw, Repeat } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { getChain, getChainByEvmId } from "@/config/chains";
import { TOKEN_CREATOR_TESTNETS, testnetConfig } from "@/config/token-creator";
import { formatAmount } from "@/lib/format/amount";
import { fundsState, safeFaucetUrl } from "@/lib/token-creator/network-help";
import { cn } from "@/lib/utils";
import { type WalletAddOutcome, addNetworkVia, injectedRequest } from "@/wallets/evm/wallet-add";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import { InfoTip } from "./info-tip";

/** messages: tools.token-creator.networkHelp */
export interface NetworkHelpStrings {
  title: string;
  infoLabel: string;
  info: string;
  /** {network} */
  walletOn: string;
  /** {id} */
  unknownNetwork: string;
  /** {chain} */
  onRight: string;
  /** {chain} */
  switch: string;
  switchHint: string;
  working: string;
  /** {chain} */
  added: string;
  /** {chain} */
  switched: string;
  rejected: string;
  /** {chain}, {id} */
  unsupported: string;
  failed: string;
  connect: string;
  connectButton: string;
  checking: string;
  /** {amount}, {symbol} */
  balance: string;
  balanceError: string;
  recheck: string;
  /** {amount}, {symbol} */
  needs: { create: string; lock: string };
  /** {symbol} */
  low: string;
  /** {amount}, {symbol}, {chain} */
  ready: string;
  /** {symbol} */
  faucetsTitle: string;
  faucetNote: string;
  mainnetBalance: string;
  newTab: string;
}

export interface HelperChain {
  key: string;
  name: string;
  evmChainId: number;
  symbol: string;
  testnet: boolean;
}

type Balance =
  | { status: "idle" | "loading" | "error" }
  | { status: "done"; raw: bigint };

/** The wallet's current network, in words. */
function networkName(chainId: number, s: NetworkHelpStrings): string {
  return (
    TOKEN_CREATOR_TESTNETS.find((t) => t.evmChainId === chainId)?.name ??
    getChainByEvmId(chainId)?.name ??
    fill(s.unknownNetwork, { id: String(chainId) })
  );
}

/**
 * Under the network cards. On a test network: is the wallet on it (button to switch, or add it first), does it hold
 * enough free test coins for this step, and where to get them (faucets from config, opened in a new tab). Once both
 * are fine it shrinks to one line. On a main network it only shows a quiet "switch" line when the connected wallet is
 * elsewhere. Every wallet request runs on click only and is a network switch/add (EIP-3326/3085): nothing is signed.
 */
export function NetworkHelper({
  chain,
  need,
  action,
  strings: s,
  locale,
}: {
  chain: HelperChain;
  /** What this step costs in CRYPY's fee (smallest unit), when known. */
  need: bigint | null;
  action: "create" | "lock";
  strings: NetworkHelpStrings;
  locale: string;
}) {
  const { state, actions, openWallet } = useWallet();
  const address = state.status === "connected" ? state.address : undefined;
  const walletChain = state.status === "connected" ? state.chainId : undefined;
  const onRight = walletChain === chain.evmChainId;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const [balance, setBalance] = useState<Balance>({ status: "idle" });
  const [tick, setTick] = useState(0);

  // A different network or wallet starts over.
  const key = `${chain.key}|${address ?? ""}`;
  const [shownFor, setShownFor] = useState(key);
  if (shownFor !== key) {
    setShownFor(key);
    setResult(null);
    setBalance({ status: chain.testnet && address ? "loading" : "idle" });
  }

  // Test-coin balance (test networks only; free public nodes). Read again when the person comes back to the tab,
  // e.g. from a faucet, and on "Check again".
  useEffect(() => {
    if (!chain.testnet || !address) return;
    let active = true;
    const q = new URLSearchParams({ chain: chain.key, wallet: address });
    void fetch(`/api/v1/token-creator/balance?${q}`)
      .then((r) => r.json() as Promise<{ ok: boolean; data?: { balance: string } }>)
      .then(
        (body) =>
          active &&
          setBalance(
            body.ok && body.data && /^\d+$/.test(body.data.balance)
              ? { status: "done", raw: BigInt(body.data.balance) }
              : { status: "error" },
          ),
        () => active && setBalance({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [chain.testnet, chain.key, address, tick]);

  useEffect(() => {
    if (!chain.testnet || !address) return;
    const back = () => document.visibilityState === "visible" && setTick((n) => n + 1);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [chain.testnet, address]);

  const values = { chain: chain.name, id: String(chain.evmChainId) };
  const say = (outcome: WalletAddOutcome) => {
    if (outcome.status === "added" || outcome.status === "already") {
      setResult({ text: fill(outcome.status === "added" ? s.added : s.switched, values), tone: "ok" });
      setTick((n) => n + 1);
    } else setResult({ text: fill(s[outcome.status], values), tone: "warn" });
  };

  const switchNetwork = async () => {
    setBusy(true);
    setResult(null);
    try {
      let outcome: WalletAddOutcome | null = null;
      if (state.status === "connected" && actions) outcome = await actions.addNetwork(chain.evmChainId);
      const details = testnetConfig(chain.key) ?? getChain(chain.key);
      const injected = outcome || !details ? null : injectedRequest();
      if (!outcome && injected && details) outcome = await addNetworkVia(injected, details);
      if (outcome) say(outcome);
      else openWallet();
    } catch {
      setResult({ text: s.failed, tone: "warn" });
    } finally {
      setBusy(false);
    }
  };

  const switchButton = (quiet: boolean) => (
    <button
      type="button"
      onClick={switchNetwork}
      disabled={busy}
      data-testid="network-switch"
      className={cn(
        quiet
          ? "inline-flex items-center gap-1.5 font-medium text-primary hover:underline disabled:opacity-60"
          : buttonVariants({ size: "sm" }),
      )}
    >
      {busy ? (
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <Repeat aria-hidden="true" className="size-4" />
      )}
      {busy ? s.working : fill(s.switch, values)}
    </button>
  );
  const resultLine = (
    <p
      aria-live="polite"
      className={cn("text-sm empty:hidden", result?.tone === "warn" ? "text-high" : "text-low")}
      data-testid="network-result"
    >
      {result?.text ?? ""}
    </p>
  );

  // ---- main network: only a quiet line when the connected wallet is on another network ----
  if (!chain.testnet) {
    if (!address || walletChain === undefined || onRight) return resultLine;
    return (
      <div className="flex flex-col gap-1 text-sm" data-testid="network-helper">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          <span>{fill(s.walletOn, { network: networkName(walletChain, s) })}</span>
          {switchButton(true)}
        </p>
        {resultLine}
      </div>
    );
  }

  // ---- test network ----
  const funds = balance.status === "done" ? fundsState(balance.raw, need) : null;
  const amount = (raw: bigint) => formatAmount(raw.toString(), 18, locale, 4);
  if (onRight && balance.status === "done" && funds !== "low") {
    return (
      <div className="flex flex-col gap-1" data-testid="network-helper">
        <p className="flex items-center gap-2 rounded-xl border border-low/40 bg-low/10 px-4 py-2.5 text-sm">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-low" />
          <span>{fill(s.ready, { amount: amount(balance.raw), symbol: chain.symbol, chain: chain.name })}</span>
        </p>
        {/* "Now on …" would only repeat the line above. */}
        {result?.tone === "warn" && resultLine}
      </div>
    );
  }

  const faucets = (testnetConfig(chain.key)?.faucets ?? []).flatMap((f) => {
    const url = safeFaucetUrl(f.url);
    return url ? [{ ...f, url }] : [];
  });
  const showFaucets = !address || balance.status !== "done" || funds === "low";

  return (
    <section
      aria-label={fill(s.title, values)}
      data-testid="network-helper"
      className="flex flex-col gap-3 rounded-xl border border-high/40 bg-high/5 p-4 text-sm"
    >
      <p className="font-semibold">
        {fill(s.title, values)}
        <InfoTip id="network-help" label={s.infoLabel} text={s.info} learn="before" />
      </p>

      {/* 1. The wallet's network */}
      {!address ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="min-w-0 grow basis-48 text-muted-foreground">{s.connect}</span>
          <button type="button" onClick={openWallet} className={buttonVariants({ size: "sm", variant: "outline" })}>
            {s.connectButton}
          </button>
        </div>
      ) : onRight ? (
        <p className="flex items-center gap-2">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-low" />
          {fill(s.onRight, values)}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <p>{fill(s.walletOn, { network: walletChain === undefined ? "—" : networkName(walletChain, s) })}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {switchButton(false)}
            <span className="text-xs text-muted-foreground">{s.switchHint}</span>
          </div>
        </div>
      )}
      {resultLine}

      {/* 2. Test coins */}
      {address && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {balance.status === "done" ? (
            <span>
              {fill(s.balance, { amount: amount(balance.raw), symbol: chain.symbol })}{" "}
              {need !== null && (
                <span className="text-muted-foreground">
                  {fill(s.needs[action], { amount: amount(need), symbol: chain.symbol })}
                </span>
              )}
            </span>
          ) : balance.status === "error" ? (
            <span className="text-high">{s.balanceError}</span>
          ) : (
            <span role="status" className="flex items-center gap-2 text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              {s.checking}
            </span>
          )}
          {(balance.status === "done" || balance.status === "error") && (
            <button
              type="button"
              onClick={() => setTick((n) => n + 1)}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
              {s.recheck}
            </button>
          )}
        </div>
      )}
      {funds === "low" && <p className="font-medium text-high">{fill(s.low, { symbol: chain.symbol })}</p>}

      {/* 3. Faucets */}
      {showFaucets && faucets.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="font-medium">{fill(s.faucetsTitle, { symbol: chain.symbol })}</span>
          <ul className="flex flex-wrap gap-2">
            {faucets.map((f) => (
              <li key={f.url} className="flex flex-col items-start gap-0.5">
                <a
                  href={f.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                >
                  {f.name}
                  <ExternalLink aria-hidden="true" className="size-3.5 rtl:-scale-x-100" />
                  <span className="sr-only">{s.newTab}</span>
                </a>
                {f.needs === "mainnet-balance" && (
                  <span className="text-xs text-muted-foreground">{s.mainnetBalance}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{s.faucetNote}</p>
        </div>
      )}
    </section>
  );
}
