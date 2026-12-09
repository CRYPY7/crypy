"use client";

import { Check, Copy, ExternalLink, Info, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatAmount, shortenId } from "@/lib/format/amount";
import {
  FALLBACK_ERRORS,
  type HolderRole,
  type HolderSource,
  concentrationSummary,
  firstSource,
} from "@/lib/holder-snapshot/fallback";
import type { HolderLabel, HolderRow, HolderType, SnapshotSummary } from "@/lib/holder-snapshot/replay";
import { TOP_HOLDERS_SHOWN, countsForConcentration, isWhale, whales } from "@/lib/holder-snapshot/top-holders";
import { cn } from "@/lib/utils";

export interface TopHoldersStrings {
  intro: string;
  introBig: string;
  start: string;
  starting: string;
  cost: string;
  costFree: string;
  queued: string;
  running: string;
  top10: string;
  top10Net: string;
  top10Note: string;
  top10Unknown: string;
  holders: string;
  shared: string;
  sourceSnapshot: string;
  sourceGoPlus: string;
  switched: string;
  goplusFigure: string;
  rank: string;
  address: string;
  share: string;
  amount: string;
  what: string;
  copy: string;
  copied: string;
  fullList: string;
  labelsNote: string;
  otherActive: string;
  noList: string;
  explorerLink: string;
  snapshotLink: string;
  roles: Record<HolderRole, string>;
  labels: Record<HolderLabel, string>;
  types: Record<HolderType, string>;
  errors: Record<string, string>;
  whales: { label: string; some: string; none: string; note: string };
}

type Row = HolderRow & { role?: HolderRole | null; checked?: boolean };

interface Done {
  source: HolderSource;
  block: string;
  rows: Row[];
  holderCount: number | null;
  /** GoPlus: when its list was made (ms). */
  listedAt?: number;
  shared?: boolean;
  /** Why the snapshot wasn't used (shown above a GoPlus list). */
  note?: string;
}

type View =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "running"; transfers: number; queued: boolean }
  | { kind: "done"; data: Done }
  /** Nothing could be read: a calm note, the explorer's list, and (unless the token is too big) Holder Snapshot. */
  | { kind: "none"; note?: string; tooBig: boolean };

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

function CopyAddress({ value, label, copiedLabel }: { value: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={label}
      aria-label={copied ? copiedLabel : label}
      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked: the address is in the link's title.
        }
      }}
    >
      {copied ? (
        <Check className="size-3.5 text-low" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
    </button>
  );
}

