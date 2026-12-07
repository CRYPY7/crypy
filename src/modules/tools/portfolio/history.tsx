"use client";

import { LineChart, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type enMessages from "@/../messages/en.json";
import { ProLockedLink } from "@/components/plans/pro-locked";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatUsd } from "@/lib/format/money";
import { shortenId } from "@/lib/format/amount";
import {
  type ChainHistory,
  HISTORY_RANGES,
  type HistoryPoint,
  type HistoryRange,
  RANGE_DAYS,
  change,
  sumSeries,
} from "@/lib/portfolio/history";
import { cn } from "@/lib/utils";
import { Panel, fill } from "../shared/ui";

export type PortfolioHistoryStrings = (typeof enMessages)["utilities"]["portfolioHistory"];

/** One wallet on one network, with the tokens it holds now (from the Portfolio reading). */
export interface HistorySource {
  wallet: string;
  chain: string;
  tokens: { address: string; decimals: number; symbol: string }[];
  nativeSymbol: string;
}

type Answer =
  ({ status: "ok"; pending: boolean } & ChainHistory) | { status: "no-archive" | "unsupported" | "locked" | "error" };

type View =
  | { kind: "idle" }
  | { kind: "loading"; done: number; total: number }
  | { kind: "done"; range: HistoryRange; answers: { source: HistorySource; answer: Answer }[] };

const PARALLEL = 3;
const RETRIES = 6;
const RETRY_MS = 5_000;

async function ask(source: HistorySource, range: HistoryRange, extra: string | null): Promise<Answer> {
  try {
    const response = await fetch(`/api/v1/address/${source.wallet}/history`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        chain: source.chain,
        range,
        tokens: source.tokens.map((t) => ({ address: t.address, decimals: t.decimals })),
        extra,
      }),
    });
    const json = (await response.json()) as { ok: boolean; data?: Answer };
    return json.ok && json.data ? json.data : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

/**
 * Portfolio history (F-095): the saved wallets' value at the close of past days, with each network's and token's
 * part. Started by a click (it reads past balances); free plans see the last 7 days, Pro 30 days and a year.
 */
