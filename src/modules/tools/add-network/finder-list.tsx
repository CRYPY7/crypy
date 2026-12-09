"use client";

import { ChevronDown, Search, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChainEntry } from "@/lib/chainlist/build";
import { CHAIN_FILTERS, type ChainFilter, chainLinkParams, searchChains } from "@/lib/chainlist/search";
import { cn } from "@/lib/utils";
import type { AddToWalletStrings } from "@/wallets/add-to-wallet";
import { useWallet } from "@/wallets/wallet-root";
import { ChainDetails } from "./chain-details";
import { type AddNetworkStrings, ChainMark, type SupportedNetwork, shownChain } from "./shared";

export interface FinderProps {
  s: AddNetworkStrings;
  add: AddToWalletStrings;
  copy: { copy: string; copied: string };
  supported: SupportedNetwork[];
  /** The bundled list's date: part of its address, so a refreshed list isn't served from an old cache. */
  listDate: string;
  locale: string;
}

const PAGE = 50;

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));

/**
 * Add Network's finder (task 7): every EVM network in the bundled public list, searchable by name, coin or chain ID,
 * with filters, a page of 50 at a time, and each network's details (checked nodes, Add to wallet) opening in place.
 * ?search= fills the search and ?chain=56 opens that network: neither adds anything.
 */
