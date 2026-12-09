"use client";

import { ProLockedLink } from "@/components/plans/pro-locked";
import { Download, Info, Loader2, Lock, Search, Users, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { buttonVariants } from "@/components/ui/button";
import type enMessages from "@/../messages/en.json";
import { buildXlsx } from "@/lib/export/xlsx";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { type RowFilters, airdropList, keepRow, parseAmount } from "@/lib/holder-snapshot/airdrop";
import type { HolderCharts } from "@/lib/holder-snapshot/charts";
import { snapshotProgress } from "@/lib/holder-snapshot/estimate";
import { type ListedHolder, concentrationSummary } from "@/lib/holder-snapshot/fallback";
import { type HolderRow, type SnapshotSummary, shareOf } from "@/lib/holder-snapshot/replay";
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
  /**
   * Task 8b, tokens too big to replay: GoPlus's list of the largest holders, balances read on-chain now ("goplus", free)
   * or at a past block ("leaders", Pro, archive reads). Absent for a full snapshot.
   */
  big?: { source: "goplus" | "leaders"; listedAt: number; holderCount: number | null; estimate: number | null };
}

interface GoPlusAnswer {
  status: "ok" | "unavailable";
  listedAt?: number;
  block?: string;
  holderCount?: number | null;
  supply?: string | null;
  token?: { symbol: string | null; name: string | null; decimals: number } | null;
  rows?: ListedHolder[];
  refused?: string;
  perDay?: number;
  resetsAt?: string;
}

interface Running {
  kind: "running";
  id: string;
  transfers: number;
  queued: boolean;
  shared: boolean;
  estimate: number | null;
  startedAt: number | null;
  serverNow: number;
  carried: number;
}

interface ListItem {
  id: string;
  chain: string;
  token: string;
  symbol: string | null;
  block: string;
  status: "queued" | "running" | "done" | "failed";
  holders: number | null;
}

type View =
  | { kind: "form"; error?: string; notice?: string }
  | { kind: "starting" }
  | Running
  /** Too big for a full list at a past block: an honest note and, for Pro, today's largest holders at that block. */
  | { kind: "past"; block: string; estimate: number | null; busy: boolean; error?: string }
  | { kind: "done"; data: DoneData; shared: boolean }
  | { kind: "failed"; message: string };

