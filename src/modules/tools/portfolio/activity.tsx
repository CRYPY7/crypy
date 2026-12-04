"use client";

import { ArrowDown, ArrowLeftRight, ArrowUp, Download, RefreshCw, Search, TriangleAlert } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type enMessages from "@/../messages/en.json";
import { ChainIcon } from "@/components/chain-icon";
import { csvCell } from "@/lib/activity/evaluate";
import type { ChainActivity, Transfer } from "@/lib/activity/types";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { formatUsd } from "@/lib/format/money";
import { usePlan } from "@/lib/plans/use-plan";
import { type FeedItem, type WalletFeed, addOlderPage, mergeFeeds } from "@/lib/portfolio/activity";
import { cn } from "@/lib/utils";
import {
  SuspicionBadge,
  SuspiciousCard,
  type SuspiciousStrings,
  suspicionText,
  useHideSuspicious,
} from "@/components/entity/suspicious-parts";
import { useBook } from "../address-book/store";
import { Panel, fill } from "../shared/ui";

export type PortfolioActivityStrings = (typeof enMessages)["utilities"]["portfolioActivity"];

type Dir = "all" | "in" | "out" | "between";
type WalletState = { status: "ok"; feed: WalletFeed } | { status: "error" };

/** Wallets read at once (the Activity API is rate-limited per visitor). */
const PARALLEL = 3;

interface ActivityAnswer {
  owner: string;
  chains: ChainActivity[];
  transfers: Transfer[];
  hiddenTokens: string[];
  next: string | null;
}

async function readActivity(address: string, cursor?: string): Promise<ActivityAnswer | null> {
  try {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const response = await fetch(`/api/v1/address/${address}/activity${query}`, { cache: "no-store" });
    const json = (await response.json()) as { ok: boolean; data?: ActivityAnswer };
    return json.ok && json.data ? json.data : null;
  } catch {
    return null;
  }
}

