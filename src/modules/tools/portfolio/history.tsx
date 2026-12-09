"use client";

import { LineChart, Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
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
  flowKind,
  FIRST_PART,
  laterParts,
  netFlow,
  niceMax,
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

type Ok = { status: "ok"; pending: boolean; totalDays: number; offset: number } & ChainHistory;
type Answer = Ok | { status: "no-archive" | "unsupported" | "locked" | "error" };

/** One wallet on one network while it is read part by part (newest days first). */
interface SourceState {
  source: HistorySource;
  /** Days read so far, by day. */
  points: Map<string, HistoryPoint>;
  /** Parts read with their prices still being worked out: asked again. */
  pendingParts: { offset: number; count: number }[];
  parts: ChainHistory["parts"];
  partial: boolean;
  totalDays: number | null;
  read: number;
  failure: Exclude<Answer["status"], "ok"> | null;
}

type View = { kind: "idle" } | { kind: "run"; range: HistoryRange; states: SourceState[]; busy: boolean };

const PARALLEL = 3;
const RETRIES = 6;
const RETRY_MS = 5_000;

/** Remembered total series of the last reading, drawn as the Portfolio summary's sparkline. */
export const SPARK_KEY = "crypy.portfolio.spark";
export const SPARK_EVENT = "crypy:portfolio-spark";

function rememberSpark(range: HistoryRange, total: HistoryPoint[]) {
  try {
    localStorage.setItem(
      SPARK_KEY,
      JSON.stringify({ range, at: Date.now(), points: total.map((p) => [p.day, p.usd]) }),
    );
    window.dispatchEvent(new Event(SPARK_EVENT));
  } catch {
    // Storage full or blocked: the sparkline just isn't shown.
  }
}

async function ask(
  source: HistorySource,
  range: HistoryRange,
  extra: string | null,
  part: { offset: number; count: number },
): Promise<Answer> {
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
        offset: part.offset,
        count: part.count,
      }),
    });
    const json = (await response.json()) as { ok: boolean; data?: Answer };
    return json.ok && json.data ? json.data : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

function absorb(state: SourceState, part: { offset: number; count: number }, answer: Answer) {
  state.pendingParts = state.pendingParts.filter((p) => p.offset !== part.offset);
  if (answer.status !== "ok") {
    // A later part failing keeps what was read; only a first part failing marks the source as failed.
    if (part.offset === 0) state.failure = answer.status;
    return;
  }
  for (const p of answer.points) state.points.set(p.day, p);
  if (part.offset === 0) state.parts = answer.parts;
  state.partial ||= answer.partial;
  state.totalDays = answer.totalDays;
  state.read = Math.max(state.read, Math.min(answer.totalDays, part.offset + part.count));
  if (answer.pending) state.pendingParts.push(part);
}

