"use client";

import { ProLockedLink } from "@/components/plans/pro-locked";
import { Download, Loader2, Lock, Search, Users } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { buttonVariants } from "@/components/ui/button";
import type enMessages from "@/../messages/en.json";
import { buildXlsx } from "@/lib/export/xlsx";
import { formatAmount, shortenId } from "@/lib/format/amount";
import type { HolderCharts } from "@/lib/holder-snapshot/charts";
import { type HolderRow, type SnapshotSummary } from "@/lib/holder-snapshot/replay";
import { isWhale, whales } from "@/lib/holder-snapshot/top-holders";
import { usePlan } from "@/lib/plans/use-plan";
import { cn } from "@/lib/utils";
import { plainAmount, safeCell } from "../batch-balance/results";
import { Panel, fill, inputClass } from "../shared/ui";
import { SnapshotCharts } from "./charts";

export type HolderSnapshotStrings = (typeof enMessages)["utilities"]["holderSnapshot"];

export interface SnapshotChain {
  key: string;
  name: string;
}

type At = "now" | "date" | "block";
type ErrorKey = keyof HolderSnapshotStrings["errors"];

interface DoneData {
  id: string;
  chain: string;
  block: string;
  token: { address: string; name: string | null; symbol: string | null; decimals: number };
  summary: SnapshotSummary;
  checked: boolean;
  unlocked: boolean;
  unlockCredits: number;
  tier: "visitor" | "free" | "pro";
  scanCredits: number;
  rows: HolderRow[];
  /** Holder charts: sent with the full list only (Pro or unlocked). */
  charts: HolderCharts | null;
}

type View =
  | { kind: "form"; error?: string; notice?: string }
  | { kind: "starting" }
  | { kind: "running"; id: string; transfers: number; queued: boolean; shared: boolean }
  | { kind: "done"; data: DoneData; shared: boolean }
  | { kind: "failed"; message: string };

const STORE = "crypy:holder-snapshot";
const POLL_MS = 1_500;
const PAGE = 2_000;
const SHOWN_STEP = 100;

async function api<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const response = await fetch(url, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
    const json = (await response.json()) as { ok: boolean; data?: T; error?: { code: string } };
    if (!json.ok) return response.status === 404 ? ({ notFound: true } as T) : null;
    return json.data ?? null;
  } catch {
    return null;
  }
}

/**
 * Holder Snapshot: every holder of a token at a block. The server reads the token's transfer history (a job that
 * takes seconds to minutes); the page follows it, then shows the count and the 50 largest holders, or the full list
 * for Pro and after an unlock with scan credits. Exports are built in the browser from the full list.
 */