/** Runs tasks a few at a time and reports progress. */
async function inTurns<T>(items: readonly T[], run: (item: T) => Promise<void>, progress: () => void) {
  let index = 0;
  const worker = async () => {
    while (index < items.length) {
      const item = items[index++]!;
      await run(item);
      progress();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
}

/**
 * Portfolio activity: one feed for every saved wallet on every network (lib/portfolio/activity.ts). Nothing is read
 * until the visitor asks; the wallet list stays in this browser, and each wallet is read through the same Activity API
 * as its own page.
 */
export function PortfolioActivity({
  s,
  suspicious: ss,
  wallets,
  locale,
  chainNames,
  addressPrefix,
  txPrefix,
  proHref,
}: {
  s: PortfolioActivityStrings;
  /** entity.suspicious strings (F-051). */
  suspicious: SuspiciousStrings;
  wallets: { address: string; label: string }[];
  locale: string;
  chainNames: Record<string, string>;
  addressPrefix: string;
  txPrefix: string;
  proHref: string;
}) {
  const plan = usePlan();
  const [states, setStates] = useState<Record<string, WalletState> | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [older, setOlder] = useState<{ pages: number; busy: boolean; failed: boolean }>({
    pages: 0,
    busy: false,
    failed: false,
  });
  const [walletFilter, setWalletFilter] = useState("all");
  const [chainFilter, setChainFilter] = useState("all");
  const [dir, setDir] = useState<Dir>("all");
  const [hideSpam, setHideSpam] = useState(true);
  const [hideSuspicious, setHideSuspicious] = useHideSuspicious();
  const book = useBook();
  const [query, setQuery] = useState("");
  const run = useRef(0);

  const labelOf = (address: string) =>
    wallets.find((w) => w.address.toLowerCase() === address.toLowerCase())?.label || shortenId(address);

  const load = async (addresses: string[]) => {
    const id = ++run.current;
    setProgress({ done: 0, total: addresses.length });
    const found: Record<string, WalletState> = {};
    await inTurns(
      addresses,
      async (address) => {
        const answer = await readActivity(address);
        found[address.toLowerCase()] = answer
          ? {
              status: "ok",
              feed: { address, transfers: answer.transfers, chains: answer.chains, hiddenTokens: answer.hiddenTokens },
            }
          : { status: "error" };
      },
      () => {
        if (id === run.current) setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      },
    );
    if (id !== run.current) return;
    setStates((prev) => ({ ...(prev ?? {}), ...found }));
    setProgress(null);
  };

  const start = () => {
    setOlder({ pages: 0, busy: false, failed: false });
    setStates(null);
    void load(wallets.map((w) => w.address));
  };

  const feeds = useMemo(
    () =>
      wallets.flatMap((w) => {
        const st = states?.[w.address.toLowerCase()];
        return st?.status === "ok" ? [st.feed] : [];
      }),
    [states, wallets],
  );
  const failed = wallets.filter((w) => states?.[w.address.toLowerCase()]?.status === "error");
  const bookAddresses = useMemo(() => book.entries.filter((e) => e.family === "evm").map((e) => e.address), [book]);
  const merged = useMemo(() => mergeFeeds(feeds, { book: bookAddresses }), [feeds, bookAddresses]);

  const loadOlder = async () => {
    if (older.busy || older.pages >= plan.limits.activityOlderPages) return;
    setOlder((o) => ({ ...o, busy: true, failed: false }));
    const byWallet = new Map<string, { chain: string; next: number }[]>();
    for (const m of merged.more) byWallet.set(m.wallet, [...(byWallet.get(m.wallet) ?? []), m]);
    const updates: Record<string, WalletState> = {};
    let anyFailed = false;
    await inTurns(
      [...byWallet.entries()],
      async ([wallet, list]) => {
        const st = states?.[wallet];
        if (st?.status !== "ok") return;
        const answer = await readActivity(st.feed.address, list.map((m) => `${m.chain}:${m.next}`).join(","));
        if (!answer) {
          anyFailed = true;
          return;
        }
        updates[wallet] = {
          status: "ok",
          feed: addOlderPage(
            st.feed,
            answer,
            list.map((m) => m.chain),
          ),
        };
      },
      () => {},
    );
    setStates((prev) => ({ ...(prev ?? {}), ...updates }));
    setOlder((o) => ({ pages: o.pages + (Object.keys(updates).length ? 1 : 0), busy: false, failed: anyFailed }));
  };

  const shown = merged.items.filter((t) => {
    if (hideSpam && t.spam && !t.suspicion) return false;
    if (hideSuspicious && t.suspicion?.attempt) return false;
    if (walletFilter !== "all" && t.wallet !== walletFilter && t.between !== walletFilter) return false;
    if (chainFilter !== "all" && t.chain !== chainFilter) return false;
    if (dir === "between" && !t.between) return false;
    if ((dir === "in" || dir === "out") && (t.between || (t.direction !== dir && t.direction !== "self"))) return false;
    if (query) {
      const q = query.trim().toLowerCase();
      if (![t.hash, t.from, t.to, t.asset.symbol, t.asset.address ?? ""].some((v) => v.toLowerCase().includes(q)))
        return false;
    }
    return true;
  });
  const spamCount = merged.items.filter((t) => t.spam && !t.suspicion).length;
  const attemptCount = merged.items.filter((t) => t.suspicion?.attempt).length;
  const chainsSeen = [...new Set(feeds.flatMap((f) => f.chains.map((c) => c.chain)))];
  const recentOnly = chainsSeen.filter((c) =>
    feeds.some((f) => f.chains.find((x) => x.chain === c)?.source === "recent"),
  );
  const unavailable = chainsSeen.filter((c) =>
    feeds.some((f) => f.chains.find((x) => x.chain === c)?.source === "unavailable"),
  );
  const names = (keys: string[]) => keys.map((k) => chainNames[k] ?? k).join(", ");
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const number = new Intl.NumberFormat(locale);

  const exportCsv = () => {
    const header = [
      "time_utc",
      "wallet",
      "wallet_label",
      "chain",
      "direction",
      "type",
      "asset",
      "asset_contract",
      "token_id",
      "amount",
      "from",
      "to",
      "value_now_usd",
      "between_own_wallets",
      "tx_hash",
    ];
    const lines = shown.map((t) =>
      [
        t.time ? new Date(t.time * 1000).toISOString() : "",
        t.wallet,
        labelOf(t.wallet),
        t.chain,
        t.between ? "between" : t.direction,
        t.kind,
        t.asset.symbol,
        t.asset.address ?? "",
        t.asset.tokenId ?? "",
        t.amount !== null && t.asset.decimals !== null
          ? formatAmount(t.amount, t.asset.decimals, "en", 18).replace(/,/g, "")
          : "",
        t.from,
        t.to,
        t.valueNowUsd !== null ? t.valueNowUsd.toFixed(2) : "",
        t.between ? "yes" : "no",
        t.hash,
      ]
        .map((v) => csvCell(String(v)))
        .join(","),
    );
    const blob = new Blob([`﻿${[header.join(","), ...lines].join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "crypy-portfolio-activity.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const what = (t: FeedItem) => {
    const amount =
      t.kind === "nft"
        ? `${t.asset.symbol}${t.asset.tokenId ? ` #${shortenId(t.asset.tokenId, 6, 4)}` : ""}`
        : `${t.amount !== null && t.asset.decimals !== null ? formatAmount(t.amount, t.asset.decimals, locale, 4) : "?"} ${t.asset.symbol}`;
    return amount;
  };

  return (
    <Panel className="flex flex-col gap-4" data-testid="portfolio-activity">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold">{s.title}</h2>
          <p className="text-sm text-muted-foreground">{s.intro}</p>
        </div>
        {states === null && !progress ? (
          <button type="button" onClick={start} className={primary} data-testid="activity-start">
            {s.start}
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {plan.limits.activityExport ? (
              <button type="button" onClick={exportCsv} disabled={shown.length === 0} className={secondary}>
                <Download className="size-4" aria-hidden="true" />
                {s.exportCsv}
              </button>
            ) : (
              <a href={proHref} className={secondary}>
                <Download className="size-4" aria-hidden="true" />
                {s.exportCsvPro}
              </a>
            )}
            <button type="button" onClick={start} disabled={!!progress} className={secondary}>
              <RefreshCw className={cn("size-4", progress && "animate-spin")} aria-hidden="true" />
              {s.refresh}
            </button>
          </div>
        )}
      </div>

      {progress && (
        <p role="status" className="text-sm text-muted-foreground" data-testid="activity-progress">
          {fill(s.loading, { done: Math.min(progress.done + 1, progress.total), total: progress.total })}
        </p>
      )}

      {failed.length > 0 && !progress && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-critical">
          {fill(s.failed, {
            count: failed.length,
            names: failed.map((w) => w.label || shortenId(w.address)).join(", "),
          })}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => void load(failed.map((w) => w.address))}
          >
            {s.retry}
          </button>
        </p>
      )}

      {states !== null && !progress && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [s.statTransfers, number.format(merged.items.length)],
              [s.statWallets, number.format(feeds.length)],
              [s.statBetween, number.format(merged.items.filter((t) => t.between).length)],
              [s.statSince, merged.cutoff === null ? s.statAll : dateTime.format(new Date(merged.cutoff * 1000))],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div role="group" aria-label={s.title} className="flex flex-wrap items-center gap-2">
            <select
              value={walletFilter}
              onChange={(e) => setWalletFilter(e.target.value)}
              aria-label={s.allWallets}
              className={select}
            >
              <option value="all">{s.allWallets}</option>
              {wallets.map((w) => (
                <option key={w.address} value={w.address.toLowerCase()}>
                  {w.label || shortenId(w.address)}
                </option>
              ))}
            </select>
            <select
              value={chainFilter}
              onChange={(e) => setChainFilter(e.target.value)}
              aria-label={s.allNetworks}
              className={select}
            >
              <option value="all">{s.allNetworks}</option>
              {chainsSeen.map((c) => (
                <option key={c} value={c}>
                  {chainNames[c] ?? c}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["all", s.dirAll],
                  ["in", s.dirIn],
                  ["out", s.dirOut],
                  ["between", s.dirBetween],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={dir === value}
                  onClick={() => setDir(value)}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-xs font-medium",
                    dir === value ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="relative min-w-0 flex-1 basis-56">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={s.search}
                aria-label={s.search}
                spellCheck={false}
                className={cn(select, "w-full ps-8")}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={hideSpam} onChange={(e) => setHideSpam(e.target.checked)} />
              {fill(s.hideSpam, { count: spamCount })}
            </label>
            {attemptCount > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={hideSuspicious}
                  onChange={(e) => setHideSuspicious(e.target.checked)}
                  data-testid="hide-suspicious"
                />
                {fill(ss.hide!, { count: attemptCount })}
              </label>
            )}
          </div>

          <SuspiciousCard items={merged.items} s={ss} more={merged.more.length > 0} />

          {merged.items.length === 0 && merged.heldBack === 0 ? (
            <p className="text-sm text-muted-foreground">{s.noTransfers}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.empty}</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border">
              {shown.map((t) => {
                const Icon = t.between ? ArrowLeftRight : t.direction === "in" ? ArrowDown : ArrowUp;
                const headline = t.between
                  ? s.moved
                  : t.direction === "in"
                    ? s.received
                    : t.direction === "out"
                      ? s.sent
                      : s.self;
                const other = t.direction === "in" ? t.from : t.to;
                return (
                  <li
                    key={`${t.wallet}:${t.chain}:${t.id}`}
                    className="flex flex-col gap-1 px-3 py-2.5"
                    data-testid="activity-row"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          t.between ? "text-primary" : t.direction === "in" ? "text-low" : "text-muted-foreground",
                        )}
                        aria-hidden="true"
                      />
                      <span className="font-medium">{fill(headline, { what: what(t) })}</span>
                      {t.valueNowUsd !== null && t.valueNowUsd >= 0.01 && (
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {formatUsd(t.valueNowUsd, locale)}
                        </span>
                      )}
                      {t.suspicion && <SuspicionBadge suspicion={t.suspicion} s={ss} />}
                      {t.spam && !t.suspicion && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{s.spam}</span>
                      )}
                      <span className="ms-auto flex items-center gap-2 text-xs text-muted-foreground">
                        <ChainIcon chain={t.chain} size={14} />
                        {t.time ? dateTime.format(new Date(t.time * 1000)) : ""}
                        <a href={`${txPrefix}${t.hash}?chain=${t.chain}`} className="text-primary hover:underline">
                          {s.viewTx}
                        </a>
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t.between ? (
                        <>
                          <a href={`${addressPrefix}${t.from}`} className="hover:underline">
                            {labelOf(t.from)}
                          </a>{" "}
                          →{" "}
                          <a href={`${addressPrefix}${t.to}`} className="hover:underline">
                            {labelOf(t.to)}
                          </a>
                        </>
                      ) : (
                        <>
                          <a href={`${addressPrefix}${t.wallet}`} className="font-medium hover:underline">
                            {labelOf(t.wallet)}
                          </a>{" "}
                          · {t.direction === "in" ? s.from : s.to}{" "}
                          <a href={`${addressPrefix}${other}`} className="technical hover:underline" dir="ltr">
                            {shortenId(other)}
                          </a>
                          {t.internal ? ` · ${s.internal}` : ""}
                        </>
                      )}
                    </p>
                    {t.suspicion && (
                      <p
                        className={cn(
                          "flex items-start gap-1.5 text-xs",
                          t.suspicion.attempt ? "text-high" : "text-critical",
                        )}
                      >
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        {suspicionText(t, ss)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            {merged.heldBack > 0 && <p>{fill(s.heldBack, { count: number.format(merged.heldBack) })}</p>}
            {merged.more.length > 0 ? (
              older.pages < plan.limits.activityOlderPages ? (
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={older.busy}
                  className={cn(secondary, "self-start")}
                  data-testid="activity-older"
                >
                  {older.busy ? s.loadingOlder : s.loadOlder}
                </button>
              ) : (
                <a href={proHref} className="font-semibold text-primary hover:underline">
                  {s.olderLimit}
                </a>
              )
            ) : (
              feeds.length > 0 && <p>{s.allRead}</p>
            )}
            {older.failed && <p className="text-critical">{s.olderFailed}</p>}
            {recentOnly.length > 0 && <p>{fill(s.recentOnly, { chains: names(recentOnly) })}</p>}
            {unavailable.length > 0 && <p>{fill(s.unavailable, { chains: names(unavailable) })}</p>}
            <p>{s.values}</p>
          </div>
        </>
      )}
    </Panel>
  );
}

const primary =
  "inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const secondary =
  "inline-flex h-9 items-center gap-2 rounded-xl border border-border px-3 text-sm font-medium hover:bg-muted disabled:opacity-50";
const select = "rounded-lg border border-input bg-card px-2.5 py-1.5 text-sm";