/**
 * Portfolio history (F-095): the saved wallets' value at the close of past days, with each network's and token's
 * part. Started by a click (it reads past balances); free plans see the last 7 days, Pro 30 days and a year. The
 * newest week is asked first and drawn at once; older days follow in larger parts (days already read are kept on
 * the server, so a second look is quick).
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
  const run = useRef(0);
  useEffect(() => () => void (run.current += 1), []);

  const load = async (range: HistoryRange) => {
    const id = ++run.current;
    const states: SourceState[] = sources.map((source) => ({
      source,
      points: new Map(),
      pendingParts: [],
      parts: [],
      partial: false,
      totalDays: null,
      read: 0,
      failure: null,
    }));
    const show = (busy: boolean) => id === run.current && setView({ kind: "run", range, states: [...states], busy });
    show(true);
    const runQueue = async (queue: { state: SourceState; part: { offset: number; count: number } }[]) => {
      const worker = async () => {
        while (queue.length && id === run.current) {
          const { state, part } = queue.shift()!;
          absorb(state, part, await ask(state.source, range, extra, part));
          show(true);
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
    };
    // The newest week of every source first, then older parts, newest first across sources.
    await runQueue(states.map((state) => ({ state, part: { offset: 0, count: FIRST_PART } })));
    const later = states
      .filter((st) => !st.failure && st.totalDays !== null)
      .map((st) => laterParts(st.totalDays!).map((part) => ({ state: st, part })));
    const rounds = Math.max(0, ...later.map((l) => l.length));
    const queue = Array.from({ length: rounds }, (_, i) => later.flatMap((l) => (l[i] ? [l[i]!] : []))).flat();
    await runQueue(queue);
    // Older days' prices are worked out a few at a time on the server: ask again for the parts still waiting.
    for (let tryNo = 0; tryNo < RETRIES && id === run.current; tryNo++) {
      const waiting = states.flatMap((state) => state.pendingParts.map((part) => ({ state, part })));
      if (waiting.length === 0) break;
      show(true);
      await new Promise((r) => setTimeout(r, RETRY_MS));
      await runQueue(waiting);
    }
    show(false);
    if (id === run.current) {
      const total = sumSeries(states.filter((st) => !st.failure).map((st) => [...st.points.values()]));
      rememberSpark(range, total);
    }
  };

  const busy = view.kind === "run" && view.busy;
  const active = view.kind === "run" ? view.range : null;
  const known = view.kind === "run" ? view.states.filter((st) => st.totalDays !== null) : [];
  const readDays = known.length ? Math.round(known.reduce((a, st) => a + st.read, 0) / known.length) : 0;
  const totalDays = known.length ? Math.round(known.reduce((a, st) => a + st.totalDays!, 0) / known.length) : 0;
  const waitingPrices = view.kind === "run" && view.states.some((st) => st.pendingParts.length > 0);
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
            aria-pressed={active === r}
            onClick={() => void load(r)}
            className={cn(buttonVariants({ variant: active === r ? "default" : "outline", size: "sm" }))}
          >
            {s.ranges[r]}
          </button>
        ),
      )}
      {busy && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {totalDays > 0 && readDays < totalDays
            ? fill(s.readingDays, { done: readDays, total: totalDays })
            : waitingPrices
              ? s.pending
              : s.readingStart}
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
      {view.kind === "run" && view.states.some((st) => st.points.size > 0 || st.failure) && (
        <Result s={s} states={view.states} busy={view.busy} locale={locale} chainNames={chainNames} />
      )}
    </Panel>
  );
}

function Result({
  s,
  states,
  busy,
  locale,
  chainNames,
}: {
  s: PortfolioHistoryStrings;
  states: SourceState[];
  busy: boolean;
  locale: string;
  chainNames: Record<string, string>;
}) {
  const ok = states.filter((st) => !st.failure && st.points.size > 0);
  const failed = busy ? [] : states.filter((st) => st.failure);
  const series = ok.map((st) => [...st.points.values()].sort((a, b) => a.day.localeCompare(b.day)));
  const total = sumSeries(series);
  const known = total.filter((p): p is HistoryPoint & { usd: number } => p.usd !== null);
  const last = known[known.length - 1];
  const delta = change(total);
  const moved = netFlow(total);
  const pending = ok.some((st) => st.pendingParts.length > 0);
  const partial = ok.some((st) => st.partial);
  const usd = (v: number) => formatUsd(v, locale);
  const signed = (v: number) => `${v < 0 ? "−" : "+"}${usd(Math.abs(v))}`;
  const day = (d: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "always" });

  // Each network's part and the largest tokens at the last day.
  const byChain = new Map<string, number>();
  const byToken = new Map<string, { label: string; usd: number }>();
  for (const st of ok) {
    const points = [...st.points.values()].sort((a, b) => a.day.localeCompare(b.day));
    const lastPoint = points[points.length - 1];
    if (lastPoint?.usd != null) byChain.set(st.source.chain, (byChain.get(st.source.chain) ?? 0) + lastPoint.usd);
    for (const part of st.parts) {
      const key = `${st.source.chain}:${part.token}`;
      const label =
        part.token === "native"
          ? st.source.nativeSymbol
          : (st.source.tokens.find((t) => t.address.toLowerCase() === part.token)?.symbol ?? shortenId(part.token));
      byToken.set(key, { label, usd: (byToken.get(key)?.usd ?? 0) + part.usd });
    }
  }
  const chains = [...byChain].sort((a, b) => b[1] - a[1]);
  const tokens = [...byToken.values()].sort((a, b) => b.usd - a.usd).slice(0, 6);
  const sum = [...byChain.values()].reduce((a, b) => a + b, 0);
  const flows = known
    .map((p, i) => ({ p, kind: i === 0 ? null : flowKind(p, known[i - 1]!.usd) }))
    .filter((f): f is { p: (typeof known)[number]; kind: "deposit" | "withdrawal" } => f.kind !== null);

  return (
    <div className="flex flex-col gap-3" data-testid="history-result">
      {last ? (
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-2xl font-bold tabular-nums" data-testid="history-last">
            {usd(last.usd)}
          </span>
          <span className="text-sm text-muted-foreground">{fill(s.at, { day: day(last.day) })}</span>
          {delta && (
            <span
              className={cn("text-sm font-semibold tabular-nums", delta.usd < 0 ? "text-critical" : "text-low")}
              data-testid="history-change"
            >
              {signed(delta.usd)}
              {delta.percent !== null && ` (${percent.format(delta.percent)})`}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{pending || busy ? s.pending : s.noValues}</p>
      )}
      {delta && Math.abs(moved) >= 1 && (
        <p className="text-xs text-muted-foreground" data-testid="history-moved">
          {fill(s.movedInRange, { moved: signed(moved), market: signed(delta.usd - moved) })}
        </p>
      )}
      {known.length >= 2 && (
        <AreaChart
          s={s}
          points={total}
          usd={usd}
          signed={signed}
          day={day}
          flows={flows.map((f) => f.p.day)}
          locale={locale}
        />
      )}
      {flows.length > 0 && (
        <ul className="flex flex-wrap gap-2 text-xs" data-testid="history-flows">
          {flows.map(({ p, kind }) => (
            <li key={p.day} className="rounded-full border border-border px-2 py-0.5">
              <span className="font-medium">{kind === "deposit" ? s.deposit : s.withdrawal}</span>{" "}
              <span className="text-muted-foreground tabular-nums">
                {day(p.day)} · {signed(p.flowUsd ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {chains.length > 0 && sum > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border p-3">
            <h3 className="mb-2 text-sm font-semibold">{s.byChain}</h3>
            <ul className="flex flex-col gap-1.5 text-sm" data-testid="history-chains">
              {chains.map(([chain, value]) => (
                <li key={chain} className="flex flex-col gap-1">
                  <span className="flex justify-between gap-2">
                    <span>{chainNames[chain] ?? chain}</span>
                    <span className="tabular-nums">
                      {usd(value)} · {Math.round((value / sum) * 100)}%
                    </span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span className="block h-full bg-primary" style={{ width: `${(value / sum) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border p-3">
            <h3 className="mb-2 text-sm font-semibold">{s.byToken}</h3>
            <ul className="flex flex-col gap-1.5 text-sm" data-testid="history-tokens">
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
        {flows.length > 0 && <li>{s.flowNote}</li>}
        {last && last.unpriced > 0 && <li>{fill(s.unpriced, { count: last.unpriced })}</li>}
        {partial && <li>{s.partial}</li>}
        {failed.map((st) => (
          <li key={`${st.source.wallet}:${st.source.chain}`} className="text-high">
            {fill(st.failure === "no-archive" ? s.noArchive : s.failed, {
              wallet: shortenId(st.source.wallet),
              chain: chainNames[st.source.chain] ?? st.source.chain,
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}

const H = 200;
const PAD = { top: 10, right: 10, bottom: 24, left: 60 };

/**
 * The value-over-time area chart: a zero baseline (no exaggerated swings), 3 value ticks, first / middle / last day,
 * and a tooltip that follows the pointer or the arrow keys. Days marked as deposits or withdrawals get a ring.
 */
