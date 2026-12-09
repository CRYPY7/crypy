"use client";

import { CircleAlert, ExternalLink, Loader2, PlusCircle, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CopyButton } from "@/components/entity/copy-button";
import { type RpcHealth, bestRpc, canAdd } from "@/lib/chainlist/health";
import { cn } from "@/lib/utils";
import type { AddToWalletStrings } from "@/wallets/add-to-wallet";
import { type WalletAddOutcome, addNetworkVia, injectedRequest } from "@/wallets/evm/wallet-add";
import { useWallet } from "@/wallets/wallet-root";
import type { AddNetworkStrings, ShownChain } from "./shared";

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** All nodes to show and check, CRYPY's first, without repeats (at most 10: the check's limit). */
export function nodesOf(chain: ShownChain): { url: string; own: boolean }[] {
  const own = chain.ownRpcs.map((url) => url.replace(/\/$/, ""));
  return [
    ...own.map((url) => ({ url, own: true })),
    ...chain.rpcs.filter((url) => !own.includes(url)).map((url) => ({ url, own: false })),
  ].slice(0, 10);
}

/** "5 min", "3 hr", "2 days" in the page's language. */
function age(seconds: number): string {
  const [value, unit] =
    seconds < 3600
      ? [Math.max(1, Math.round(seconds / 60)), "minute"]
      : seconds < 172_800
        ? [Math.round(seconds / 3600), "hour"]
        : [Math.round(seconds / 86_400), "day"];
  return new Intl.NumberFormat(document.documentElement.lang || "en", {
    style: "unit",
    unit,
    unitDisplay: "short",
  }).format(value);
}

/**
 * One network's details (task 7): its nodes checked from CRYPY's server (chain ID must match; speed and latest block
 * shown), the person picks one (the fastest working one is picked for them), then "Add to wallet" asks the wallet to
 * add it with that node. A node answering for another chain can never be added. Nothing is signed or sent.
 */
