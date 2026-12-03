"use client";

import { ArrowLeft, Download, Loader2, Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { usePlan } from "@/lib/plans/use-plan";
import { KEEP_RESULTS, type Schedule, SCHEDULES, scheduleAllowed, type Snapshot } from "@/lib/scan-lists/rules";
import { cn } from "@/lib/utils";
import {
  api,
  fill,
  type ListAssetView,
  type ListChain,
  type ListView,
  type ResultSummary,
  type ResultView,
  type ScanListStrings,
} from "./api";
import { lastLine, nextLine, when } from "./lists-manager";

const PAGE = 50;

interface Column {
  /** "native" or a lower-case token contract (per chain). */
  key: string;
  symbol: string;
}

/** Symbol and decimals of an asset on a chain (native coin, a list token, or an unknown contract). */
function assetInfo(
  chain: string,
  asset: string,
  chains: ListChain[],
  assets: ListAssetView[],
  s: ScanListStrings,
): { symbol: string; decimals: number | null } {
  if (asset === "native") return { symbol: chains.find((c) => c.key === chain)?.nativeSymbol ?? "", decimals: 18 };
  const known = assets.find((a) => a.chains[chain]?.address.toLowerCase() === asset);
  if (known) return { symbol: known.symbol, decimals: known.chains[chain]!.decimals };
  return { symbol: fill(s.unknownAsset, { address: shortenId(asset) }), decimals: null };
}

/** USD value of a raw amount with the scan's own price (null when there's none). */
function usdOf(raw: string, decimals: number | null, price: number | undefined): number | null {
  if (price === undefined || decimals === null) return null;
  return (Number(BigInt(raw)) / 10 ** decimals) * price;
}

/** Wallets holding something, per chain, with each asset's amount and the scan-time USD value. Pure. */
export function balanceRows(snapshot: Snapshot, addresses: string[]) {
  const rows: { index: number; address: string; chain: string; cells: (string | null)[] }[] = [];
  for (const [chain, c] of Object.entries(snapshot.chains))
    for (const [i, cells] of Object.entries(c.rows))
      if (cells.some((v) => v !== null && v !== "0"))
        rows.push({ index: Number(i), address: addresses[Number(i)] ?? "", chain, cells });
  return rows.sort((a, b) => a.index - b.index || a.chain.localeCompare(b.chain));
}

/** CSV with formula-looking cells neutralised. */
function csv(lines: string[][]): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return lines.map((l) => l.map(cell).join(",")).join("\r\n");
}