export function PortfolioHistory({
  s,
  sources,
  locale,
  chainNames,
  maxDays,
  extra,
  proHref,
}: {
  s: PortfolioHistoryStrings;
  sources: HistorySource[];
  locale: string;
  chainNames: Record<string, string>;
  /** The plan's longest period (`portfolioHistoryDays`). */
  maxDays: number;
  extra: string | null;
  proHref: string;
}) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const [range, setRange] = useState<HistoryRange>("7d");
  const run = useRef(0);
  useEffect(() => () => void (run.current += 1), []);

  const load = async (chosen: HistoryRange) => {
    const id = ++run.current;
    setRange(chosen);
    setView({ kind: "loading", done: 0, total: sources.length });
    const answers = new Map<HistorySource, Answer>();
    let done = 0;
    const queue = [...sources];
    const worker = async () => {
      while (queue.length) {
        const source = queue.shift()!;
        answers.set(source, await ask(source, chosen, extra));
        done++;
        if (id === run.current) setView({ kind: "loading", done, total: sources.length });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    const show = () =>
      id === run.current &&
      setView({
        kind: "done",
        range: chosen,
        answers: sources.map((source) => ({ source, answer: answers.get(source)! })),
      });
    show();
    // Older days' prices are worked out a few at a time on the server: ask again for those still waiting.
    for (let tryNo = 0; tryNo < RETRIES; tryNo++) {
      const waiting = sources.filter((src) => {
        const a = answers.get(src);
        return a?.status === "ok" && a.pending;
      });
      if (waiting.length === 0 || id !== run.current) return;
      await new Promise((r) => setTimeout(r, RETRY_MS));
      for (const src of waiting) answers.set(src, await ask(src, chosen, extra));
      show();
    }
  };

  const busy = view.kind === "loading";
  const rangeButtons = (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={s.rangeLabel}>
      {HISTORY_RANGES.map((r) =>
        RANGE_DAYS[r] > maxDays ? (
          <ProLockedLink
            key={r}
            href={proHref}
            label={s.ranges[r]}
            badge={s.pro}
            testId={`history-locked-${r}`}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
          />
        ) : (
          <button
            key={r}
            type="button"
            disabled={busy || sources.length === 0}
            aria-pressed={view.kind === "done" && range === r}
            onClick={() => void load(r)}
            className={cn(
              buttonVariants({ variant: view.kind === "done" && range === r ? "default" : "outline", size: "sm" }),
            )}
          >
            {s.ranges[r]}
          </button>
        ),
      )}
      {busy && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {fill(s.reading, { done: view.done, total: view.total })}
        </span>
      )}
    </div>
  );

  return (
    <Panel className="flex flex-col gap-3" data-testid="portfolio-history">
      <div className="flex items-center gap-2">
        <LineChart className="size-[18px] text-primary" aria-hidden="true" />
        <h2 className="font-sans text-lg font-semibold">{s.title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{sources.length === 0 ? s.empty : s.intro}</p>
      {rangeButtons}
      {maxDays < RANGE_DAYS["30d"] && <p className="text-xs text-muted-foreground">{s.preview}</p>}
      {view.kind === "done" && <Result s={s} view={view} locale={locale} chainNames={chainNames} />}
    </Panel>
  );
}

function Result({
  s,
  view,
  locale,
  chainNames,
}: {
  s: PortfolioHistoryStrings;
  view: Extract<View, { kind: "done" }>;
  locale: string;
  chainNames: Record<string, string>;
}) {
  const ok = view.answers.filter(
    (a): a is { source: HistorySource; answer: Extract<Answer, { status: "ok" }> } => a.answer.status === "ok",
  );
  const failed = view.answers.filter((a) => a.answer.status !== "ok");
  const total = sumSeries(ok.map((a) => a.answer.points));
  const known = total.filter((p): p is HistoryPoint & { usd: number } => p.usd !== null);
  const last = known[known.length - 1];
  const delta = change(total);
  const pending = ok.some((a) => a.answer.pending);
  const partial = ok.some((a) => a.answer.partial);
  const usd = (v: number) => formatUsd(v, locale);
  const day = (d: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "always" });

  // Each network's part and the largest tokens at the last day.
  const byChain = new Map<string, number>();
  const byToken = new Map<string, { label: string; usd: number }>();
  for (const { source, answer } of ok) {
    const lastPoint = answer.points[answer.points.length - 1];
    if (lastPoint?.usd != null) byChain.set(source.chain, (byChain.get(source.chain) ?? 0) + lastPoint.usd);
    for (const part of answer.parts) {
      const key = `${source.chain}:${part.token}`;
      const label =
        part.token === "native"
          ? source.nativeSymbol
          : (source.tokens.find((t) => t.address.toLowerCase() === part.token)?.symbol ?? shortenId(part.token));
      byToken.set(key, { label, usd: (byToken.get(key)?.usd ?? 0) + part.usd });
    }
  }
  const chains = [...byChain].sort((a, b) => b[1] - a[1]);
  const tokens = [...byToken.values()].sort((a, b) => b.usd - a.usd).slice(0, 6);
  const top = Math.max(1, ...known.map((p) => p.usd));
  const line = total
    .map((p, i) =>
      p.usd === null ? null : `${total.length === 1 ? 0 : (i / (total.length - 1)) * 300},${120 - (p.usd / top) * 112}`,
    )
    .filter(Boolean)
    .join(" ");
  const sum = [...byChain.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-3" data-testid="history-result">
      {last ? (
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-2xl font-bold tabular-nums" data-testid="history-last">
            {usd(last.usd)}
          </span>
          <span className="text-sm text-muted-foreground">{fill(s.at, { day: day(last.day) })}</span>
          {delta && (
            <span className={cn("text-sm font-semibold tabular-nums", delta.usd < 0 ? "text-critical" : "text-low")}>
              {delta.usd < 0 ? "−" : "+"}
              {usd(Math.abs(delta.usd))}
              {delta.percent !== null && ` (${percent.format(delta.percent)})`}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{pending ? s.pending : s.noValues}</p>
      )}
      {known.length >= 2 && (
        <>
          <svg
            viewBox="0 0 300 120"
            preserveAspectRatio="none"
            className="h-40 w-full text-primary"
            role="img"
            aria-label={fill(s.chartLabel, {
              first: day(known[0]!.day),
              last: day(last!.day),
              from: usd(known[0]!.usd),
              to: usd(last!.usd),
            })}
            data-testid="history-chart"
          >
            <polyline
              points={line}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
            <span>{day(known[0]!.day)}</span>
            <span>{day(last!.day)}</span>
          </div>
        </>
      )}
      {pending && last && (
        <p role="status" className="text-xs text-muted-foreground">
          {s.pending}
        </p>
      )}
      {chains.length > 0 && sum > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h3 className="mb-1 text-sm font-semibold">{s.byChain}</h3>
            <ul className="flex flex-col gap-1 text-sm" data-testid="history-chains">
              {chains.map(([chain, value]) => (
                <li key={chain} className="flex justify-between gap-2">
                  <span>{chainNames[chain] ?? chain}</span>
                  <span className="tabular-nums">
                    {usd(value)} · {Math.round((value / sum) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold">{s.byToken}</h3>
            <ul className="flex flex-col gap-1 text-sm" data-testid="history-tokens">
              {tokens.map((tk, i) => (
                <li key={`${tk.label}-${i}`} className="flex justify-between gap-2">
                  <bdi>{tk.label}</bdi>
                  <span className="tabular-nums">{usd(tk.usd)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
        <li>{s.method}</li>
        {last && last.unpriced > 0 && <li>{fill(s.unpriced, { count: last.unpriced })}</li>}
        {partial && <li>{s.partial}</li>}
        {failed.map(({ source, answer }) => (
          <li key={`${source.wallet}:${source.chain}`} className="text-high">
            {fill(answer.status === "no-archive" ? s.noArchive : s.failed, {
              wallet: shortenId(source.wallet),
              chain: chainNames[source.chain] ?? source.chain,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}
