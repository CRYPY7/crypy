"use client";

import { useState } from "react";
import { numberFormat } from "@/lib/format/intl";
import { chartScale, shortDate } from "@/lib/statement/present";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import type { StatementView } from "@/lib/statement/view";
import { fill } from "../shared/ui";

const W = 1000;
const H = 200;

/** The balance at the end of each day as a step line. Pointing at it shows that day's balance. */
export function BalanceChart({
  s,
  view,
  locale,
  amount,
}: {
  s: WalletStatementStrings;
  view: StatementView;
  locale: string;
  amount: (raw: string) => string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const { values, top, ticks } = chartScale(view.chart, view.decimals);
  const last = values.length - 1;
  const short = shortDate(view);
  const x = (i: number) => (i / last) * W;
  const y = (v: number) => H - (v / top) * H;
  const line = values.reduce((d, v, i) => (i === 0 ? `M0 ${y(v)}` : `${d}H${x(i)}V${y(v)}`), "");
  const compact = numberFormat(locale, { notation: "compact", maximumSignificantDigits: 3 });
  const point = at === null ? null : view.chart[at]!;
  const known = (raw: string | null) => (raw === null ? s.result.unknown : amount(raw));
  return (
    <figure className="min-w-0" data-testid="statement-chart">
      <figcaption className="mb-3 flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground">
        <span>{fill(s.result.balance, { symbol: view.symbol })}</span>
        <span className="text-foreground tabular-nums" aria-hidden="true">
          {point && `${short(point.day, locale)}: ${amount(point.balance)}`}
        </span>
      </figcaption>
      {/* A chart of dates reads left to right in every language. */}
      <div dir="ltr" className="grid grid-cols-[2.75rem_1fr] gap-x-2 text-xs text-muted-foreground">
        <div className="relative h-40">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute end-0 -translate-y-1/2 whitespace-nowrap tabular-nums"
              style={{ top: `${(1 - tick / top) * 100}%` }}
            >
              {compact.format(tick)}
            </span>
          ))}
        </div>
        <div
          className="relative h-40"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setAt(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last));
          }}
          onPointerLeave={() => setAt(null)}
        >
          <svg
            role="img"
            aria-label={fill(s.result.chartLabel, {
              opening: known(view.opening),
              closing: known(view.closing),
              symbol: view.symbol,
            })}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full text-primary"
            overflow="visible"
          >
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={0}
                x2={W}
                y1={y(tick)}
                y2={y(tick)}
                style={{ stroke: "var(--border)" }}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={`${line}V${H}H0Z`} fill="currentColor" opacity={0.13} />
            <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />
            {at !== null && (
              <line
                x1={x(at)}
                x2={x(at)}
                y1={0}
                y2={H}
                stroke="currentColor"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        </div>
        <span />
        <div className="mt-2 flex justify-between">
          <span>{short(view.chart[0]!.day, locale)}</span>
          <span>{short(view.chart[last]!.day, locale)}</span>
        </div>
      </div>
    </figure>
  );
}