export function ChainDetails({
  chain,
  s,
  add,
  copy,
}: {
  chain: ShownChain;
  s: AddNetworkStrings;
  add: AddToWalletStrings;
  copy: { copy: string; copied: string };
}) {
  const nodes = useMemo(() => nodesOf(chain), [chain]);
  const [health, setHealth] = useState<Map<string, RpcHealth> | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: "ok" | "warn" } | null>(null);
  const { state, actions, openWallet } = useWallet();

  const check = useCallback(async () => {
    setHealth(null);
    setFailed(false);
    try {
      const response = await fetch("/api/v1/rpc-health", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chainId: chain.id, rpcs: nodes.map((n) => n.url) }),
      });
      const body = (await response.json()) as { ok: boolean; data?: { results: Record<string, RpcHealth> } };
      if (!body.ok || !body.data) throw new Error("check failed");
      const results = new Map(Object.entries(body.data.results));
      setHealth(results);
      setPicked((current) => (current && canAdd(results.get(current)) ? current : bestRpc(results)));
    } catch {
      setFailed(true);
    }
  }, [chain.id, nodes]);

  useEffect(() => {
    // Runs when the details open (a read: nothing is added until the button is pressed).
    const timer = setTimeout(() => void check(), 0);
    return () => clearTimeout(timer);
  }, [check]);

  const pickedHealth = picked ? health?.get(picked) : undefined;
  const allowed = canAdd(pickedHealth);
  const explorer = chain.explorers[0]!;

  const run = async () => {
    if (!picked || !allowed) return;
    setBusy(true);
    setResult(null);
    const addable = {
      evmChainId: chain.id,
      name: chain.name,
      nativeSymbol: chain.currency.symbol,
      nativeName: chain.currency.name,
      nativeDecimals: chain.currency.decimals,
      explorer: { name: explorer.name, url: explorer.url },
      publicRpcUrls: [picked],
    };
    try {
      let outcome: WalletAddOutcome | null = null;
      if (state.status === "connected" && actions) outcome = await actions.addNetwork(chain.id, addable);
      const injected = outcome ? null : injectedRequest();
      if (!outcome && injected) outcome = await addNetworkVia(injected, addable);
      if (!outcome) {
        setResult({ text: add.connectFirst, tone: "warn" });
        openWallet();
        return;
      }
      const values = { chain: chain.name };
      const text =
        outcome.status === "added"
          ? fill(add.networkAdded, values)
          : outcome.status === "already"
            ? fill(add.networkAlready, values)
            : add[outcome.status];
      setResult({ text, tone: outcome.status === "added" || outcome.status === "already" ? "ok" : "warn" });
    } catch {
      setResult({ text: add.failed, tone: "warn" });
    } finally {
      setBusy(false);
    }
  };

  const healthText = (h: RpcHealth | undefined) => {
    if (!h) return s.health.checking!;
    if (h.status === "down") return s.health.down!;
    if (h.status === "mismatch") return fill(s.health.mismatch!, { id: h.answeredChainId });
    if (h.status === "stale" && h.blockAgeSec !== null) return fill(s.health.stale!, { age: age(h.blockAgeSec) });
    return fill(h.status === "slow" ? s.health.slow! : s.health.ok!, { ms: h.latencyMs });
  };
  const tone = (h: RpcHealth | undefined) =>
    !h
      ? "bg-muted-foreground"
      : h.status === "ok"
        ? "bg-low"
        : h.status === "slow" || h.status === "stale"
          ? "bg-medium"
          : "bg-critical";

  const facts: [string, string][] = [
    [s.networkName!, chain.name],
    [s.chainId!, String(chain.id)],
    [s.chainIdHex!, `0x${chain.id.toString(16)}`],
    [s.symbol!, chain.currency.symbol],
    [s.currencyName!, chain.currency.name],
    [s.decimals!, String(chain.currency.decimals)],
  ];

  return (
    <div className="flex flex-col gap-4" data-testid="chain-details">
      <p
        className={cn(
          "flex items-start gap-2 rounded-xl border p-3 text-sm",
          chain.supported ? "border-border bg-muted/40" : "border-medium/40 bg-medium/8",
        )}
        data-testid="chain-coverage"
      >
        <CircleAlert
          className={cn("mt-0.5 size-4 shrink-0", chain.supported ? "text-muted-foreground" : "text-medium")}
          aria-hidden="true"
        />
        {chain.supported ? s.supportedNote : s.publicNote}
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <dl className="flex flex-col gap-2 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-center gap-2">
              <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
              <dd className="flex min-w-0 flex-1 items-center gap-2">
                <span dir="ltr" className="technical min-w-0 flex-1 truncate" title={value}>
                  {value}
                </span>
                <CopyButton value={value} label={copy.copy} copiedLabel={copy.copied} />
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-2 text-sm">
          <h3 className="font-semibold">{s.explorersTitle}</h3>
          <ul className="flex flex-col gap-2">
            {chain.explorers.map((e) => (
              <li key={e.url} className="flex items-center gap-2">
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="technical inline-flex min-w-0 flex-1 items-center gap-1 truncate text-primary hover:underline"
                  dir="ltr"
                >
                  {host(e.url)}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                </a>
                <CopyButton value={e.url} label={copy.copy} copiedLabel={copy.copied} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">{s.nodesTitle}</span>
          <button
            type="button"
            onClick={() => void check()}
            disabled={health === null && !failed}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {s.recheck}
          </button>
        </legend>
        <p className="text-xs text-muted-foreground">{s.nodesNote}</p>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border" data-testid="rpc-list">
          {nodes.map(({ url, own }) => {
            const h = health?.get(url);
            const usable = canAdd(h);
            return (
              <li
                key={url}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm"
                data-testid="rpc-row"
              >
                <label className="flex min-w-0 flex-1 basis-64 items-center gap-2">
                  <input
                    type="radio"
                    name={`rpc-${chain.id}`}
                    value={url}
                    checked={picked === url}
                    disabled={!usable}
                    onChange={() => setPicked(url)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span dir="ltr" className="technical min-w-0 truncate" title={url}>
                    {url}
                  </span>
                </label>
                <span className="text-xs text-muted-foreground">{own ? s.nodeSource.crypy : s.nodeSource.list}</span>
                <span className="flex items-center gap-1.5 text-xs tabular-nums" data-status={h?.status ?? "checking"}>
                  <span className={cn("size-2 rounded-full", tone(h))} aria-hidden="true" />
                  {healthText(h)}
                </span>
                <CopyButton value={url} label={copy.copy} copiedLabel={copy.copied} />
              </li>
            );
          })}
        </ul>
        {failed && <p className="text-sm text-muted-foreground">{s.checkFailed}</p>}
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy || !allowed}
          data-testid="add-network-button"
          className="inline-flex h-10 w-fit items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {busy || (health === null && !failed) ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <PlusCircle className="size-4" aria-hidden="true" />
          )}
          {busy ? add.working : fill(s.addButton!, { name: chain.name })}
        </button>
        {health !== null && !allowed && (
          <p className="text-sm text-muted-foreground" data-testid="add-blocked">
            {[...health.values()].some((h) => h.status === "mismatch") ? s.blockedMismatch : s.blockedNone}
          </p>
        )}
        <p
          aria-live="polite"
          className={cn("text-sm empty:hidden", result?.tone === "warn" ? "text-high" : "text-low")}
          data-testid="add-to-wallet-result"
        >
          {result?.text ?? ""}
        </p>
        {chain.id === 1 && <p className="text-xs text-muted-foreground">{s.builtIn}</p>}
      </div>
    </div>
  );
}