/** GoPlus's list (task 8b) shown in the same result view as a snapshot. */
function fromGoPlus(
  answer: GoPlusAnswer,
  chain: string,
  token: string,
  source: "goplus" | "leaders",
  estimate: number | null,
  tier: DoneData["tier"],
): DoneData {
  const rows = answer.rows ?? [];
  const supply = answer.supply ? BigInt(answer.supply) : null;
  const sum = (n: number) => rows.slice(0, n).reduce((acc, r) => acc + BigInt(r.balance), 0n);
  return {
    id: "",
    chain,
    block: answer.block ?? "0",
    token: {
      address: token,
      name: answer.token?.name ?? null,
      symbol: answer.token?.symbol ?? null,
      decimals: answer.token?.decimals ?? 18,
    },
    summary: {
      holders: rows.length,
      held: sum(rows.length).toString(),
      totalSupply: answer.supply ?? null,
      top10: shareOf(sum(10), supply),
      top50: null,
      corrected: 0,
      verified: rows.filter((r) => r.checked).length,
    },
    checked: rows.every((r) => r.checked),
    unlocked: true,
    unlockCredits: 0,
    tier,
    scanCredits: 0,
    rows,
    charts: null,
    big: { source, listedAt: answer.listedAt ?? 0, holderCount: answer.holderCount ?? null, estimate },
  };
}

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
  const [list, setList] = useState<ListItem[]>([]);
  const loadList = useCallback(async () => {
    const answer = await api<{ snapshots: ListItem[] }>("/api/v1/holder-snapshots");
    if (answer?.snapshots) setList(answer.snapshots);
  }, []);

  const follow = useCallback(
    (jobId: string, shared: boolean) => {
      const tick = async () => {
        const data = await api<
          | (Partial<DoneData> & {
              status: string;
              transfers?: number;
              error?: string;
              notFound?: boolean;
              estimate?: number | null;
              startedAt?: number | null;
              now?: number;
              carried?: number;
            })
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
        const d = data as Partial<DoneData> & {
          status: string;
          transfers?: number;
          error?: string;
          estimate?: number | null;
          startedAt?: number | null;
          now?: number;
          carried?: number;
        };
        if (d.status === "queued" || d.status === "running") {
          setView({
            kind: "running",
            id: jobId,
            transfers: d.transfers ?? 0,
            queued: d.status === "queued",
            shared,
            estimate: d.estimate ?? null,
            startedAt: d.startedAt ?? null,
            serverNow: d.now ?? 0,
            carried: d.carried ?? 0,
          });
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
        void loadList();
      };
      void tick();
    },
    [s, loadList],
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
    void loadList();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [follow, chains, loadList]);

  /** Task 8b: GoPlus's list of the largest holders (now, free) or their balances at a past block (Pro). */
  const showBig = async (value: string, estimate: number | null, block?: string) => {
    const answer = await api<GoPlusAnswer>("/api/v1/token-holders", {
      method: "POST",
      body: JSON.stringify({ chain, token: value, ...(block ? { block } : {}) }),
    });
    if (!answer) return s.errors.network;
    if (answer.refused) {
      const time = answer.resetsAt ? new Date(answer.resetsAt).toISOString().slice(11, 16) : "00:00";
      const key = answer.refused as ErrorKey;
      return fill(s.errors[key] ?? s.errors.error, { perDay: answer.perDay ?? 0, time });
    }
    if (answer.status !== "ok" || !answer.rows?.length) return s.big.unavailable;
    const tier = plan.tier === "pro" ? "pro" : plan.limits.snapshotsPerDay > 0 ? "free" : "visitor";
    setView({
      kind: "done",
      data: fromGoPlus(answer, chain, value, block ? "leaders" : "goplus", estimate, tier),
      shared: false,
    });
    return null;
  };

  const cancel = async (jobId: string) => {
    if (timer.current) clearTimeout(timer.current);
    sessionStorage.removeItem(STORE);
    await api(`/api/v1/holder-snapshots/${jobId}`, { method: "POST", body: JSON.stringify({ action: "cancel" }) });
    setView({ kind: "form", notice: s.cancelled });
    void loadList();
  };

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
    const answer = await api<{
      id?: string;
      shared?: boolean;
      refused?: string;
      perDay?: number;
      resetsAt?: string;
      mode?: "big";
      block?: string;
      estimate?: number | null;
    }>("/api/v1/holder-snapshots", {
      method: "POST",
      body: JSON.stringify({ chain, token: value, ...(when ? { at: when } : {}) }),
    });
    if (!answer) return setView({ kind: "form", error: s.errors.network });
    if (answer.mode === "big") {
      // Too many transfers for a full list: nothing was counted. Now: GoPlus's list (free). A past block: say so honestly.
      if (when && answer.block) {
        return setView({ kind: "past", block: answer.block, estimate: answer.estimate ?? null, busy: false });
      }
      const error = await showBig(value, answer.estimate ?? null);
      if (error) setView({ kind: "form", error });
      return;
    }
    if (answer.refused === "active" && answer.id) {
      sessionStorage.setItem(STORE, answer.id);
      setView({
        kind: "running",
        id: answer.id,
        transfers: 0,
        queued: true,
        shared: false,
        estimate: null,
        startedAt: null,
        serverNow: 0,
        carried: 0,
      });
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
        {view.kind === "running" && (
          <button
            type="button"
            onClick={() => void cancel(view.id)}
            className={buttonVariants({ variant: "outline", size: "lg" })}
            data-testid="snapshot-cancel"
          >
            <X aria-hidden="true" />
            {s.cancel}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground" data-testid="snapshot-limits">
        {plan.limits.snapshotsPerDay === 0 ? s.needSignIn : fill(s.perDay, { count: plan.limits.snapshotsPerDay })}{" "}
        {s.limitsNote}
      </p>
      {view.kind === "running" && <Progress s={s} view={view} locale={locale} />}
      {view.kind === "past" && (
        <div className="flex flex-col gap-3 rounded-xl border px-3 py-3" data-testid="snapshot-past">
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {/* An estimate of a long history can be far off, so the note says only that it is over the limit. */}
            {fill(s.big.pastWhy, { block: new Intl.NumberFormat(locale).format(Number(view.block)) })}
          </p>
          {plan.tier === "pro" ? (
            <button
              type="button"
              disabled={view.busy}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
              data-testid="snapshot-leaders"
              onClick={async () => {
                setView({ ...view, busy: true, error: undefined });
                const error = await showBig(token.trim(), view.estimate, view.block);
                if (error) setView({ ...view, busy: false, error });
              }}
            >
              {view.busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {fill(s.big.pastButton, { block: new Intl.NumberFormat(locale).format(Number(view.block)) })}
            </button>
          ) : (
            <ProLockedLink
              href={proHref}
              label={s.big.pastLocked}
              badge={s.export.proTag}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
            />
          )}
          <p className="text-xs text-muted-foreground">{s.big.pastPro}</p>
          {view.error && (
            <p role="alert" className="text-sm text-muted-foreground">
              {view.error}
            </p>
          )}
        </div>
      )}
      {view.kind === "form" && view.notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {view.notice}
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
      {list.length > 0 && !busy && (
        <div className="flex flex-col gap-1.5 border-t pt-3" data-testid="snapshot-list">
          <h2 className="text-sm font-medium">{s.yours.title}</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {list.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-2">
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => {
                    sessionStorage.setItem(STORE, item.id);
                    follow(item.id, false);
                  }}
                >
                  {fill(s.title, {
                    symbol: item.symbol ?? shortenId(item.token),
                    chain: chainName(item.chain),
                    block: new Intl.NumberFormat(locale).format(Number(item.block)),
                  })}
                </button>
                <span className="text-xs text-muted-foreground">
                  {item.status === "done"
                    ? fill(s.yours.done, { holders: new Intl.NumberFormat(locale).format(item.holders ?? 0) })
                    : s.yours[item.status]}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{s.yours.note}</p>
        </div>
      )}
    </Panel>
  );
}

/** Progress of a running snapshot (task 8b): a bar and the time left once the speed is known. */
function Progress({ s, view, locale }: { s: HolderSnapshotStrings; view: Running; locale: string }) {
  const number = new Intl.NumberFormat(locale);
  const { share, etaSec } = snapshotProgress({
    transfers: view.transfers,
    estimate: view.estimate,
    startedAt: view.startedAt,
    now: view.serverNow,
    carried: view.carried,
  });
  const text = view.queued
    ? s.queued
    : share === null
      ? fill(s.running, { transfers: number.format(view.transfers) })
      : fill(s.progress, {
          percent: new Intl.NumberFormat(locale, { style: "percent" }).format(share),
          transfers: number.format(view.transfers),
          estimate: number.format(view.estimate ?? 0),
        });
  const eta =
    etaSec === null || view.queued
      ? null
      : etaSec < 60
        ? s.etaSoon
        : fill(s.etaMin, { min: number.format(Math.ceil(etaSec / 60)) });
  return (
    <div className="flex flex-col gap-1.5" data-testid="snapshot-progress">
      {share !== null && !view.queued && (
        <span
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          aria-label={s.progressLabel}
        >
          <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(2, share * 100)}%` }} />
        </span>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {text}
        {eta && ` · ${eta}`}
        {view.carried > 0 && ` ${s.resumed}`}
      </p>
    </div>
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
  const [hide, setHide] = useState<RowFilters>({ contracts: false, pools: false, burn: false });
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
    return rows.filter((r) => keepRow(r, hide) && (!q || r.address.toLowerCase().includes(q)));
  }, [rows, hide, query]);

  const download = (blob: Blob, file: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Task 8b, airdrop helper: address and amount for everyone who passes the minimum (and isn't a contract etc.). */
  const exportAirdrop = async (min: bigint, people: boolean) => {
    const list = await allRows();
    if (!list) {
      setLoadingAll(null);
      return setUnlock({ busy: false, error: s.export.failed });
    }
    const chosen = airdropList(list, { min, people }).rows;
    const lines = [[s.csv.address, s.csv.balance], ...chosen.map((r) => [r.address, plainAmount(r.balance, decimals)])];
    download(
      new Blob([lines.map((line) => line.map(safeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }),
      `crypy-airdrop-${(symbol ?? "token").replace(/[^\w.-]/g, "")}-${data.chain}-${data.block}.csv`,
    );
  };

  const exportAs = async (format: "csv" | "xlsx" | "json") => {
    const list = await allRows();
    if (!list) {
      setLoadingAll(null);
      return setUnlock({ busy: false, error: s.export.failed });
    }
    const chosen = list.filter((r) => keepRow(r, hide));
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
    download(blob, `${name}.${format}`);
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
  const maxShare = Math.max(1e-9, rows[0]?.share ?? 0);
  // Tokens created or moved without a standard Transfer event never show in a transfer history, so their holders
  // can be missing from the list: say how much of the supply the list doesn't account for (over 0.1%).
  const missing = (() => {
    if (summary.totalSupply === null || data.big) return null;
    const supply = BigInt(summary.totalSupply);
    const gap = supply - BigInt(summary.held);
    if (supply <= 0n || gap * 1000n <= supply) return null;
    return { amount: gap.toString(), share: Number((gap * 1_000_000n) / supply) / 1_000_000 };
  })();
  const whaleCount = whales(rows);
  const big = data.big;
  const concentration = big ? concentrationSummary(rows) : null;
  const cards: [string, string][] = [
    [
      s.summary.holders,
      big ? (big.holderCount ? number.format(big.holderCount) : "—") : number.format(summary.holders),
    ],
    [
      big ? fill(s.big.topN, { count: Math.min(10, rows.length) }) : s.summary.top10,
      summary.top10 === null ? "—" : percent.format(summary.top10),
    ],
    big
      ? [s.big.net, concentration?.net == null ? "—" : percent.format(concentration.net)]
      : [s.summary.top50, summary.top50 === null ? "—" : percent.format(summary.top50)],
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
            {fill(big ? (big.source === "goplus" ? s.big.title : s.big.pastTitle) : s.title, {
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
        {big && (
          <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="snapshot-big">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {big.source === "goplus" ? s.big.why : s.big.pastNote}
          </p>
        )}
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          {big ? (
            <li data-testid="snapshot-source">
              {fill(s.big.source, {
                count: number.format(rows.length),
                time: new Date(big.listedAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
                block: number.format(Number(data.block)),
              })}
            </li>
          ) : (
            <li>{data.checked ? fill(s.checked, { count: number.format(summary.verified) }) : s.notChecked}</li>
          )}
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

      {big ? null : data.charts ? (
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
        </div>
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm" data-testid="snapshot-filters">
          <legend className="sr-only">{s.filters.title}</legend>
          {(["contracts", "pools", "burn"] as const).map((key) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={hide[key]}
                onChange={(e) => setHide((h) => ({ ...h, [key]: e.target.checked }))}
              />
              {s.filters[key]}
            </label>
          ))}
        </fieldset>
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
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b text-start text-xs text-muted-foreground">
                <th className="px-2 py-2 text-start font-medium">{s.table.rank}</th>
                <th className="px-2 py-2 text-start font-medium">{s.table.address}</th>
                <th className="px-2 py-2 text-start font-medium">{s.table.share}</th>
                <th className="px-2 py-2 text-end font-medium">{s.table.balance}</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, shown).map((r) => {
                const role = (r as Partial<ListedHolder>).role;
                const tags = [
                  r.label
                    ? r.labelName?.toLowerCase().startsWith(s.labels[r.label].toLowerCase())
                      ? r.labelName
                      : [s.labels[r.label], r.labelName].filter(Boolean).join(": ")
                    : null,
                  !r.label && !isWhale(r) && r.type ? s.types[r.type] : null,
                  role ? s.roles[role] : null,
                ].filter((tag): tag is string => !!tag);
                return (
                  <tr key={r.address} className="border-b last:border-b-0" data-testid="holder-row">
                    <td className="px-2 py-2 align-top tabular-nums text-muted-foreground">{number.format(r.rank)}</td>
                    <td className="px-2 py-2">
                      <a href={`/${locale}/address/${r.address}`} className="technical hover:underline" dir="ltr">
                        {shortenId(r.address, 8, 6)}
                      </a>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {isWhale(r) && (
                          <span
                            className="rounded-full bg-high/14 px-2 py-0.5 text-[11px] font-semibold text-high"
                            data-testid="whale"
                          >
                            {s.whales.label}
                          </span>
                        )}
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {tag}
                          </span>
                        ))}
                        {!tags.length && !isWhale(r) && (
                          <span className="text-[11px] text-muted-foreground">{s.untyped}</span>
                        )}
                      </div>
                    </td>
                    <td className="w-36 px-2 py-2 align-top">
                      <div className="flex items-center gap-2">
                        <span className="w-16 shrink-0 tabular-nums">
                          {r.share === null ? "—" : percent.format(r.share)}
                        </span>
                        <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(2, ((r.share ?? 0) / maxShare) * 100)}%` }}
                          />
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-end align-top tabular-nums">
                      {formatAmount(r.balance, decimals, locale, 4)}
                      {r.corrected && (
                        <span className="ms-1 text-high" title={s.correctedMark} aria-label={s.correctedMark}>
                          *
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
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
      {data.unlocked && (
        <Airdrop
          s={s}
          rows={rows}
          decimals={decimals}
          symbol={symbol}
          locale={locale}
          exports={exports}
          proHref={proHref}
          busy={!!loadingAll}
          total={total}
          onExport={(min, people) => void exportAirdrop(min, people)}
        />
      )}
    </div>
  );
}

/** Task 8b: who an airdrop would go to (minimum balance, people only), exported as address and amount. */
function Airdrop({
  s,
  rows,
  decimals,
  symbol,
  locale,
  exports,
  proHref,
  busy,
  total,
  onExport,
}: {
  s: HolderSnapshotStrings;
  rows: HolderRow[];
  decimals: number;
  symbol: string | null;
  locale: string;
  exports: boolean;
  proHref: string;
  busy: boolean;
  total: number;
  onExport: (min: bigint, people: boolean) => void;
}) {
  const [minText, setMinText] = useState("");
  const [people, setPeople] = useState(true);
  const min = parseAmount(minText, decimals);
  const chosen = min === null ? null : airdropList(rows, { min, people });
  return (
    <Panel className="flex flex-col gap-3" data-testid="snapshot-airdrop">
      <div>
        <h2 className="font-sans text-lg font-semibold">{s.airdrop.title}</h2>
        <p className="text-sm text-muted-foreground">{s.airdrop.intro}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{fill(s.airdrop.min, { symbol: symbol ?? "" })}</span>
          <input
            value={minText}
            onChange={(e) => setMinText(e.target.value)}
            inputMode="decimal"
            dir="ltr"
            placeholder="0"
            aria-invalid={min === null}
            className={cn(inputClass, "technical py-2")}
            data-testid="airdrop-min"
          />
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" checked={people} onChange={(e) => setPeople(e.target.checked)} />
          {s.airdrop.exclude}
        </label>
      </div>
      <p className="text-sm" role="status" data-testid="airdrop-count">
        {chosen === null
          ? s.airdrop.invalid
          : fill(rows.length < total ? s.airdrop.countLoaded : s.airdrop.count, {
              count: new Intl.NumberFormat(locale).format(chosen.rows.length),
              amount: `${formatAmount(chosen.total.toString(), decimals, locale, 2)} ${symbol ?? ""}`.trim(),
            })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {exports ? (
          <button
            type="button"
            disabled={busy || chosen === null}
            onClick={() => min !== null && onExport(min, people)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            data-testid="airdrop-export"
          >
            <Download aria-hidden="true" />
            {s.airdrop.export}
          </button>
        ) : (
          <ProLockedLink
            href={proHref}
            label={s.airdrop.export}
            badge={s.export.proTag}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          />
        )}
        <span className="text-xs text-muted-foreground">{s.airdrop.note}</span>
      </div>
    </Panel>
  );
}
