"use client";

import { RefreshCw, Sparkles } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type enMessages from "@/../messages/en.json";
import { buttonVariants } from "@/components/ui/button";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { TIMEFRAMES, type Timeframe, units } from "@/lib/market/trades";
import { cn } from "@/lib/utils";
import type { MarketAnswer } from "@/lib/market/answer";
import type { LiquidityHistory } from "@/lib/market/liquidity-history";
import type { MarketView as PlanMarketView } from "@/lib/plans/plans";

export type TokenMarketStrings = (typeof enMessages)["entity"]["tokenMarket"];

const Chart = dynamic(() => import("./token-market-chart").then((m) => m.TokenMarketChart), {
  ssr: false,
  loading: () => <div aria-hidden="true" className="h-[360px] animate-pulse rounded-xl bg-muted" />,
});

const REFRESH_MS = 15_000;
type Answer = MarketAnswer | { unavailable: "no-provider" | "budget" };
type State = { kind: "loading" } | { kind: "error" } | { kind: "ready"; data: Answer };

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

/** F-115: how often liquidity moved in the history read, and a warning for large recent removals (heuristic). */
function LiquiditySummary({
  h,
  s,
  quote,
  quoteDecimals,
  quoteUsd,
  locale,
  dateTime,
}: {
  h: LiquidityHistory;
  s: TokenMarketStrings;
  quote: string;
  quoteDecimals: number;
  quoteUsd: number | null;
  locale: string;
  dateTime: Intl.DateTimeFormat;
}) {
  const when = (t: number | null) => (t === null ? s.liqNone : dateTime.format(new Date(t * 1000)));
  const removedUnits = units(BigInt(h.removed), quoteDecimals);
  const amount = `${formatAmount(h.removed, quoteDecimals, locale, 4)} ${quote}`;
  const value =
    quoteUsd !== null
      ? new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
          removedUnits * quoteUsd,
        )
      : null;
  const share =
    h.removedShare !== null
      ? new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(h.removedShare)
      : null;
  return (
    <div className="flex flex-col gap-2" data-testid="liquidity-history">
      <p className="text-sm">
        {fill(s.liqCounts, { adds: h.adds, removes: h.removes })} {fill(s.liqLastAdd, { date: when(h.lastAdd) })}{" "}
        {fill(s.liqLastRemove, { date: when(h.lastRemove) })}
      </p>
      {h.warning && share && (
        <p
          role="alert"
          data-testid="liquidity-removal-warning"
          className={cn(
            "rounded-xl border px-4 py-2.5 text-sm",
            h.warning === "large-removal" ? "border-critical/50 bg-critical/8" : "border-high/40 bg-high/10",
          )}
        >
          <span className="font-semibold">{h.warning === "large-removal" ? s.liqLargeTitle : s.liqRemovedTitle}</span>{" "}
          {fill(value ? s.liqRemovedUsd : s.liqRemoved, { share, amount, value: value ?? "" })}{" "}
          <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">{s.liqHeuristic}</span>
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {s.liqEstimate}{" "}
        {!h.windowCovered &&
          h.coveredFrom !== null &&
          fill(s.liqPartial, { date: dateTime.format(new Date(h.coveredFrom * 1000)) })}
      </p>
    </div>
  );
}

/** Prices can be tiny: 4 decimals from 1 up, 4 significant digits below. */
export function formatPrice(value: number, locale: string): string {
  if (!Number.isFinite(value)) return "—";
  return value >= 1
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(value)
    : new Intl.NumberFormat(locale, { maximumSignificantDigits: 4 }).format(value);
}

export function TokenMarket({
  s,
  chain,
  chainName,
  address,
  locale,
  securityHref,
  addressHref,
  txHref,
  view = "full",
  pro,
}: {
  /** Owner decision 2026-12-05: free plans see the price (visitors) or price and liquidity (free accounts). */
  view?: PlanMarketView;
  pro?: { text: string; link: string; href: string };
  s: TokenMarketStrings;
  chain: string;
  chainName: string;
  address: string;
  locale: string;
  securityHref: string;
  addressHref: string;
  txHref: string;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [pool, setPool] = useState<string | null>(null);
  const [state, setState] = useState<State>({ kind: "loading" });
  const request = useRef(0);
  const shown = useRef(false);

  const load = useCallback(
    async (quiet: boolean) => {
      const id = ++request.current;
      // After the first answer, switching pool or candle size keeps the current view until the new one arrives.
      const silent = quiet || shown.current;
      try {
        const query = new URLSearchParams({ tf: timeframe, ...(pool ? { pool } : {}) });
        const response = await fetch(`/api/v1/token/${chain}/${address}/market?${query}`, { cache: "no-store" });
        const json = (await response.json()) as { ok: boolean; data?: Answer };
        if (id !== request.current) return;
        if (!json.ok || !json.data) {
          if (!silent) setState({ kind: "error" });
          return;
        }
        shown.current = true;
        setState({ kind: "ready", data: json.data });
      } catch {
        if (id === request.current && !silent) setState({ kind: "error" });
      }
    },
    [chain, address, timeframe, pool],
  );

  useEffect(() => {
    // The first read; load() only sets state once the answer arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (state.kind === "loading") {
    return (
      <div role="status" className="flex min-h-[100svh] flex-col gap-4" data-testid="market-loading">
        <p className="text-sm text-muted-foreground">{s.loading}</p>
        <div aria-hidden="true" className="h-24 animate-pulse rounded-2xl bg-muted" />
        <div aria-hidden="true" className="h-[360px] animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }
  if (state.kind === "error" || "unavailable" in state.data) {
    const reason =
      state.kind === "error" ? "error" : (state.data as { unavailable: "no-provider" | "budget" }).unavailable;
    return (
      <div
        className="flex flex-col items-start gap-3 rounded-2xl border border-dashed p-6"
        data-testid="market-unavailable"
      >
        <p className="text-sm">{s.unavailable[reason]}</p>
        {reason === "error" && (
          <button
            type="button"
            onClick={() => {
              setState({ kind: "loading" });
              void load(false);
            }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <RefreshCw aria-hidden="true" />
            {s.retry}
          </button>
        )}
        <a href={securityHref} className="text-sm font-semibold text-primary hover:underline">
          {s.securityLink}
        </a>
      </div>
    );
  }
  return (
    <MarketView
      s={s}
      data={state.data}
      chainName={chainName}
      locale={locale}
      timeframe={timeframe}
      onTimeframe={setTimeframe}
      onPool={setPool}
      securityHref={securityHref}
      addressHref={addressHref}
      txHref={txHref}
      view={view}
      pro={pro}
    />
  );
}

function MarketView({
  s,
  data,
  chainName,
  locale,
  timeframe,
  onTimeframe,
  onPool,
  securityHref,
  addressHref,
  txHref,
  view,
  pro,
}: {
  view: PlanMarketView;
  pro?: { text: string; link: string; href: string };
  s: TokenMarketStrings;
  data: MarketAnswer;
  chainName: string;
  locale: string;
  timeframe: Timeframe;
  onTimeframe: (tf: Timeframe) => void;
  onPool: (pool: string) => void;
  securityHref: string;
  addressHref: string;
  txHref: string;
}) {
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const usdSmall = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumSignificantDigits: 4 });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  });
  const number = new Intl.NumberFormat(locale);
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const time = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  if (data.pools.length === 0 || !data.pool) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-dashed p-6" data-testid="market-no-pools">
        <p className="text-sm">{fill(s.noPools, { chain: chainName })}</p>
        <a href={securityHref} className="text-sm font-semibold text-primary hover:underline">
          {s.securityLink}
        </a>
      </div>
    );
  }

  const chosen = data.pools.find((p) => p.address === data.pool)!;
  const quote = chosen.quote.symbol ?? shortenId(chosen.quote.address);
  const stable = chosen.quote.role === "stable";
  const toUsd = (v: number) => (data.quoteUsd === null ? null : v * data.quoteUsd);
  const stats = data.stats;
  const totalLiquidity = data.pools.reduce((sum, p) => sum + (p.liquidityUsd ?? 0), 0);
  const covered = stats ? stats.covered >= 86_400 || data.coverage.complete : false;
  const priceUsd = stats?.last != null ? toUsd(stats.last) : null;
  const tokenSymbol = data.token.symbol ?? "";

  const cards: { label: string; value: string; note?: string; tone?: string }[] = [
    {
      label: s.price,
      value: priceUsd !== null ? usdSmall.format(priceUsd) : "—",
      note:
        stats?.last != null && !stable
          ? fill(s.priceQuote, { price: formatPrice(stats.last, locale), quote })
          : undefined,
    },
    {
      label: s.change,
      value: covered && stats?.change != null ? percent.format(stats.change) : s.notEnough,
      tone: covered && stats?.change != null ? (stats.change >= 0 ? "text-low" : "text-critical") : undefined,
    },
    {
      label: s.volume,
      value:
        covered && stats
          ? toUsd(stats.volume) !== null
            ? usd.format(toUsd(stats.volume)!)
            : `${formatPrice(stats.volume, locale)} ${quote}`
          : s.notEnough,
    },
    {
      label: s.trades,
      value: covered && stats ? number.format(stats.buys + stats.sells) : s.notEnough,
      note:
        covered && stats
          ? fill(s.buysSells, { buys: number.format(stats.buys), sells: number.format(stats.sells) })
          : undefined,
    },
    { label: s.liquidity, value: totalLiquidity > 0 ? usd.format(totalLiquidity) : "—" },
  ];

  return (
    <div className="flex flex-col gap-5" data-testid="token-market">
      {data.warnings.filter((w) => w !== "no-pools").length > 0 && (
        <ul className="flex flex-col gap-2">
          {data.warnings
            .filter((w) => w !== "no-pools")
            .map((w) => (
              <li
                key={w}
                className="rounded-xl border border-high/40 bg-high/10 px-4 py-2.5 text-sm"
                data-testid="market-warning"
              >
                {s.warnings[w]}
              </li>
            ))}
        </ul>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards
          .filter((c) => view === "full" || c.label === s.price || (view === "liquidity" && c.label === s.liquidity))
          .map((c) => (
            <div key={c.label} className="rounded-xl border bg-card px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{c.label}</dt>
              <dd className={cn("mt-0.5 font-semibold tabular-nums", c.tone)}>{c.value}</dd>
              {c.note && <dd className="text-xs text-muted-foreground tabular-nums">{c.note}</dd>}
            </div>
          ))}
      </dl>

      {view !== "full" && pro && (
        <p
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground"
          data-plan-gate=""
        >
          <Sparkles aria-hidden="true" className="size-4 shrink-0 text-primary" />
          <span>{pro.text}</span>
          <a href={pro.href} className="font-medium text-primary underline-offset-4 hover:underline">
            {pro.link}
          </a>
        </p>
      )}
      {view === "full" && (
        <>
          <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-sm">
                <span className="text-xs text-muted-foreground">{s.pool}</span>
                <select
                  value={chosen.address}
                  onChange={(e) => onPool(e.target.value)}
                  className="rounded-lg border border-input bg-card px-3 py-2 text-sm"
                  data-testid="market-pool"
                >
                  {data.pools.map((p) => (
                    <option key={p.address} value={p.address}>
                      {fill(s.poolOption, {
                        dex: p.dex,
                        pair: `${tokenSymbol}/${p.quote.symbol ?? shortenId(p.quote.address)}`,
                        fee: p.fee !== null ? ` ${number.format(p.fee / 10_000)}%` : "",
                        liquidity: p.liquidityUsd !== null ? usd.format(p.liquidityUsd) : s.noLiquidityValue,
                      })}
                    </option>
                  ))}
                </select>
              </label>
              <div role="group" aria-label={s.timeframe} className="flex flex-wrap gap-1">
                {(Object.keys(TIMEFRAMES) as Timeframe[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    aria-pressed={tf === timeframe}
                    onClick={() => onTimeframe(tf)}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-xs font-medium",
                      tf === timeframe ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70",
                    )}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{fill(s.chartTitle, { quote })}</p>
            {data.candles.length > 0 ? (
              <Chart candles={data.candles} locale={locale} />
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">{s.noTrades}</p>
            )}
            <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
              {data.coverage.from !== null && (
                <li>
                  {fill(data.coverage.complete ? s.coverageComplete : s.coveragePartial, {
                    count: number.format(data.coverage.transfers),
                    date: dateTime.format(new Date(data.coverage.from * 1000)),
                  })}
                </li>
              )}
              {data.coverage.stale && (
                <li>{fill(s.stale, { time: dateTime.format(new Date(data.coverage.readAt)) })}</li>
              )}
              {!stable && <li>{fill(s.usdNote, { quote })}</li>}
              <li>{s.live}</li>
            </ul>
          </div>

          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-semibold">{s.recentTrades}</h2>
            {data.trades.length === 0 ? (
              <p className="text-sm text-muted-foreground">{s.noTrades}</p>
            ) : (
              <div
                className="overflow-x-auto rounded-2xl border bg-card"
                role="group"
                tabIndex={0}
                aria-label={s.recentTrades}
              >
                <table className="w-full min-w-[40rem] text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-start font-medium">{s.table.time}</th>
                      <th className="px-3 py-2 text-start font-medium">{s.table.side}</th>
                      <th className="px-3 py-2 text-end font-medium">{s.table.amount}</th>
                      <th className="px-3 py-2 text-end font-medium">{s.table.value}</th>
                      <th className="px-3 py-2 text-end font-medium">{s.table.price}</th>
                      <th className="px-3 py-2 text-start font-medium">{s.table.party}</th>
                      <th className="px-3 py-2 text-start font-medium">{s.table.tx}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trades.map((t) => {
                      const quoteAmount = units(BigInt(t.quote), chosen.quote.decimals);
                      const value = toUsd(quoteAmount);
                      return (
                        <tr key={`${t.hash}`} className="border-b last:border-b-0" data-testid="market-trade">
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground tabular-nums">
                            {time.format(new Date(t.time * 1000))}
                          </td>
                          <td className={cn("px-3 py-2 font-medium", t.side === "buy" ? "text-low" : "text-critical")}>
                            {t.side === "buy" ? s.buy : s.sell}
                          </td>
                          <td className="px-3 py-2 text-end tabular-nums">
                            {formatAmount(t.base, data.token.decimals, locale, 2)} {tokenSymbol}
                          </td>
                          <td className="px-3 py-2 text-end tabular-nums">
                            {value !== null ? usdSmall.format(value) : `${formatPrice(quoteAmount, locale)} ${quote}`}
                          </td>
                          <td className="px-3 py-2 text-end tabular-nums">{formatPrice(t.price, locale)}</td>
                          <td className="px-3 py-2">
                            <a href={`${addressHref}${t.party}`} className="technical hover:underline" dir="ltr">
                              {shortenId(t.party)}
                            </a>
                          </td>
                          <td className="px-3 py-2">
                            <a href={`${txHref}${t.hash}`} className="text-primary hover:underline">
                              {s.viewTx}
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{s.partyNote}</p>
            <p className="text-xs text-muted-foreground">{s.method}</p>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-heading text-lg font-semibold">{s.liquidityChanges}</h2>
            {data.liquidityHistory && data.liquidityHistory.adds + data.liquidityHistory.removes > 0 && (
              <LiquiditySummary
                h={data.liquidityHistory}
                s={s}
                quote={quote}
                quoteDecimals={chosen.quote.decimals}
                quoteUsd={data.quoteUsd}
                locale={locale}
                dateTime={dateTime}
              />
            )}
            {data.liquidity.length === 0 ? (
              <p className="text-sm text-muted-foreground">{s.noLiquidityChanges}</p>
            ) : (
              <ul className="flex flex-col divide-y rounded-2xl border bg-card text-sm">
                {data.liquidity.map((l) => (
                  <li key={l.hash} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span className={cn("font-medium", l.kind === "add" ? "text-low" : "text-high")}>
                      {l.kind === "add" ? s.add : s.remove}
                    </span>
                    <span className="tabular-nums">
                      {formatAmount(l.base, data.token.decimals, locale, 2)} {tokenSymbol} +{" "}
                      {formatAmount(l.quote, chosen.quote.decimals, locale, 4)} {quote}
                    </span>
                    <span className="text-muted-foreground tabular-nums">{time.format(new Date(l.time * 1000))}</span>
                    <a href={`${txHref}${l.hash}`} className="ms-auto text-primary hover:underline">
                      {s.viewTx}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <p className="text-sm">
        {s.notSafe}{" "}
        <a href={securityHref} className="font-semibold text-primary hover:underline">
          {s.securityLink}
        </a>
      </p>
    </div>
  );
}
