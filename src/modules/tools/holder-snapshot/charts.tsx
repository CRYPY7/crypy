"use client";

import type { HolderCharts } from "@/lib/holder-snapshot/charts";
import { Panel, fill } from "../shared/ui";
import type { HolderSnapshotStrings } from "./widget";

/**
 * Holder charts (F-066, F-067) under a finished snapshot: how the supply is spread, and the holder count over time.
 * Plain markup and one SVG line (no chart library), built from numbers the snapshot already has.
 */
export function SnapshotCharts({
  s,
  charts,
  locale,
}: {
  s: HolderSnapshotStrings["charts"];
  charts: HolderCharts;
  locale: string;
}) {
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
  const growth = charts.growth;
  const first = growth[0];
  const last = growth[growth.length - 1];
  const max = Math.max(1, ...growth.map((p) => p.holders));
  const line = growth
    .map((p, i) => `${growth.length === 1 ? 0 : (i / (growth.length - 1)) * 300},${120 - (p.holders / max) * 112}`)
    .join(" ");
  const day = (d: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="snapshot-charts">
      <Panel className="flex flex-col gap-3">
        <h3 className="font-sans text-base font-semibold">{s.distributionTitle}</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="py-1 text-start font-normal">
                {s.groupCol}
              </th>
              <th scope="col" className="py-1 text-end font-normal">
                {s.holdersCol}
              </th>
              <th scope="col" className="py-1 text-end font-normal" style={{ width: "45%" }}>
                {s.shareCol}
              </th>
            </tr>
          </thead>
          <tbody>
            {charts.distribution.map((b) => (
              <tr key={b.id} className="border-t">
                <th scope="row" className="py-2 text-start font-normal">
                  {s.buckets[b.id]}
                </th>
                <td className="py-2 text-end tabular-nums">{number.format(b.holders)}</td>
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 flex-1">
                      <span
                        className="block h-full rounded bg-primary"
                        style={{ width: `${Math.round((b.share ?? 0) * 100)}%` }}
                      />
                    </span>
                    <span className="w-16 text-end tabular-nums">
                      {b.share === null ? "—" : percent.format(b.share)}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">{s.distributionNote}</p>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h3 className="font-sans text-base font-semibold">{s.growthTitle}</h3>
        {growth.length < 2 || !first || !last ? (
          <p className="text-sm text-muted-foreground">{s.noGrowth}</p>
        ) : (
          <>
            <svg
              viewBox="0 0 300 120"
              preserveAspectRatio="none"
              className="h-40 w-full text-primary"
              role="img"
              aria-label={fill(s.growthLabel, {
                first: day(first.day),
                last: day(last.day),
                from: number.format(first.holders),
                to: number.format(last.holders),
              })}
              data-testid="snapshot-growth"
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
              <span>
                {day(first.day)} · {number.format(first.holders)}
              </span>
              <span>
                {day(last.day)} · {number.format(last.holders)}
              </span>
            </div>
          </>
        )}
        <p className="text-xs text-muted-foreground">{s.growthNote}</p>
      </Panel>
    </div>
  );
}