/** A muted note with an icon (limits and failures are information, not alarms). */
function Note({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground" role="status" data-testid={testId}>
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Token page, Security tab (F-065, task 8): the largest holders now. Tokens a Holder Snapshot can read (up to 150,000
 * transfers) get CRYPY's own list, started on click (the plan's daily snapshot applies). Bigger tokens, and any
 * snapshot that can't run, get GoPlus's list of the largest holders with every balance read on-chain now: free, never
 * a daily snapshot. If neither is available, a calm note links to the explorer's holder list.
 */
export function TopHoldersClient({
  s,
  chain,
  token,
  locale,
  addressHref,
  fullHref,
  explorerHref,
  holderCount,
  snapshotAvailable,
  knownTooBig,
  owner,
  creator,
  decimals,
  symbol,
}: {
  s: TopHoldersStrings;
  chain: string;
  token: string;
  locale: string;
  /** Address page path with "{address}" to fill in. */
  addressHref: string;
  fullHref: string;
  explorerHref: string | null;
  holderCount: number | null;
  snapshotAvailable: boolean;
  knownTooBig: boolean;
  owner: string | null;
  creator: string | null;
  decimals: number;
  symbol: string;
}) {
  const [view, setView] = useState<View>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const first = firstSource({ holderCount, knownTooBig, snapshotAvailable });
  const percent = (share: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: share < 0.001 ? 4 : 2 }).format(share);
  const roleOf = (address: string): HolderRole | null => {
    const a = address.toLowerCase();
    return a === owner?.toLowerCase() ? "owner" : a === creator?.toLowerCase() ? "creator" : null;
  };

  const fromGoPlus = async (note?: string, tooBig = true) => {
    setView({ kind: "starting" });
    const d = await api<
      | { status: "ok"; listedAt: number; block: string; holderCount: number | null; rows: Row[] }
      | { status: "unavailable" }
    >("/api/v1/token-holders", { method: "POST", body: JSON.stringify({ chain, token }) });
    if (!d || d.status !== "ok" || d.rows.length === 0) return setView({ kind: "none", note, tooBig });
    setView({
      kind: "done",
      data: { source: "goplus", block: d.block, rows: d.rows, holderCount: d.holderCount, listedAt: d.listedAt, note },
    });
  };

  /** A snapshot that can't be used: GoPlus's list instead, saying why (and that nothing was counted). */
  const fallBack = (error: string, values: Record<string, string | number> = {}) => {
    const why = fill(s.errors[error] ?? s.errors.error!, values);
    if (FALLBACK_ERRORS.has(error) || error === "daily") return void fromGoPlus(why, error === "too-many");
    setView({ kind: "none", note: why, tooBig: false });
  };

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
      if (!d) return setView({ kind: "none", note: s.errors.lost, tooBig: false });
      const jobToken = typeof d.token === "string" ? d.token : d.token.address;
      if (jobToken.toLowerCase() !== token.toLowerCase())
        return setView({ kind: "none", note: s.otherActive, tooBig: false });
      if (d.status === "queued" || d.status === "running") {
        setView({ kind: "running", transfers: d.transfers ?? 0, queued: d.status === "queued" });
        timer.current = setTimeout(tick, POLL_MS);
        return;
      }
      if (d.status === "failed" || !d.summary || !d.rows) return fallBack(d.error ?? "error");
      setView({
        kind: "done",
        data: { source: "snapshot", block: d.block, rows: d.rows, holderCount: d.summary.holders, shared },
      });
    };
    void tick();
  };

  const start = async () => {
    if (first === "goplus") return fromGoPlus(undefined, true);
    setView({ kind: "starting" });
    const answer = await api<{ id?: string; shared?: boolean; refused?: string; perDay?: number; resetsAt?: string }>(
      "/api/v1/holder-snapshots",
      { method: "POST", body: JSON.stringify({ chain, token }) },
    );
    if (!answer) return fromGoPlus(s.errors.network);
    if (answer.refused === "active" && answer.id) return follow(answer.id, false);
    if (answer.refused || !answer.id) {
      const time = answer.resetsAt ? new Date(answer.resetsAt).toISOString().slice(11, 16) : "00:00";
      return fallBack(answer.refused ?? "error", { perDay: answer.perDay ?? 0, time });
    }
    follow(answer.id, !!answer.shared);
  };

  if (view.kind === "idle" || view.kind === "starting" || view.kind === "running") {
    const busy = view.kind !== "idle";
    return (
      <div className="flex flex-col gap-2 text-sm" data-testid="top-holders-start" data-source={first}>
        <p className="text-muted-foreground">{first === "snapshot" ? s.intro : s.introBig}</p>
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
        <p className="text-xs text-muted-foreground" data-testid="top-holders-cost">
          {first === "snapshot" ? s.cost : s.costFree}
        </p>
      </div>
    );
  }

  if (view.kind === "none") {
    return (
      <div className="flex flex-col gap-2 text-sm" data-testid="top-holders-none">
        {view.note && <Note testId="top-holders-error">{view.note}</Note>}
        <Note>{s.noList}</Note>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {explorerHref && (
            <a
              href={explorerHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
              data-testid="top-holders-explorer"
            >
              {s.explorerLink}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
          {!view.tooBig && snapshotAvailable && (
            <a href={fullHref} className="text-primary hover:underline">
              {s.snapshotLink}
            </a>
          )}
        </div>
      </div>
    );
  }

  const { data } = view;
  const shown = data.rows.slice(0, TOP_HOLDERS_SHOWN);
  const top = concentrationSummary(data.rows);
  const whaleCount = whales(data.rows);
  const maxShare = Math.max(0.0001, ...shown.map((r) => r.share ?? 0));
  const time = (ms: number) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
  return (
    <div className="flex flex-col gap-3 text-sm" data-testid="top-holders" data-source={data.source}>
      {data.note && <Note testId="top-holders-switched">{fill(s.switched, { reason: data.note })}</Note>}
      <div className="rounded-xl border bg-background px-3 py-2.5">
        <p className="font-semibold" data-testid="top-holders-top10">
          {top.gross === null
            ? s.top10Unknown
            : fill(s.top10, { count: Math.min(10, data.rows.length), share: percent(top.gross) })}
          {top.net !== null && top.skipped > 0 && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {fill(s.top10Net, { share: percent(top.net) })}
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground">{s.top10Note}</p>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums" data-testid="top-holders-source">
          {data.source === "goplus"
            ? fill(s.sourceGoPlus, { count: data.rows.length, time: time(data.listedAt ?? 0), block: data.block })
            : fill(s.sourceSnapshot, { block: data.block })}
          {data.holderCount !== null && <> · {fill(s.holders, { count: data.holderCount.toLocaleString(locale) })}</>}
          {data.shared ? ` · ${s.shared}` : ""}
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
        <table className="w-full min-w-[34rem] text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1.5 pe-2 text-start font-normal">{s.rank}</th>
              <th className="py-1.5 pe-2 text-start font-normal">{s.address}</th>
              <th className="py-1.5 pe-2 text-start font-normal">{s.share}</th>
              <th className="py-1.5 text-end font-normal">{s.amount}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const role = r.role ?? roleOf(r.address);
              const tags = [
                r.label
                  ? r.labelName?.toLowerCase().startsWith(s.labels[r.label].toLowerCase())
                    ? r.labelName
                    : [s.labels[r.label], r.labelName].filter(Boolean).join(": ")
                  : null,
                !r.label && isWhale(r) ? s.whales.label : null,
                !r.label && !isWhale(r) && r.type ? s.types[r.type] : null,
                role ? s.roles[role] : null,
              ].filter((x): x is string => !!x);
              return (
                <tr
                  key={r.address}
                  className={cn("border-t align-top", !countsForConcentration(r) && "text-muted-foreground")}
                  data-testid="top-holder-row"
                  data-label={r.label ?? r.type ?? "unknown"}
                >
                  <td className="py-2 pe-2 tabular-nums">{r.rank}</td>
                  <td className="py-2 pe-2">
                    <div className="flex items-center gap-1">
                      <a
                        href={addressHref.replace("{address}", r.address)}
                        className="technical text-primary hover:underline"
                        dir="ltr"
                        title={r.address}
                      >
                        {shortenId(r.address)}
                      </a>
                      <CopyAddress value={r.address} label={s.copy} copiedLabel={s.copied} />
                    </div>
                    {tags.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="w-36 py-2 pe-2">
                    <div className="flex items-center gap-2">
                      <span className="w-16 shrink-0 tabular-nums">{r.share === null ? "—" : percent(r.share)}</span>
                      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(2, ((r.share ?? 0) / maxShare) * 100)}%` }}
                        />
                      </span>
                    </div>
                  </td>
                  <td className="py-2 text-end whitespace-nowrap tabular-nums">
                    {r.balance ? (
                      `${formatAmount(r.balance, decimals, locale, 0)} ${symbol}`
                    ) : (
                      <span className="text-muted-foreground" title={s.goplusFigure}>
                        —
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{s.labelsNote}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {data.source === "snapshot" ? (
          <a href={fullHref} className="text-primary hover:underline">
            {s.fullList}
          </a>
        ) : (
          explorerHref && (
            <a
              href={explorerHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              {s.explorerLink}
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          )
        )}
      </div>
    </div>
  );
}