export default function FinderList({ s, add, copy, supported, listDate, locale }: FinderProps) {
  const [list, setList] = useState<ChainEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Rendered in the browser only (finder.tsx), so the address bar can be read straight away.
  const [text, setText] = useState(() => chainLinkParams(window.location.search).text);
  const [filter, setFilter] = useState<ChainFilter>("all");
  const [testnets, setTestnets] = useState(false);
  const [open, setOpen] = useState<number | null>(() => chainLinkParams(window.location.search).chain);
  const [shown, setShown] = useState(PAGE);
  const { state } = useWallet();
  const supportedById = useMemo(() => new Map(supported.map((n) => [n.id, n])), [supported]);
  const supportedIds = useMemo(() => new Set(supported.map((n) => n.id)), [supported]);
  const keyOf = (id: number) => supportedById.get(id)?.key;
  const opened = useRef(false);
  const byIdRef = useRef(supportedById);

  useEffect(() => {
    let live = true;
    fetch(`/data/evm-chains.json?v=${encodeURIComponent(listDate)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: { chains: ChainEntry[] }) => {
        // CRYPY's networks go by the site's names ("Optimism", not "OP Mainnet"), in the search too.
        if (live)
          setList(
            body.chains.map((c) => (byIdRef.current.has(c.id) ? { ...c, name: byIdRef.current.get(c.id)!.name } : c)),
          );
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [listDate, attempt]);

  // A shared ?chain= link: scroll to that network once the list is in.
  useEffect(() => {
    if (!list || open === null || opened.current) return;
    opened.current = true;
    document.getElementById(`chain-${open}`)?.scrollIntoView({ block: "start" });
  }, [list, open]);

  const results = useMemo(
    () => (list ? searchChains(list, { text, filter, testnets }, supportedIds) : []),
    [list, text, filter, testnets, supportedIds],
  );
  // A network opened from a link stays listed even when the search doesn't match it.
  const linked = open !== null && list && !results.some((c) => c.id === open) ? list.find((c) => c.id === open) : null;
  const rows = [...(linked ? [linked] : []), ...results.slice(0, shown)];

  const keepInAddress = (next: { search?: string; chain?: number | null }) => {
    try {
      const url = new URL(window.location.href);
      if (next.search !== undefined) {
        if (next.search) url.searchParams.set("search", next.search);
        else url.searchParams.delete("search");
      }
      if (next.chain !== undefined) {
        if (next.chain) url.searchParams.set("chain", String(next.chain));
        else url.searchParams.delete("chain");
      }
      window.history.replaceState(null, "", url);
    } catch {
      // History blocked: the page still works, without a shareable address.
    }
  };

  const toggle = (id: number) => {
    const next = open === id ? null : id;
    setOpen(next);
    keepInAddress({ chain: next });
  };

  const connectedId = state.status === "connected" ? state.chainId : undefined;
  const connectedName =
    connectedId === undefined
      ? null
      : (supportedById.get(connectedId)?.name ?? list?.find((c) => c.id === connectedId)?.name ?? null);

  return (
    <div className="flex flex-col gap-4" data-testid="network-finder">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5">
        <label className="relative block">
          <span className="sr-only">{s.searchLabel}</span>
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setShown(PAGE);
              keepInAddress({ search: e.target.value.trim() });
            }}
            placeholder={s.searchPlaceholder}
            className="h-11 w-full rounded-xl border border-input bg-background ps-9 pe-3 text-sm"
            autoComplete="off"
            spellCheck={false}
            data-testid="network-search"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={s.filtersLabel}>
          {CHAIN_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setShown(PAGE);
              }}
              className={cn(
                "h-8 rounded-full border px-3 text-sm",
                filter === f
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {s.filter[f]}
            </button>
          ))}
          <label className="ms-auto flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={testnets}
              onChange={(e) => setTestnets(e.target.checked)}
              className="size-4 accent-primary"
              data-testid="show-testnets"
            />
            {s.showTestnets}
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span aria-live="polite" data-testid="network-count">
            {list ? fill(s.count!, { count: new Intl.NumberFormat(locale).format(results.length) }) : s.loadingList}
          </span>
          <span className="flex items-center gap-1.5" data-testid="connected-to">
            <Wallet className="size-4" aria-hidden="true" />
            {connectedId === undefined
              ? s.notConnected
              : connectedName
                ? fill(s.connectedTo!, { name: connectedName })
                : fill(s.connectedUnknown!, { id: connectedId })}
          </span>
        </div>
      </div>

      {error && (
        <p className="text-sm text-muted-foreground">
          {s.listError}{" "}
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => {
              setError(false);
              setAttempt((n) => n + 1);
            }}
          >
            {s.retry}
          </button>
        </p>
      )}

      {list && rows.length === 0 && (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground" data-testid="network-empty">
          {fill(s.noResults!, { query: text.trim() })}
        </p>
      )}

      {rows.length > 0 && (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border bg-card" data-testid="network-list">
          {rows.map((entry) => {
            const chain = shownChain(entry, supportedById);
            const expanded = open === chain.id;
            return (
              <li key={chain.id} id={`chain-${chain.id}`} data-testid="network-row" data-chain={chain.id}>
                <div className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                  <button
                    type="button"
                    onClick={() => toggle(chain.id)}
                    aria-expanded={expanded}
                    aria-controls={`chain-panel-${chain.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  >
                    <ChainMark chain={chain} keyOf={keyOf} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{chain.name}</span>
                      <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          {s.chainId} {chain.id}
                        </span>
                        <span>· {chain.currency.symbol}</span>
                      </span>
                    </span>
                    <span className="hidden flex-wrap justify-end gap-1 sm:flex">
                      {chain.supported ? (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          {s.supportedBadge}
                        </span>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {s.publicBadge}
                        </span>
                      )}
                      {chain.l2 && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          {s.l2Badge}
                        </span>
                      )}
                      {chain.testnet && (
                        <span className="rounded-full bg-medium/14 px-2 py-0.5 text-xs text-medium">
                          {s.testnetBadge}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={cn("size-4 shrink-0 text-muted-foreground", expanded && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                  {!expanded && (
                    <button
                      type="button"
                      onClick={() => toggle(chain.id)}
                      className="h-8 shrink-0 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted"
                      aria-label={fill(s.addRowLabel!, { name: chain.name })}
                    >
                      {s.addRow}
                    </button>
                  )}
                </div>
                {expanded && (
                  <div id={`chain-panel-${chain.id}`} className="border-t border-border px-3 py-4 sm:px-4">
                    <ChainDetails chain={chain} s={s} add={add} copy={copy} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {results.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="h-10 w-fit self-center rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted"
        >
          {fill(s.showMore!, { count: Math.min(PAGE, results.length - shown) })}
        </button>
      )}
    </div>
  );
}