export function HolderSnapshotWidget({
  s,
  chains,
  locale,
  proHref,
}: {
  s: HolderSnapshotStrings;
  chains: SnapshotChain[];
  locale: string;
  proHref: string;
}) {
  const id = useId();
  const plan = usePlan();
  const [chain, setChain] = useState(chains[0]?.key ?? "ethereum");
  const [token, setToken] = useState("");
  const [at, setAt] = useState<At>("now");
  const [date, setDate] = useState("");
  const [block, setBlock] = useState("");
  const [view, setView] = useState<View>({ kind: "form" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainName = (key: string) => chains.find((c) => c.key === key)?.name ?? key;

  const follow = useCallback(
    (jobId: string, shared: boolean) => {
      const tick = async () => {
        const data = await api<
          | (Partial<DoneData> & { status: string; transfers?: number; error?: string; notFound?: boolean })
          | { notFound: true }
        >(`/api/v1/holder-snapshots/${jobId}?limit=${PAGE}`);
        if (!data) {
          timer.current = setTimeout(tick, POLL_MS * 2);
          return;
        }
        if ("notFound" in data && data.notFound) {
          sessionStorage.removeItem(STORE);
          setView({ kind: "failed", message: s.errors.lost });
          return;
        }
        const d = data as Partial<DoneData> & { status: string; transfers?: number; error?: string };
        if (d.status === "queued" || d.status === "running") {
          setView({ kind: "running", id: jobId, transfers: d.transfers ?? 0, queued: d.status === "queued", shared });
          timer.current = setTimeout(tick, POLL_MS);
          return;
        }
        if (d.status === "failed") {
          sessionStorage.removeItem(STORE);
          const key = (d.error ?? "error") as ErrorKey;
          setView({ kind: "failed", message: s.errors[key] ?? s.errors.error });
          return;
        }
        setView({ kind: "done", data: d as DoneData, shared });
      };
      void tick();
    },
    [s],
  );

  useEffect(() => {
    // Links from token pages carry ?chain=…&token=… (read here, so the page itself stays static).
    const params = new URLSearchParams(window.location.search);
    const linkedChain = params.get("chain");
    const linkedToken = params.get("token");
    // Reading the URL once on arrival; the form then shows what was opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (linkedChain && chains.some((c) => c.key === linkedChain)) setChain(linkedChain);
    if (linkedToken && /^0x[0-9a-fA-F]{40}$/.test(linkedToken)) setToken(linkedToken);
    const saved = sessionStorage.getItem(STORE);
    if (saved && /^[0-9a-f]{32}$/.test(saved)) follow(saved, false);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [follow, chains]);

  const start = async () => {
    const value = token.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) return setView({ kind: "form", error: s.errors.token });
    let when: { time: number } | { block: string } | undefined;
    if (at === "date") {
      const time = Date.parse(`${date}:00Z`);
      if (!date || Number.isNaN(time)) return setView({ kind: "form", error: s.errors.dateMissing });
      when = { time: Math.floor(time / 1000) };
    } else if (at === "block") {
      if (!/^\d{1,12}$/.test(block.trim())) return setView({ kind: "form", error: s.errors.blockMissing });
      when = { block: block.trim() };
    }
    setView({ kind: "starting" });
    const answer = await api<{ id?: string; shared?: boolean; refused?: string; perDay?: number; resetsAt?: string }>(
      "/api/v1/holder-snapshots",
      { method: "POST", body: JSON.stringify({ chain, token: value, ...(when ? { at: when } : {}) }) },
    );
    if (!answer) return setView({ kind: "form", error: s.errors.network });
    if (answer.refused === "active" && answer.id) {
      sessionStorage.setItem(STORE, answer.id);
      setView({ kind: "running", id: answer.id, transfers: 0, queued: true, shared: false });
      follow(answer.id, false);
      return;
    }
    if (answer.refused) {
      const time = answer.resetsAt ? new Date(answer.resetsAt).toISOString().slice(11, 16) : "00:00";
      const key = answer.refused as ErrorKey;
      const template = key === "daily" && !answer.perDay ? s.needSignIn : (s.errors[key] ?? s.errors.error);
      return setView({ kind: "form", error: fill(template, { perDay: answer.perDay ?? 0, time }) });
    }
    sessionStorage.setItem(STORE, answer.id!);
    follow(answer.id!, !!answer.shared);
  };

  const reset = () => {
    if (timer.current) clearTimeout(timer.current);
    sessionStorage.removeItem(STORE);
    setView({ kind: "form" });
  };

  if (view.kind === "done") {
    return (
      <SnapshotResult
        key={`${view.data.id}-${view.data.unlocked}`}
        s={s}
        data={view.data}
        shared={view.shared}
        chainName={chainName(view.data.chain)}
        locale={locale}
        proHref={proHref}
        exports={plan.limits.richExports}
        onAgain={reset}
        onUnlocked={() => follow(view.data.id, view.shared)}
      />
    );
  }

  const busy = view.kind === "starting" || view.kind === "running";
  return (
    <Panel className="flex flex-col gap-4" data-testid="holder-snapshot">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{s.network}</span>
          <select
            value={chain}
            onChange={(e) => setChain(e.target.value)}
            disabled={busy}
            className={cn(inputClass, "py-2.5")}
          >
            {chains.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{s.token}</span>
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            disabled={busy}
            placeholder={s.tokenPlaceholder}
            spellCheck={false}
            dir="ltr"
            aria-invalid={view.kind === "form" && !!view.error && !/^0x[0-9a-fA-F]{40}$/.test(token.trim())}
            className={cn(inputClass, "technical py-2.5")}
          />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2" disabled={busy}>
        <legend className="mb-1 text-sm font-medium">{s.at}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {(["now", "date", "block"] as const).map((value) => (
            <label key={value} className="flex items-center gap-2">
              <input type="radio" name={`${id}-at`} checked={at === value} onChange={() => setAt(value)} />
              {s[value]}
            </label>
          ))}
        </div>
        {at === "date" && (
          <label className="flex max-w-xs flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">{s.dateLabel}</span>
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={cn(inputClass, "py-2")}
            />
          </label>
        )}
        {at === "block" && (
          <label className="flex max-w-xs flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">{s.blockLabel}</span>
            <input
              inputMode="numeric"
              value={block}
              onChange={(e) => setBlock(e.target.value)}
              className={cn(inputClass, "technical py-2")}
              dir="ltr"
            />
          </label>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy}
          className={buttonVariants({ size: "lg" })}
          data-testid="snapshot-start"
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Users aria-hidden="true" />}
          {view.kind === "starting" ? s.starting : s.start}
        </button>
        <p className="text-xs text-muted-foreground">
          {plan.limits.snapshotsPerDay === 0 ? s.needSignIn : fill(s.perDay, { count: plan.limits.snapshotsPerDay })}
        </p>
      </div>
      {view.kind === "running" && (
        <p role="status" className="text-sm text-muted-foreground" data-testid="snapshot-progress">
          {view.queued
            ? s.queued
            : fill(s.running, { transfers: new Intl.NumberFormat(locale).format(view.transfers) })}
        </p>
      )}
      {view.kind === "form" && view.error && (
        <p role="alert" className="text-sm text-critical">
          {view.error}
        </p>
      )}
      {view.kind === "failed" && (
        <p role="alert" className="text-sm text-critical">
          {view.message}
        </p>
      )}
    </Panel>
  );
}

function SnapshotResult({
  s,
  data,
  shared,
  chainName,
  locale,
  proHref,
  exports,
  onAgain,
  onUnlocked,
}: {
  s: HolderSnapshotStrings;
  data: DoneData;
  shared: boolean;
  chainName: string;
  locale: string;
  proHref: string;
  exports: boolean;
  onAgain: () => void;
  onUnlocked: () => void;
}) {
  const [walletsOnly, setWalletsOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(SHOWN_STEP);
  const [rows, setRows] = useState<HolderRow[]>(data.rows);
  const [loadingAll, setLoadingAll] = useState<{ done: number } | null>(null);
  const [unlock, setUnlock] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
  const { decimals, symbol } = data.token;
  const total = data.summary.holders;

  /** Every row (the list may be longer than one page). */
  const allRows = useCallback(async (): Promise<HolderRow[] | null> => {
    let list = rows;
    while (list.length < total) {
      setLoadingAll({ done: list.length });
      const page = await api<{ rows: HolderRow[] }>(
        `/api/v1/holder-snapshots/${data.id}?offset=${list.length}&limit=${PAGE}`,
      );
      if (!page?.rows?.length) return null;
      list = [...list, ...page.rows];
    }
    setRows(list);
    setLoadingAll(null);
    return list;
  }, [rows, total, data.id]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) => (!walletsOnly || (r.type !== "contract" && !r.label)) && (!q || r.address.toLowerCase().includes(q)),
    );
  }, [rows, walletsOnly, query]);

  const exportAs = async (format: "csv" | "xlsx" | "json") => {
    const list = await allRows();
    if (!list) {
      setLoadingAll(null);
      return setUnlock({ busy: false, error: s.export.failed });
    }
    const chosen = list.filter((r) => !walletsOnly || (r.type !== "contract" && !r.label));
    const typeText = (r: HolderRow) => (r.type ? s.types[r.type] : "");
    const labelText = (r: HolderRow) => (r.label ? [s.labels[r.label], r.labelName].filter(Boolean).join(": ") : "");
    const head = [s.csv.rank, s.csv.address, s.csv.balance, s.csv.share, s.csv.type, s.csv.label];
    const name = `crypy-holders-${(symbol ?? "token").replace(/[^\w.-]/g, "")}-${data.chain}-${data.block}`;
    let blob: Blob;
    if (format === "json") {
      blob = new Blob(
        [
          JSON.stringify(
            {
              chain: data.chain,
              block: data.block,
              token: data.token,
              summary: data.summary,
              holders: chosen.map((r) => ({ ...r, amount: plainAmount(r.balance, decimals) })),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      );
    } else if (format === "xlsx") {
      const cells = chosen.map((r) => [
        r.rank,
        r.address,
        Number(plainAmount(r.balance, decimals)),
        r.share ?? null,
        typeText(r),
        labelText(r),
      ]);
      blob = new Blob(
        [buildXlsx([head, ...cells], { sheetName: "Holders", widths: [8, 46, 22, 14, 14, 30] }) as BlobPart],
        {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      );
    } else {
      const lines = [
        head,
        ...chosen.map((r) => [
          String(r.rank),
          r.address,
          plainAmount(r.balance, decimals),
          r.share === null ? "" : String(r.share),
          typeText(r),
          labelText(r),
        ]),
      ].map((line) => line.map(safeCell).join(","));
      blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}.${format}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const doUnlock = async () => {
    setUnlock({ busy: true });
    const answer = await api<{ unlocked?: boolean; refused?: string; needed?: number; have?: number }>(
      `/api/v1/holder-snapshots/${data.id}`,
      { method: "POST", body: JSON.stringify({ action: "unlock" }) },
    );
    if (answer?.unlocked) {
      setUnlock({ busy: false });
      return onUnlocked();
    }
    if (answer?.refused === "credits") {
      return setUnlock({
        busy: false,
        error: fill(s.locked.notEnough, { needed: answer.needed ?? 0, have: answer.have ?? 0 }),
      });
    }
    setUnlock({ busy: false, error: s.locked.failed });
  };

  const { summary } = data;
  // Tokens created or moved without a standard Transfer event never show in a transfer history, so their holders
  // can be missing from the list: say how much of the supply the list doesn't account for (over 0.1%).
  const missing = (() => {
    if (summary.totalSupply === null) return null;
    const supply = BigInt(summary.totalSupply);
    const gap = supply - BigInt(summary.held);
    if (supply <= 0n || gap * 1000n <= supply) return null;
    return { amount: gap.toString(), share: Number((gap * 1_000_000n) / supply) / 1_000_000 };
  })();
  const whaleCount = whales(rows);
  const cards: [string, string][] = [
    [s.summary.holders, number.format(summary.holders)],
    [s.summary.top10, summary.top10 === null ? "—" : percent.format(summary.top10)],
    [s.summary.top50, summary.top50 === null ? "—" : percent.format(summary.top50)],
    [
      s.summary.supply,
      summary.totalSupply === null ? "—" : `${formatAmount(summary.totalSupply, decimals, locale, 2)} ${symbol ?? ""}`,
    ],
  ];

  return (
    <div className="flex flex-col gap-4" data-testid="holder-snapshot-result">
      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <ChainIcon chain={data.chain} size={22} />
          <h2 className="font-sans text-lg font-semibold">
            {fill(s.title, {
              symbol: symbol ?? shortenId(data.token.address),
              chain: chainName,
              block: number.format(Number(data.block)),
            })}
          </h2>
          <button
            type="button"
            onClick={onAgain}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "ms-auto")}
          >
            {s.again}
          </button>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {cards.map(([label, value]) => (
            <div key={label} className="rounded-xl border px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {missing && (
          <p className="rounded-xl border border-high/40 bg-high/10 px-3 py-2 text-sm" data-testid="snapshot-missing">
            {fill(s.missing, {
              amount: `${formatAmount(missing.amount, decimals, locale, 2)} ${symbol ?? ""}`.trim(),
              share: percent.format(missing.share),
            })}
          </p>
        )}
        <p className="text-sm" data-testid="snapshot-whales">
          {whaleCount.count === 0
            ? s.whales.none
            : fill(s.whales.some, {
                count: number.format(whaleCount.count),
                share: percent.format(whaleCount.share),
              })}{" "}
          <span className="text-xs text-muted-foreground">{s.whales.note}</span>
        </p>
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          <li>{data.checked ? fill(s.checked, { count: number.format(summary.verified) }) : s.notChecked}</li>
          {summary.corrected > 0 && <li>{fill(s.corrected, { count: number.format(summary.corrected) })}</li>}
          {shared && <li>{s.shared}</li>}
        </ul>
      </Panel>

      {!data.unlocked && (
        <Panel className="flex flex-col gap-2 border-primary/40 bg-primary/5" data-testid="snapshot-locked">
          <p className="flex items-center gap-2 font-semibold">
            <Lock className="size-4 text-primary" aria-hidden="true" />
            {fill(s.locked.title, { holders: number.format(total) })}
          </p>
          <p className="text-sm">{s.locked.pro}</p>
          {data.tier === "free" && (
            <p className="text-sm">
              {fill(s.locked.credits, { credits: number.format(data.unlockCredits) })}{" "}
              {fill(s.locked.have, { have: number.format(data.scanCredits) })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {data.tier === "free" && data.scanCredits >= data.unlockCredits && (
              <button
                type="button"
                onClick={() => void doUnlock()}
                disabled={unlock.busy}
                className={buttonVariants({ size: "sm" })}
                data-testid="snapshot-unlock"
              >
                {unlock.busy
                  ? s.locked.unlocking
                  : fill(s.locked.unlock, { credits: number.format(data.unlockCredits) })}
              </button>
            )}
            <a href={proHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {data.tier === "visitor" ? s.locked.signIn : s.locked.buy}
            </a>
          </div>
          {unlock.error && (
            <p role="alert" className="text-sm text-critical">
              {unlock.error}
            </p>
          )}
        </Panel>
      )}

      {data.charts ? (
        <SnapshotCharts s={s.charts} charts={data.charts} locale={locale} />
      ) : (
        <Panel className="flex flex-wrap items-center gap-3" data-testid="snapshot-charts-locked">
          <ProLockedLink
            href={proHref}
            label={s.charts.lockedLabel}
            badge={s.export.proTag}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          />
          <span className="text-sm text-muted-foreground">{s.charts.locked}</span>
        </Panel>
      )}

      <Panel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1 basis-56">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={s.search}
              aria-label={s.search}
              dir="ltr"
              spellCheck={false}
              className={cn(inputClass, "technical py-2 ps-9 text-sm")}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={walletsOnly} onChange={(e) => setWalletsOnly(e.target.checked)} />
            {s.hideContracts}
          </label>
        </div>
        {data.unlocked && !exports && (
          <div className="flex flex-wrap items-center gap-2" data-testid="snapshot-export-pro">
            {(["csv", "excel", "json"] as const).map((format) => (
              <ProLockedLink
                key={format}
                href={proHref}
                label={s.export[format]}
                badge={s.export.proTag}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              />
            ))}
            <span className="text-xs text-muted-foreground">{s.export.pro}</span>
          </div>
        )}
        {data.unlocked && exports && (
          <div className="flex flex-wrap items-center gap-2" data-testid="snapshot-export">
            {(["csv", "xlsx", "json"] as const).map((format) => (
              <button
                key={format}
                type="button"
                disabled={!!loadingAll}
                onClick={() => void exportAs(format)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download aria-hidden="true" />
                {format === "xlsx" ? s.export.excel : s.export[format]}
              </button>
            ))}
            {loadingAll && (
              <span className="text-xs text-muted-foreground">
                {fill(s.export.loading, { done: number.format(loadingAll.done), total: number.format(total) })}
              </span>
            )}
          </div>
        )}
        <div className="overflow-x-auto" role="group" tabIndex={0} aria-label={s.summary.holders}>
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b text-start text-xs text-muted-foreground">
                <th className="px-2 py-2 text-start font-medium">{s.table.rank}</th>
                <th className="px-2 py-2 text-start font-medium">{s.table.address}</th>
                <th className="px-2 py-2 text-end font-medium">{s.table.balance}</th>
                <th className="px-2 py-2 text-end font-medium">{s.table.share}</th>
                <th className="px-2 py-2 text-start font-medium">{s.table.type}</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, shown).map((r) => (
                <tr key={r.address} className="border-b last:border-b-0" data-testid="holder-row">
                  <td className="px-2 py-2 tabular-nums text-muted-foreground">{number.format(r.rank)}</td>
                  <td className="px-2 py-2">
                    <a href={`/${locale}/address/${r.address}`} className="technical hover:underline" dir="ltr">
                      {shortenId(r.address, 8, 6)}
                    </a>
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {formatAmount(r.balance, decimals, locale, 4)}
                    {r.corrected && (
                      <span className="ms-1 text-high" title={s.correctedMark} aria-label={s.correctedMark}>
                        *
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-end tabular-nums">
                    {r.share === null ? "—" : percent.format(r.share)}
                  </td>
                  <td className="px-2 py-2 text-xs">
                    {r.label ? (
                      <span className="rounded-full bg-muted px-2 py-0.5">
                        {[s.labels[r.label], r.labelName].filter(Boolean).join(": ")}
                      </span>
                    ) : isWhale(r) ? (
                      <span className="rounded-full bg-high/14 px-2 py-0.5 font-semibold text-high" data-testid="whale">
                        {s.whales.label}
                      </span>
                    ) : r.type ? (
                      s.types[r.type]
                    ) : (
                      <span className="text-muted-foreground">{s.untyped}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>
            {fill(s.showing, {
              shown: number.format(Math.min(shown, visible.length)),
              total: number.format(data.unlocked ? total : visible.length),
            })}
          </span>
          {data.unlocked && (shown < visible.length || rows.length < total) && (
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm" })}
              onClick={() => {
                setShown((n) => n + SHOWN_STEP);
                if (shown + SHOWN_STEP > rows.length && rows.length < total) void allRows();
              }}
            >
              {s.more}
            </button>
          )}
        </div>
      </Panel>
    </div>
  );
}