/** /account/lists/{id}: one saved list, its kept scans, what changed, and the balances of a scan. */
export function ScanListDetail({
  s,
  locale,
  id,
  chains,
  listsHref,
  scannerHref,
  addressPathPrefix,
  proHref,
}: {
  s: ScanListStrings;
  locale: string;
  id: string;
  chains: ListChain[];
  listsHref: string;
  scannerHref: string;
  addressPathPrefix: string;
  proHref: string;
}) {
  const plan = usePlan();
  const [list, setList] = useState<(ListView & { addresses: string[] }) | null>(null);
  const [results, setResults] = useState<ResultSummary[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [chosen, setChosen] = useState<string | null>(null);
  const [result, setResult] = useState<ResultView | null>(null);
  const [page, setPage] = useState(0);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [now, setNow] = useState(0);
  const number = new Intl.NumberFormat(locale);
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });

  const load = useCallback(async () => {
    const answer = await api<{ list: ListView & { addresses: string[] }; results: ResultSummary[] }>(
      `/api/v1/scan-lists/${id}`,
    );
    setNow(Date.now());
    if (!answer.ok)
      return setState(answer.code === "NOT_FOUND" || answer.code === "INVALID_INPUT" ? "missing" : "failed");
    setList(answer.data.list);
    setName(answer.data.list.name);
    setResults(answer.data.results);
    setChosen((c) => c ?? answer.data.results[0]?.id ?? null);
    setState("ready");
  }, [id]);

  useEffect(() => {
    if (!plan.loaded || !plan.signedIn) return;
    void load(); // eslint-disable-line react-hooks/set-state-in-effect -- reads the list once signed in
  }, [plan.loaded, plan.signedIn, load]);

  useEffect(() => {
    if (!chosen) return;
    let cancelled = false;
    void api<{ result: ResultView }>(`/api/v1/scan-lists/${id}/results/${chosen}`).then((answer) => {
      if (cancelled) return;
      setResult(answer.ok ? answer.data.result : null);
      setPage(0);
    });
    return () => {
      cancelled = true;
    };
  }, [chosen, id]);

  // While a scan runs or is due, look again every 20 seconds.
  useEffect(() => {
    if (!list || !(list.running || (list.nextRunAt && new Date(list.nextRunAt).getTime() <= now))) return;
    const timer = setTimeout(() => void load(), 20_000);
    return () => clearTimeout(timer);
  }, [list, now, load]);

  const balances = useMemo(() => (result && list ? balanceRows(result.snapshot, list.addresses) : []), [result, list]);

  if (!plan.loaded) return <p className="text-muted-foreground">{s.loading}</p>;
  if (!plan.signedIn) return <p className="rounded-xl border px-4 py-3">{s.signIn}</p>;
  if (state === "loading")
    return (
      <p className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {s.loading}
      </p>
    );
  if (state === "missing" || state === "failed" || !list)
    return (
      <p className="rounded-xl border px-4 py-3">
        {state === "missing" ? s.notFound : s.error}{" "}
        <a href={listsHref} className="font-semibold text-primary underline">
          {s.back}
        </a>
      </p>
    );

  const pro = plan.tier === "pro";
  const chainName = (key: string) => chains.find((c) => c.key === key)?.name ?? key;
  const button =
    "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:border-primary disabled:opacity-50";

  async function change(body: { name?: string; schedule?: Schedule; alerts?: boolean }) {
    const answer = await api<{ list?: ListView }>(`/api/v1/scan-lists/${id}`, { method: "PATCH", body });
    if (answer.ok && answer.data.list) {
      setList((l) => (l ? { ...l, ...answer.data.list! } : l));
      setNote(s.saved);
    } else setNote(s.error);
  }

  async function scanNow() {
    const answer = await api<{ queued?: boolean; refused?: string }>(`/api/v1/scan-lists/${id}/run`, {
      method: "POST",
    });
    if (!answer.ok) return setNote(s.error);
    const refused = answer.data.refused;
    setNote(
      refused === "too-soon"
        ? s.tooSoon
        : refused === "running"
          ? s.alreadyRunning
          : refused
            ? s.proOnly
            : s.scanQueued,
    );
    void load();
  }

  // Columns of the balances table: per chain, the native coin and that chain's tokens.
  const columnsOf = (chain: string): Column[] => {
    const snap = result?.snapshot.chains[chain];
    return [
      { key: "native", symbol: assetInfo(chain, "native", chains, list.assets, s).symbol },
      ...(snap?.tokens ?? []).map((t) => ({ key: t, symbol: assetInfo(chain, t, chains, list.assets, s).symbol })),
    ];
  };
  const amountText = (chain: string, asset: string, raw: string | null) => {
    if (raw === null) return "?";
    const info = assetInfo(chain, asset, chains, list.assets, s);
    return info.decimals === null ? raw : formatAmount(raw, info.decimals, locale, 6);
  };
  const rowUsd = (chain: string, cells: (string | null)[]) => {
    const snap = result!.snapshot.chains[chain]!;
    let total = 0;
    let priced = false;
    cells.forEach((raw, i) => {
      if (raw === null || raw === "0") return;
      const asset = i === 0 ? "native" : snap.tokens[i - 1]!;
      const value = usdOf(raw, assetInfo(chain, asset, chains, list.assets, s).decimals, snap.prices?.[asset]);
      if (value !== null) {
        total += value;
        priced = true;
      }
    });
    return priced ? total : null;
  };

  const withBalance = new Set(balances.map((b) => b.index)).size;
  const unread = result ? new Set(Object.values(result.snapshot.chains).flatMap((c) => c.unread)).size : 0;
  const total = balances.reduce((sum, b) => sum + (rowUsd(b.chain, b.cells) ?? 0), 0);
  const shown = balances.slice(page * PAGE, (page + 1) * PAGE);

  const download = () => {
    if (!result) return;
    const lines: string[][] = [["address", "chain", "asset", "amount", "raw"]];
    for (const b of balances) {
      const cols = columnsOf(b.chain);
      b.cells.forEach((raw, i) => {
        if (raw === null || raw === "0") return;
        lines.push([b.address, b.chain, cols[i]?.symbol ?? "", amountText(b.chain, cols[i]!.key, raw), raw]);
      });
    }
    const blob = new Blob([csv(lines)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `crypy-${list.name.replace(/[^\w-]+/g, "-").slice(0, 40)}-${result.finishedAt.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-6" data-testid="scan-list-detail">
      <a
        href={listsHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {s.back}
      </a>
      <header className="flex flex-col gap-3">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && name !== list.name) void change({ name });
          }}
        >
          <h1 className="sr-only">{list.name}</h1>
          <input
            aria-label={s.rename}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 font-heading text-2xl font-bold"
          />
          {name !== list.name && (
            <button type="submit" className={button}>
              {s.save}
            </button>
          )}
        </form>
        <p className="text-sm text-muted-foreground">
          {fill(s.wallets, { count: number.format(list.wallets), chains: list.chains.map(chainName).join(", ") })}
        </p>
        {!pro && (
          <p className="rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm">
            {s.proOnly}{" "}
            <a href={proHref} className="font-semibold text-primary underline">
              {s.seePro}
            </a>
          </p>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">{s.columns.last}</dt>
          <dd>{lastLine(list, s, locale)}</dd>
          <dt className="text-muted-foreground">{s.columns.next}</dt>
          <dd>{nextLine(list, s, locale, now)}</dd>
          <dt className="text-muted-foreground">{s.columns.schedule}</dt>
          <dd className="flex flex-wrap items-center gap-3">
            <select
              aria-label={s.columns.schedule}
              value={list.schedule}
              disabled={!pro}
              onChange={(e) => void change({ schedule: e.target.value as Schedule })}
              className="h-9 rounded-lg border bg-background px-2"
            >
              {SCHEDULES.map((v) => (
                <option key={v} value={v} disabled={!scheduleAllowed(v, list.wallets)}>
                  {s.schedules[v]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={list.alerts}
                disabled={!pro}
                onChange={(e) => void change({ alerts: e.target.checked })}
                className="size-4 accent-primary"
              />
              {s.alerts}
            </label>
          </dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={!pro || list.running} onClick={() => void scanNow()}>
            <Play className="size-4" aria-hidden="true" />
            {s.scanNow}
          </button>
          <a href={`${scannerHref}?list=${list.id}`} className={button}>
            {s.load}
          </a>
        </div>
        {note && (
          <p role="status" className="text-sm text-muted-foreground">
            {note}
          </p>
        )}
      </header>

      {results.length > 0 && (
        <section className="flex flex-col gap-2" aria-label={fill(s.history, { max: KEEP_RESULTS })}>
          <h2 className="font-semibold">{fill(s.history, { max: KEEP_RESULTS })}</h2>
          <div className="flex flex-wrap gap-2">
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={chosen === r.id}
                onClick={() => setChosen(r.id)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-start text-sm",
                  chosen === r.id ? "border-primary bg-primary/10" : "hover:border-primary",
                )}
              >
                <span className="block font-medium">{when(r.finishedAt, locale)}</span>
                <span className="block text-xs text-muted-foreground">
                  {s.trigger[r.trigger]} ·{" "}
                  {!r.summary
                    ? s.firstScan
                    : r.summary.wallets === 0
                      ? s.noChanges
                      : fill(s.summary, {
                          wallets: number.format(r.summary.wallets),
                          up: number.format(r.summary.up),
                          down: number.format(r.summary.down),
                        })}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {result && (
        <>
          <section className="flex flex-col gap-3" aria-label={s.changesTitle}>
            <h2 className="text-lg font-semibold">{s.changesTitle}</h2>
            {!result.changes ? (
              <p className="text-sm text-muted-foreground">{s.changesFirst}</p>
            ) : result.changes.summary.wallets === 0 ? (
              <p className="text-sm text-muted-foreground">{s.changesNone}</p>
            ) : (
              <>
                {result.changes.changes.length < result.changes.summary.up + result.changes.summary.down && (
                  <p className="text-xs text-muted-foreground">
                    {fill(s.changesMore, {
                      shown: number.format(result.changes.changes.length),
                      total: number.format(result.changes.summary.up + result.changes.summary.down),
                    })}
                  </p>
                )}
                <div
                  className="overflow-x-auto rounded-xl border"
                  tabIndex={0}
                  role="group"
                  aria-label={s.changesTitle}
                >
                  <table className="w-full text-sm" data-testid="list-changes">
                    <thead className="bg-muted/50 text-start text-xs text-muted-foreground">
                      <tr>
                        {(["address", "chain", "asset", "before", "after", "difference"] as const).map((k) => (
                          <th key={k} scope="col" className="px-3 py-2 text-start font-medium">
                            {s.changeColumns[k]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.changes.changes.slice(0, 500).map((c, i) => {
                        const address = list.addresses[c.index] ?? "";
                        const diff = BigInt(c.after) - BigInt(c.before);
                        return (
                          <tr key={i} className="border-t">
                            <td className="px-3 py-2">
                              <a href={`${addressPathPrefix}${address}`} className="technical text-primary">
                                {shortenId(address)}
                              </a>
                            </td>
                            <td className="px-3 py-2">{chainName(c.chain)}</td>
                            <td className="px-3 py-2">{assetInfo(c.chain, c.asset, chains, list.assets, s).symbol}</td>
                            <td className="px-3 py-2 tabular-nums">{amountText(c.chain, c.asset, c.before)}</td>
                            <td className="px-3 py-2 tabular-nums">{amountText(c.chain, c.asset, c.after)}</td>
                            <td className={cn("px-3 py-2 tabular-nums", diff > 0n ? "text-low" : "text-high")}>
                              {diff > 0n ? "+" : "−"}
                              {amountText(c.chain, c.asset, (diff < 0n ? -diff : diff).toString())}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-label={s.balancesTitle}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="me-auto text-lg font-semibold">{s.balancesTitle}</h2>
              <button type="button" className={button} onClick={download} disabled={balances.length === 0}>
                <Download className="size-4" aria-hidden="true" />
                {s.downloadCsv}
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              {s.balancesNote} {when(result.finishedAt, locale)}
              {result.complete ? "" : ` · ${s.incomplete}`}
            </p>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                [s.cards.withBalance, number.format(withBalance)],
                [s.cards.empty, number.format(Math.max(0, list.wallets - withBalance - unread))],
                [s.cards.unread, number.format(unread)],
                [s.cards.total, usd.format(total)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border bg-card p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {balances.length === 0 ? (
              <p className="text-sm text-muted-foreground">{s.balancesNone}</p>
            ) : (
              <>
                <div
                  className="overflow-x-auto rounded-xl border"
                  tabIndex={0}
                  role="group"
                  aria-label={s.balancesTitle}
                >
                  <table className="w-full text-sm" data-testid="list-balances">
                    <thead className="bg-muted/50 text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {s.balanceColumns.address}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {s.balanceColumns.chain}
                        </th>
                        <th scope="col" className="px-3 py-2 text-start font-medium">
                          {s.changeColumns.asset}
                        </th>
                        <th scope="col" className="px-3 py-2 text-end font-medium">
                          {s.balanceColumns.value}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((b) => {
                        const cols = columnsOf(b.chain);
                        const value = rowUsd(b.chain, b.cells);
                        return (
                          <tr key={`${b.chain}|${b.index}`} className="border-t align-top">
                            <td className="px-3 py-2">
                              <a href={`${addressPathPrefix}${b.address}`} className="technical text-primary">
                                {shortenId(b.address)}
                              </a>
                            </td>
                            <td className="px-3 py-2">{chainName(b.chain)}</td>
                            <td className="px-3 py-2">
                              {b.cells.map((raw, i) =>
                                raw === "0" ? null : (
                                  <span key={i} className="block tabular-nums">
                                    {amountText(b.chain, cols[i]?.key ?? "native", raw)} {cols[i]?.symbol}
                                  </span>
                                ),
                              )}
                            </td>
                            <td className="px-3 py-2 text-end tabular-nums">
                              {value === null ? "—" : usd.format(value)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {fill(s.showing, {
                      from: number.format(page * PAGE + 1),
                      to: number.format(Math.min(balances.length, (page + 1) * PAGE)),
                      total: number.format(balances.length),
                    })}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className={button} disabled={page === 0} onClick={() => setPage(page - 1)}>
                      {s.previous}
                    </button>
                    <button
                      type="button"
                      className={button}
                      disabled={(page + 1) * PAGE >= balances.length}
                      onClick={() => setPage(page + 1)}
                    >
                      {s.next}
                    </button>
                  </span>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
