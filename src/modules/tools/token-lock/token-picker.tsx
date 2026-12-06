"use client";

import { Check, Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { shortenId } from "@/lib/format/amount";
import { cn } from "@/lib/utils";
import { fill, inputClass } from "../shared/ui";
import { sharePercent, tokenAmount } from "./format";
import type { LockCreateStrings } from "./strings";

/** One token the picker offers (server/token-lock/candidates.ts). */
interface Candidate {
  token: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string;
  balance: string;
  kind: "token" | "lp";
  crypy: boolean;
  lp: { symbol0: string; symbol1: string; exchange: string | null } | null;
  pairOf: string | null;
  locked: string | null;
  from: ("crypy" | "lp" | "wallet")[];
}

export type PickerTab = "crypy" | "lp" | "wallet" | "paste";
type WalletList = "skipped" | "ok" | "testnet" | "limit" | "unavailable";
type Load =
  | { status: "idle" | "loading" | "error" }
  | { status: "done"; items: Candidate[]; list: WalletList; withWallet: boolean };

const TABS: readonly PickerTab[] = ["crypy", "lp", "wallet", "paste"];

/**
 * The lock form's token picker: the wallet's CRYPY tokens, its liquidity-pool tokens, its other tokens, or a pasted
 * address. Picking only fills the token field; the form then checks the token like a typed address. The wallet list
 * (and the pools of its other tokens) is read only when its tab or the LP tab is opened, since it counts as a deep check.
 */
export function TokenPicker({
  chain,
  wallet,
  tab,
  onTab,
  selected,
  onPick,
  onConnect,
  strings: s,
  locale,
  children,
}: {
  chain: string;
  wallet: string | undefined;
  tab: PickerTab;
  onTab: (tab: PickerTab) => void;
  selected: string;
  onPick: (token: string) => void;
  onConnect: () => void;
  strings: LockCreateStrings["picker"];
  locale: string;
  /** The paste field (shown on the "Paste address" tab). */
  children: React.ReactNode;
}) {
  const needWallet = tab === "lp" || tab === "wallet";
  const [query, setQuery] = useState("");
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  // Once the wallet list was asked for, keep it for this wallet and network.
  const [wantWallet, setWantWallet] = useState(false);
  // Another network or wallet: start over (no list from the old one on screen, and the lighter list unless asked).
  const scope = `${chain}|${wallet ?? ""}`;
  const [scopeFor, setScopeFor] = useState(scope);
  const sameScope = scope === scopeFor;
  if (!sameScope) {
    setScopeFor(scope);
    if (wantWallet && !needWallet) setWantWallet(false);
  }
  const withWallet = wantWallet || needWallet;
  const key = tab !== "paste" && wallet ? `${chain}|${wallet}|${withWallet ? "w" : ""}|${retry}` : "";
  const [loadedFor, setLoadedFor] = useState("");
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (key)
      setLoad((prev) =>
        sameScope && prev.status === "done" && prev.withWallet === withWallet ? prev : { status: "loading" },
      );
    if (needWallet && !wantWallet) setWantWallet(true);
  }
  useEffect(() => {
    if (!key) return;
    const [c, w, list] = key.split("|");
    let active = true;
    const q = new URLSearchParams({ chain: c!, wallet: w!, ...(list ? { list: "wallet" } : {}) });
    void fetch(`/api/v1/token-lock/candidates?${q}`)
      .then((r) => r.json() as Promise<{ ok: boolean; data?: { items: Candidate[]; list: WalletList } }>)
      .then(
        (body) =>
          active &&
          setLoad(
            body.ok && body.data ? { status: "done", ...body.data, withWallet: Boolean(list) } : { status: "error" },
          ),
        () => active && setLoad({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [key]);

  const items = load.status === "done" ? load.items : [];
  const inTab = items.filter((c) =>
    tab === "crypy"
      ? c.from.includes("crypy")
      : tab === "lp"
        ? c.kind === "lp"
        : c.from.includes("wallet") && c.kind === "token",
  );
  const q = query.trim().toLowerCase();
  const shown = q
    ? inTab.filter((c) =>
        [c.name, c.symbol, c.token, c.lp?.symbol0 ?? "", c.lp?.symbol1 ?? ""].some((v) => v.toLowerCase().includes(q)),
      )
    : inTab;
  const listNote =
    load.status === "done" && needWallet && load.list !== "ok" && load.list !== "skipped"
      ? load.list === "testnet"
        ? s.walletTestnet
        : load.list === "limit"
          ? s.walletLimit
          : s.walletUnavailable
      : null;

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={s.label} className="flex flex-wrap gap-1 rounded-lg border border-border p-1">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => onTab(t)}
            className={cn(
              "h-9 grow rounded-md px-3 text-sm",
              tab === t ? "bg-primary/12 font-semibold text-primary" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {s.tabs[t]}
          </button>
        ))}
      </div>

      {tab === "paste" ? (
        children
      ) : !wallet ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm">
          <span className="flex-1">{s.connect}</span>
          <button type="button" onClick={onConnect} className={buttonVariants({ size: "sm" })}>
            {s.connectButton}
          </button>
        </div>
      ) : (
        <>
          <label className="relative block">
            <span className="sr-only">{s.search}</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={s.search}
              autoComplete="off"
              className={cn(inputClass, "ps-9")}
            />
          </label>
          {load.status === "loading" || load.status === "idle" ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              {s.loading}
            </p>
          ) : load.status === "error" ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
              <span>{s.error}</span>
              <button
                type="button"
                onClick={() => setRetry((n) => n + 1)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {s.retry}
              </button>
            </div>
          ) : (
            <>
              {listNote && <p className="text-sm text-muted-foreground">{listNote}</p>}
              {shown.length === 0 ? (
                <p className="rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                  {q ? s.noMatch : s.empty[tab]}{" "}
                  <button
                    type="button"
                    onClick={() => onTab("paste")}
                    className="font-medium text-primary hover:underline"
                  >
                    {s.pasteInstead}
                  </button>
                </p>
              ) : (
                <ul aria-label={s.tabs[tab]} className="flex max-h-72 flex-col gap-2 overflow-y-auto">
                  {shown.map((c) => (
                    <li key={c.token}>
                      <Row
                        c={c}
                        selected={selected.toLowerCase() === c.token.toLowerCase()}
                        onPick={onPick}
                        s={s}
                        locale={locale}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {tab === "lp" && <p className="text-xs text-muted-foreground">{s.lpHint}</p>}
            </>
          )}
        </>
      )}
    </div>
  );
}

function Row({
  c,
  selected,
  onPick,
  s,
  locale,
}: {
  c: Candidate;
  selected: boolean;
  onPick: (token: string) => void;
  s: LockCreateStrings["picker"];
  locale: string;
}) {
  const title = c.lp
    ? c.lp.exchange
      ? fill(s.lpName, { pair: `${c.lp.symbol0}/${c.lp.symbol1}`, exchange: c.lp.exchange })
      : fill(s.lpNameNoExchange, { pair: `${c.lp.symbol0}/${c.lp.symbol1}` })
    : c.name || s.unnamed;
  const locked = c.locked && BigInt(c.locked) > 0n ? sharePercent(BigInt(c.locked), BigInt(c.totalSupply), locale) : "";
  const empty = BigInt(c.balance) === 0n;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onPick(c.token)}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl border p-3 text-start text-sm",
        selected ? "border-primary bg-primary/8" : "border-border hover:bg-muted",
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/12 font-bold text-primary"
      >
        {selected ? <Check className="size-4" /> : (c.lp ? c.lp.symbol0 : c.symbol || "?").slice(0, 1)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          <bdi className="truncate">{title}</bdi>
          {!c.lp && c.symbol && <span className="technical font-normal text-muted-foreground">{c.symbol}</span>}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
            {c.kind === "lp" ? s.chipLp : s.chipToken}
          </span>
          {c.crypy && (
            <span className="rounded-full bg-primary/12 px-2 py-0.5 text-xs font-medium text-primary">
              {s.chipCrypy}
            </span>
          )}
        </span>
        <span className="technical block text-xs text-muted-foreground">{shortenId(c.token, 8, 6)}</span>
        {locked && <span className="block text-xs text-low">{fill(s.locked, { percent: locked })}</span>}
      </span>
      <span className="text-end">
        <span className="block text-xs text-muted-foreground">{s.balance}</span>
        <span className={cn("technical block font-semibold", empty && "text-muted-foreground")}>
          {tokenAmount(c.balance, c.decimals, locale)}
        </span>
      </span>
    </button>
  );
}