function AreaChart({
  s,
  points,
  usd,
  signed,
  day,
  flows,
  locale,
}: {
  s: PortfolioHistoryStrings;
  locale: string;
  points: HistoryPoint[];
  usd: (v: number) => string;
  signed: (v: number) => string;
  day: (d: string) => string;
  flows: string[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const values = points.map((p) => p.usd);
  const top = niceMax(Math.max(0, ...values.filter((v): v is number => v !== null)));
  const innerW = width - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const knownIdx = points.flatMap((p, i) => (p.usd === null ? [] : [i]));
  const line = knownIdx
    .map((i, n) => `${n === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(points[i]!.usd!).toFixed(1)}`)
    .join("");
  const area = `${line}L${x(knownIdx.at(-1)!).toFixed(1)},${y(0)}L${x(knownIdx[0]!).toFixed(1)},${y(0)}Z`;
  const ticks = [0, top / 2, top];
  const labels = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const compact = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const nearest = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = knownIdx[0]!;
    for (const i of knownIdx) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    return best;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const pos = active === null ? knownIdx.length - 1 : knownIdx.indexOf(active);
    // Days run left to right in every language (a time axis), so the arrows follow the drawing.
    const next = e.key === "Home" ? 0 : e.key === "End" ? knownIdx.length - 1 : pos + (e.key === "ArrowRight" ? 1 : -1);
    setActive(knownIdx[Math.max(0, Math.min(knownIdx.length - 1, next))]!);
  };
  const point = active === null ? null : points[active]!;
  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active) - 72, 0), width - 144);

  return (
    <div ref={box} className="relative" dir="ltr" data-testid="history-chart">
      <svg
        width={width}
        height={H}
        viewBox={`0 0 ${width} ${H}`}
        className="block text-primary outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        role="img"
        tabIndex={0}
        aria-label={`${fill(s.chartLabel, {
          first: day(points[knownIdx[0]!]!.day),
          last: day(points[knownIdx.at(-1)!]!.day),
          from: usd(points[knownIdx[0]!]!.usd!),
          to: usd(points[knownIdx.at(-1)!]!.usd!),
        })} ${s.chartKeys}`}
        onPointerMove={(e: PointerEvent) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        <defs>
          <linearGradient id="history-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t} className="text-muted-foreground">
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity="0.2" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="currentColor">
              {compact.format(t)}
            </text>
          </g>
        ))}
        {labels.map((i) => (
          <text
            key={i}
            x={x(i)}
            y={H - 6}
            fontSize="11"
            textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
            className="text-muted-foreground"
            fill="currentColor"
          >
            {day(points[i]!.day)}
          </text>
        ))}
        <path d={area} fill="url(#history-fill)" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) =>
          p.usd !== null && flows.includes(p.day) ? (
            <circle
              key={p.day}
              cx={x(i)}
              cy={y(p.usd)}
              r="5"
              className="text-high"
              stroke="currentColor"
              style={{ fill: "var(--background)" }}
              strokeWidth="2"
            />
          ) : null,
        )}
        {point && point.usd !== null && (
          <>
            <line x1={x(active!)} x2={x(active!)} y1={PAD.top} y2={y(0)} stroke="currentColor" strokeOpacity="0.4" />
            <circle cx={x(active!)} cy={y(point.usd)} r="4" fill="currentColor" />
          </>
        )}
      </svg>
      {point && point.usd !== null && (
        <div
          className="pointer-events-none absolute w-36 rounded-lg border border-border bg-popover p-2 text-xs shadow-lg"
          style={{ left: tipLeft, top: 0 }}
          data-testid="history-tooltip"
        >
          <p className="text-muted-foreground">{day(point.day)}</p>
          <p className="font-semibold tabular-nums">{usd(point.usd)}</p>
          {flows.includes(point.day) && point.flowUsd != null && (
            <p className="text-high tabular-nums">
              {point.flowUsd > 0 ? s.deposit : s.withdrawal} {signed(point.flowUsd)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
