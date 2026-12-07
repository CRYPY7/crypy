"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { shortenId } from "@/lib/format/amount";
import type { HolderLabel, HolderRow, HolderType, SnapshotSummary } from "@/lib/holder-snapshot/replay";
import {
  TOP_HOLDERS_SHOWN,
  concentration,
  countsForConcentration,
  isWhale,
  whales,
} from "@/lib/holder-snapshot/top-holders";
import { cn } from "@/lib/utils";

export interface TopHoldersStrings {
  intro: string;
  start: string;
  starting: string;
  cost: string;
  queued: string;
  running: string;
  top10: string;
  top10Note: string;
  top10Unknown: string;
  holders: string;
  block: string;
  shared: string;
  rank: string;
  address: string;
  share: string;
  what: string;
  fullList: string;
  labelsNote: string;
  otherActive: string;
  labels: Record<HolderLabel, string>;
  types: Record<HolderType, string>;
  errors: Record<string, string>;
  whales: { label: string; some: string; none: string; note: string };
}

interface Done {
  token: string;
  block: string;
  summary: SnapshotSummary;
  rows: HolderRow[];
}

type View =
  | { kind: "idle"; error?: string }
  | { kind: "starting" }
  | { kind: "running"; transfers: number; queued: boolean }
  | { kind: "done"; data: Done; shared: boolean };

const POLL_MS = 2_000;
/** The preview everyone gets (no unlock needed) covers this many rows. */
const READ_ROWS = 50;

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? String(values[key]) : m));
}

async function api<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const response = await fetch(url, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
    const json = (await response.json()) as { ok: boolean; data?: T };
    return json.ok ? (json.data ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * Token page, Security tab (F-065): the 20 largest holders now, from a Holder Snapshot (started or shared on click,
 * so the plan's daily snapshot limit applies), with labels and the top-10 share without pools, burns and lockers.
 */
export function TopHoldersClient({
  s,
  chain,
  token,
  locale,
  addressHref,
  fullHref,
}: {
  s: TopHoldersStrings;
  chain: string;
  token: string;
  locale: string;
  /** Address page path with "{address}" to fill in. */
  addressHref: string;
  fullHref: string;
}) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const percent = (share: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: share < 0.001 ? 4 : 2 }).format(share);

  const follow = (id: string, shared: boolean) => {
    const tick = async () => {
      const d = await api<{
        status: string;
        token: string | { address: string };
        transfers?: number;
        error?: string;
        block: string;
        summary?: SnapshotSummary;
        rows?: HolderRow[];
      }>(`/api/v1/holder-snapshots/${id}?limit=${READ_ROWS}`);
      if (!d) return setView({ kind: "idle", error: s.errors.lost });
      const jobToken = typeof d.token === "string" ? d.token : d.token.address;
      if (jobToken.toLowerCase() !== token.toLowerCase()) return setView({ kind: "idle", error: s.otherActive });
      if (d.status === "queued" || d.status === "running") {
        setView({ kind: "running", transfers: d.transfers ?? 0, queued: d.status === "queued" });
        timer.current = setTimeout(tick, POLL_MS);
        return;
      }
      if (d.status === "failed" || !d.summary || !d.rows)
        return setView({ kind: "idle", error: s.errors[d.error ?? "error"] ?? s.errors.error });
      setView({ kind: "done", shared, data: { token: jobToken, block: d.block, summary: d.summary, rows: d.rows } });
    };
    void tick();
  };

  const start = async () => {
    setView({ kind: "starting" });
    const answer = await api<{ id?: string; shared?: boolean; refused?: string; perDay?: number; resetsAt?: string }>(
      "/api/v1/holder-snapshots",
      { method: "POST", body: JSON.stringify({ chain, token }) },
    );
    if (!answer) return setView({ kind: "idle", error: s.errors.network });
    if (answer.refused === "active" && answer.id) return follow(answer.id, false);
    if (answer.refused || !answer.id) {
      const time = answer.resetsAt ? new Date(answer.resetsAt).toISOString().slice(11, 16) : "00:00";
      const template = (answer.refused && s.errors[answer.refused]) || s.errors.error;
      return setView({ kind: "idle", error: fill(template, { perDay: answer.perDay ?? 0, time }) });
    }
    follow(answer.id, !!answer.shared);
  };

  if (view.kind !== "done") {
    const busy = view.kind === "starting" || view.kind === "running";
    return (
      <div className="flex flex-col gap-2 text-sm" data-testid="top-holders-start">
        <p className="text-muted-foreground">{s.intro}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={start}
            disabled={busy}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {busy ? s.starting : s.start}
          </button>
          {view.kind === "running" && (
            <span role="status" className="text-xs text-muted-foreground">
              {view.queued ? s.queued : fill(s.running, { transfers: view.transfers.toLocaleString(locale) })}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{s.cost}</p>
        {view.kind === "idle" && view.error && (
          <p role="alert" className="text-sm text-high" data-testid="top-holders-error">
            {view.error}
          </p>
        )}
      </div>
    );
  }

  const { data } = view;
  const shown = data.rows.slice(0, TOP_HOLDERS_SHOWN);
  const top = concentration(data.rows);
  const whaleCount = whales(data.rows);
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="top-holders">
      <div className="rounded-xl border bg-background px-3 py-2.5">
        <p className="font-semibold" data-testid="top-holders-top10">
          {top.share === null ? s.top10Unknown : fill(s.top10, { share: percent(top.share) })}
        </p>
        <p className="text-xs text-muted-foreground">{s.top10Note}</p>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          {fill(s.holders, { count: data.summary.holders.toLocaleString(locale) })} ·{" "}
          {fill(s.block, { block: data.block })}
          {view.shared ? ` · ${s.shared}` : ""}
        </p>
        <p className="mt-1 text-xs" data-testid="top-holders-whales">
          {whaleCount.count === 0
            ? s.whales.none
            : fill(s.whales.some, {
                count: whaleCount.count.toLocaleString(locale),
                share: percent(whaleCount.share),
              })}{" "}
          <span className="text-muted-foreground">{s.whales.note}</span>
        </p>
      </div>
      <div className="overflow-x-auto" role="group" tabIndex={0} aria-label={s.address}>
        <table className="w-full text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 pe-2 text-start font-normal">{s.rank}</th>
              <th className="py-1 pe-2 text-start font-normal">{s.address}</th>
              <th className="py-1 pe-2 text-end font-normal">{s.share}</th>
              <th className="py-1 text-start font-normal">{s.what}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.address}
                className={cn("border-t", !countsForConcentration(r) && "text-muted-foreground")}
                data-testid="top-holder-row"
                data-label={r.label ?? r.type ?? "unknown"}
              >
                <td className="py-1 pe-2 tabular-nums">{r.rank}</td>
                <td className="py-1 pe-2">
                  <a
                    href={addressHref.replace("{address}", r.address)}
                    className="technical text-primary hover:underline"
                    dir="ltr"
                    title={r.address}
                  >
                    {shortenId(r.address)}
                  </a>
                </td>
                <td className="py-1 pe-2 text-end tabular-nums">{r.share === null ? "—" : percent(r.share)}</td>
                <td className="py-1">
                  {r.label
                    ? [s.labels[r.label], r.labelName].filter(Boolean).join(": ")
                    : isWhale(r)
                      ? s.whales.label
                      : r.type
                        ? s.types[r.type]
                        : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{s.labelsNote}</p>
      <a href={fullHref} className="text-xs text-primary hover:underline">
        {s.fullList}
      </a>
    </div>
  );
}
