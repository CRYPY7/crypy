"use client";

import { Check, History, Layers, Lock, Plus, Search, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import type { BatchAssetDef } from "@/config/batch-assets";
import { Discovery } from "./discovery";
import { pastTimeOf } from "./extras";
import { cn } from "@/lib/utils";
import { fill } from "@/modules/tools/shared/ui";
import type enMessages from "../../../../messages/en.json";
import { AddressEditor } from "./editor";
import { type LoadedList, SaveListBar } from "@/components/scan-lists/save-bar";
import type { ScanListStrings } from "@/components/scan-lists/api";
import { type Entry, parseList } from "./parse";
import { MAX_SCAN_WALLETS } from "@/lib/plans/plans";
import { refreshPlan, usePlan } from "@/lib/plans/use-plan";
import { CostLine, ServerUsage, costOf } from "./usage";
import type { ScanAsset, ScanPrices, ScanRow } from "./results";
import { type ChainProgress, type JobStatus, ScanProgress } from "./progress";
import { ResultsView } from "./results-view";

export type BatchStrings = (typeof enMessages)["utilities"]["batch-balance"];

export interface BatchChain {
  key: string;
  name: string;
  nativeSymbol: string;
  /** Keyless public nodes ("Scan in my browser"). */
  publicRpcUrls?: string[];
}

const MAX_TOKENS = 5;

interface BatchResponse {
  ok: boolean;
  data?: {
    block: string;
    rows: {
      address: string;
      type: ScanRow["type"];
      native: string | null;
      tokens: (string | null)[];
    }[];
    prices?: Record<string, number>;
  };
  error?: { code: string };
}

function nativeAsset(chains: BatchChain[]): ScanAsset {
  return {
    key: "native",
    symbol: chains.map((c) => c.nativeSymbol).join(" · "),
    name: "",
    chains: Object.fromEntries(chains.map((c) => [c.key, { address: "native", decimals: 18 }])),
  };
}

function fromDef(def: BatchAssetDef): ScanAsset {
  return { key: def.key, symbol: def.symbol, name: def.name, chains: { ...def.chains } };
}

const STORAGE_KEY = "crypy.batchScan";
const POLL_MS = 1_000;

/** What the page keeps in this tab (sessionStorage) so a refresh finds the scan again. Labels stay in the browser. */
interface SavedScan {
  jobId: string;
  text: string;
  selected: string[];
  tokens: ScanAsset[];
  at: string;
}

interface JobView {
  status: JobStatus;
  position: number | null;
  startsIn: number | null;
  chains: Record<string, ChainProgress>;
  rows: {
    chain: string;
    block: string;
    row: { address: string; type: ScanRow["type"]; native: string | null; tokens: (string | null)[] };
  }[];
  seq: number;
  /** More rows wait after `seq`: ask again at once. */
  more?: boolean;
}

/** One progress request may take this long before it is asked again. */
const POLL_TIMEOUT_MS = 20_000;
/** Without an answer for this long, the page says it is still trying (and why). */
const SILENT_MS = 15_000;

type CreateResult =
  | { jobId: string; refused?: undefined; creditsUsed?: number }
  | { refused: "active"; jobId: string }
  | { refused: "busy" }
  | { refused: "too-many"; maxWallets: number }
  | { refused: "daily-limit"; dailyWallets: number; resetsAt: string }
  | { refused: "plan-limit"; tier: string; maxWallets: number; credits: number }
  | { refused: "daily-scans"; tier: string; perDay: number; resetsAt: string }
  | { refused: "past-pro" }
  | { refused: "past-future" };

function readSaved(): SavedScan | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as SavedScan | null;
    return value && typeof value.jobId === "string" && /^[0-9a-f]{32}$/.test(value.jobId) ? value : null;
  } catch {
    return null;
  }
}

function writeSaved(value: SavedScan | null) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the scan still runs, it just isn't found again after a refresh.
  }
}

/** Rough time before the scan: about 400 balances a second on the server, plus a few seconds to start. */
export function estimateSeconds(balances: number): number {
  return Math.ceil(5 + balances / 400);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function BatchBalanceScanner({
  strings: s,
  chains,
  knownAssets,
  locale,
  addressPathPrefix,
  listStrings,
  listsHref,
  proHref,
}: {
  strings: BatchStrings;
  chains: BatchChain[];
  knownAssets: BatchAssetDef[];
  locale: string;
  addressPathPrefix: string;
  /** Saved lists (Bulk scan Pro, X-28). */
  listStrings: ScanListStrings;
  listsHref: string;
  proHref: string;
}) {
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>(chains.map((c) => c.key));
  const [tokens, setTokens] = useState<ScanAsset[]>([]);
  const [phase, setPhase] = useState<"input" | "scanning" | "done">("input");
  const [rows, setRows] = useState<ScanRow[]>([]);
  const [prices, setPrices] = useState<ScanPrices>({});
  const [job, setJob] = useState<{
    id: string;
    status: JobStatus | "starting";
    position: number | null;
    startsIn: number | null;
  }>({ id: "", status: "starting", position: null, startsIn: null });
  const [progress, setProgress] = useState<Record<string, ChainProgress>>({});
  /** The list of the scan being shown (the editor's list may change with the plan's limits meanwhile). */
  const [scanEntries, setScanEntries] = useState<Entry[]>([]);
  /** Set while progress answers aren't arriving: for how long, and the last reason seen. */
  const [silent, setSilent] = useState<{ seconds: number; reason: string } | null>(null);
  const [notice, setNotice] = useState<{ text: string; stopJob?: string; pro?: boolean } | null>(null);
  /** Where the scan runs: CRYPY's servers (default, private) or this browser (public nodes, always free). */
  const [mode, setMode] = useState<"server" | "browser">("server");
  // Balances at a past date or block (Pro, server scans only).
  const [when, setWhen] = useState<"now" | "date" | "block">("now");
  const [whenDate, setWhenDate] = useState("");
  const [whenBlock, setWhenBlock] = useState("");
  /** What the finished scan was read at, for the note above its results. */
  const [scanWhen, setScanWhen] = useState<{ label: string; blocks: Record<string, string> } | null>(null);
  const [runMode, setRunMode] = useState<"server" | "browser">("server");
  const browserRun = useRef<{ controller: AbortController; paused: boolean } | null>(null);
  const [scan, setScan] = useState<{
    assets: ScanAsset[];
    entries: Entry[];
    chains: string[];
    at: Date;
    cancelled: boolean;
    rateLimited: boolean;
    lost: boolean;
  } | null>(null);
  const seq = useRef(0);
  const index = useRef(new Map<string, number>());
  /** Bumped to stop following a scan (new scan, editing the list, leaving the page). */
  const following = useRef(0);
  useEffect(() => () => void (following.current += 1), []);

  // Plan limits (lib/plans/plans.ts): prepaid scan credits raise the server limit, up to the largest scan; once
  // today's free scans are used, a signed-in person scans on credits only (scanCost, the server's own rule).
  const plan = usePlan();
  const freeScansLeft = (plan.today.serverScans ?? 0) < plan.limits.serverScansPerDay;
  const serverMax = Math.min(
    MAX_SCAN_WALLETS,
    freeScansLeft || !plan.signedIn
      ? plan.limits.serverScanWallets + (plan.signedIn ? plan.scanCredits : 0)
      : Math.max(plan.scanCredits, 1),
  );
  const maxAddresses = mode === "browser" ? plan.limits.browserScanWallets : serverMax;
  const parsed = useMemo(() => parseList(text, maxAddresses), [text, maxAddresses]);
  const activeChains = chains.filter((c) => selected.includes(c.key));
  const assets = useMemo(() => [nativeAsset(activeChains), ...tokens], [activeChains, tokens]);
  const balances = activeChains.reduce(
    (sum, c) => sum + parsed.entries.length * assets.filter((a) => a.key === "native" || a.chains[c.key]).length,
    0,
  );
  const cost = costOf(plan, parsed.entries.length);
  const pastTime = when === "date" && whenDate ? pastTimeOf(whenDate) : null;
  const pastOk =
    when === "now" ||
    (mode === "server" &&
      plan.limits.pastScans &&
      (when === "date"
        ? pastTime !== null && pastTime < Date.now() / 1000
        : /^\d{1,12}$/.test(whenBlock.trim()) && Number(whenBlock) > 0 && activeChains.length === 1));
  const canScan =
    parsed.entries.length > 0 &&
    activeChains.length > 0 &&
    phase !== "scanning" &&
    pastOk &&
    (mode === "browser" || !plan.loaded || cost.ok);
  const seconds = estimateSeconds(balances);
  const number = new Intl.NumberFormat(locale);

  /** Fresh rows (all "pending") for a scan, and the lookup from chain + address to a row. */
  const prepare = useCallback((entries: Entry[], chainKeys: string[], scanAssets: ScanAsset[]) => {
    const initial: ScanRow[] = entries.flatMap((entry) =>
      chainKeys.map((chain) => ({
        entry,
        chain,
        status: "pending" as const,
        type: null,
        balances: Object.fromEntries(
          scanAssets.filter((a) => a.chains[chain]).map((a) => [a.key, null] as [string, null]),
        ),
        block: null,
      })),
    );
    index.current = new Map(initial.map((row, i) => [`${row.chain}|${row.entry.address.toLowerCase()}`, i]));
    seq.current = 0;
    setRows(initial);
    setPrices({});
    setProgress({});
  }, []);

  /** Puts read rows into the table; `order` gives the token addresses in the order the row's balances use. */
  function merge(updates: JobView["rows"], order: (chain: string) => string[], scanAssets: ScanAsset[]) {
    if (updates.length === 0) return;
    setRows((current) => {
      const next = current.slice();
      for (const { chain, block, row } of updates) {
        const i = index.current.get(`${chain}|${row.address.toLowerCase()}`);
        if (i === undefined) continue;
        const target = next[i]!;
        const tokensOrder = order(chain);
        const balances: ScanRow["balances"] = { ...target.balances, native: row.native };
        for (const asset of scanAssets) {
          const deployment = asset.chains[chain];
          if (asset.key === "native" || !deployment) continue;
          const at = tokensOrder.indexOf(deployment.address.toLowerCase());
          balances[asset.key] = at === -1 ? undefined : (row.tokens[at] ?? null);
        }
        next[i] = { ...target, status: "ok", type: row.type, balances, block };
      }
      return next;
    });
  }

  /** Applies one progress answer from the server to the rows, prices and chain states. */
  const apply = useCallback((view: JobView, scanAssets: ScanAsset[]) => {
    seq.current = view.seq;
    setJob((j) => ({ ...j, status: view.status, position: view.position, startsIn: view.startsIn }));
    setProgress(view.chains);
    setPrices((current) => {
      const next = { ...current };
      for (const [chain, state] of Object.entries(view.chains)) if (state.prices) next[chain] = state.prices;
      return next;
    });
    merge(view.rows, (chain) => view.chains[chain]?.tokens ?? [], scanAssets);
  }, []);

  /** Follows a scan on the server until it ends (about once a second). */
  const follow = useCallback(
    async (id: string, entries: Entry[], chainKeys: string[], scanAssets: ScanAsset[], at: Date) => {
      const run = (following.current += 1);
      setScanEntries(entries);
      setSilent(null);
      let misses = 0;
      let lastAnswer = Date.now();
      for (;;) {
        if (following.current !== run) return;
        let view: JobView | null = null;
        let reason = "";
        let retryAfter = 0;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), POLL_TIMEOUT_MS);
        try {
          const response = await fetch(`/api/v1/batch-scans/${id}?since=${seq.current}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          if (response.status === 404) {
            writeSaved(null);
            setSilent(null);
            setScan({
              assets: scanAssets,
              entries,
              chains: chainKeys,
              at,
              cancelled: false,
              rateLimited: false,
              lost: true,
            });
            setPhase("done");
            return;
          }
          retryAfter = Number(response.headers.get("retry-after") ?? "0") || 0;
          // A proxy in front of CRYPY (Cloudflare, nginx) may answer with a page instead of JSON.
          const json = (await response.json().catch(() => null)) as {
            ok: boolean;
            data?: JobView;
            error?: { code: string };
          } | null;
          if (json?.ok && json.data) view = json.data;
          else reason = json?.error?.code ?? `HTTP ${response.status}`;
        } catch {
          reason = controller.signal.aborted ? "timeout" : "offline";
        } finally {
          clearTimeout(timer);
        }
        if (following.current !== run) return;
        if (view) {
          misses = 0;
          lastAnswer = Date.now();
          setSilent(null);
          apply(view, scanAssets);
          // A large scan's rows come in steps: fetch the rest before waiting.
          if (view.more) continue;
          if (view.status === "done" || view.status === "cancelled") {
            setScan({
              assets: scanAssets,
              entries,
              chains: chainKeys,
              at,
              cancelled: view.status === "cancelled",
              rateLimited: false,
              lost: false,
            });
            setPhase("done");
            return;
          }
        } else {
          misses += 1;
          const quiet = Date.now() - lastAnswer;
          if (quiet >= SILENT_MS) setSilent({ seconds: Math.round(quiet / 1000), reason });
        }
        await sleep(Math.max(retryAfter * 1000, Math.min(10_000, POLL_MS * (1 + misses))));
      }
    },
    [apply],
  );

  // After a refresh: find this tab's scan again (sessionStorage is outside React, so read it after the first render).
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = readSaved();
      if (!saved) return;
      const restored = parseList(saved.text);
      setText(saved.text);
      setSelected(saved.selected);
      setTokens(saved.tokens);
      const chainKeys = chains.filter((c) => saved.selected.includes(c.key)).map((c) => c.key);
      const scanAssets = [nativeAsset(chains.filter((c) => saved.selected.includes(c.key))), ...saved.tokens];
      prepare(restored.entries, chainKeys, scanAssets);
      setJob({ id: saved.jobId, status: "starting", position: null, startsIn: null });
      setPhase("scanning");
      void follow(saved.jobId, restored.entries, chainKeys, scanAssets, new Date(saved.at));
    }, 0);
    return () => clearTimeout(timer);
    // Only after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startScan() {
    if (!canScan && phase !== "done") return;
    setNotice(null);
    if (mode === "browser") return startBrowserScan();
    setRunMode("server");
    const scanAssets = assets;
    const entries = parsed.entries;
    const chainKeys = activeChains.map((c) => c.key);
    const past =
      when === "date" && pastTime !== null
        ? { time: pastTime }
        : when === "block" && whenBlock.trim()
          ? { block: whenBlock.trim() }
          : undefined;
    const body = {
      ...(past ? { at: past } : {}),
      chains: chainKeys,
      addresses: entries.map((e) => e.address),
      tokens: Object.fromEntries(
        chainKeys.map((chain) => [
          chain,
          scanAssets.filter((a) => a.key !== "native" && a.chains[chain]).map((a) => a.chains[chain]!.address),
        ]),
      ),
    };
    let result: CreateResult | null = null;
    try {
      const response = await fetch("/api/v1/batch-scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      // A list larger than the web server accepts gets a plain-text 413 page, not JSON.
      if (response.status === 413) return setNotice({ text: s.refused.tooLarge });
      const json = (await response.json()) as { ok: boolean; data?: CreateResult; error?: { code: string } };
      if (json.ok && json.data) result = json.data;
      else if (json.error?.code === "RATE_LIMITED") return setNotice({ text: s.error.rateLimited });
    } catch {
      // Shown below.
    }
    if (!result) return setNotice({ text: s.refused.failed });
    // Whatever the answer, today's use and credits may have changed (another tab, the last free scan).
    void refreshPlan();
    if (result.refused === "busy") return setNotice({ text: s.refused.busy });
    if (result.refused === "too-many") return setNotice({ text: fill(s.refused.tooMany, { max: result.maxWallets }) });
    if (result.refused === "daily-limit") {
      return setNotice({
        text: fill(s.refused.daily, { limit: new Intl.NumberFormat(locale).format(result.dailyWallets) }),
      });
    }
    if (result.refused === "active") return setNotice({ text: s.refused.active, stopJob: result.jobId });
    if (result.refused === "plan-limit")
      return setNotice({ text: fill(s.refused.planLimit, { max: number.format(result.maxWallets) }), pro: true });
    if (result.refused === "daily-scans")
      return setNotice({ text: fill(s.refused.dailyScans, { limit: number.format(result.perDay) }), pro: true });
    if (result.refused === "past-pro") return setNotice({ text: s.past.refusedPro, pro: true });
    if (result.refused === "past-future") return setNotice({ text: s.past.refusedFuture });
    const blocksAt = (result as { at?: Record<string, string> | null }).at ?? null;
    setScanWhen(
      blocksAt
        ? {
            label:
              past && "time" in past
                ? `${whenDate.replace("T", " ")} UTC`
                : fill(s.past.blockLabel, { block: whenBlock.trim() }),
            blocks: blocksAt,
          }
        : null,
    );
    const at = new Date();
    writeSaved({ jobId: result.jobId, text, selected, tokens, at: at.toISOString() });
    prepare(entries, chainKeys, scanAssets);
    setJob({ id: result.jobId, status: "starting", position: null, startsIn: null });
    setScan(null);
    setPhase("scanning");
    void follow(result.jobId, entries, chainKeys, scanAssets, at);
  }

  /**
   * On-chain USD prices for one chain's coin and tokens, from CRYPY (only the token contracts are sent, never the
   * wallet list). Tried 3 times with growing waits (honouring Retry-After), so a busy moment doesn't leave totals empty.
   */
  async function loadChainPrices(chain: string, tokens: string[]): Promise<boolean> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(`/api/v1/batch-prices?chain=${chain}&tokens=${tokens.join(",")}`);
        const json = (await response.json()) as { ok: boolean; data?: { prices: Record<string, number> } };
        if (json.ok && json.data) {
          const loaded = json.data.prices;
          setPrices((p) => ({ ...p, [chain]: loaded }));
          return true;
        }
        const wait = Number(response.headers.get("retry-after") ?? "0");
        if (attempt < 2) await sleep(Math.min(30, Math.max(wait, 2 * (attempt + 1))) * 1000);
      } catch {
        if (attempt < 2) await sleep(2_000 * (attempt + 1));
      }
    }
    return false;
  }

  /** "Try again" on the total: asks once more for chains whose prices never arrived. */
  async function retryPrices(chainKeys: string[]) {
    const scanAssets = scan?.assets ?? assets;
    await Promise.all(
      chainKeys.map((chain) =>
        loadChainPrices(
          chain,
          scanAssets
            .filter((a) => a.key !== "native" && a.chains[chain])
            .map((a) => a.chains[chain]!.address.toLowerCase()),
        ),
      ),
    );
  }

  /** "Scan in my browser": the same engine against the chains' public nodes, straight from this page. */
  async function startBrowserScan() {
    const scanAssets = assets;
    const entries = parsed.entries;
    const scanChains = activeChains;
    const chainKeys = scanChains.map((c) => c.key);
    const tokensOf = Object.fromEntries(
      chainKeys.map((chain) => [
        chain,
        scanAssets
          .filter((a) => a.key !== "native" && a.chains[chain])
          .map((a) => a.chains[chain]!.address.toLowerCase()),
      ]),
    );
    following.current += 1;
    writeSaved(null);
    browserRun.current?.controller.abort();
    const run = { controller: new AbortController(), paused: false };
    browserRun.current = run;
    const at = new Date();
    prepare(entries, chainKeys, scanAssets);
    setScanEntries(entries);
    setSilent(null);
    setRunMode("browser");
    setJob({ id: "", status: "running", position: null, startsIn: null });
    setScan(null);
    setPhase("scanning");
    // Prices: only the token contracts go to CRYPY, never the wallet list. Tried 3 times now, and once more at the
    // end for any chain still without prices, so a busy moment never leaves the totals at $0.
    const priced = new Set<string>();
    const loadPrices = async (chain: string) => {
      if (!priced.has(chain) && (await loadChainPrices(chain, tokensOf[chain]!))) priced.add(chain);
    };
    const pricesLoaded = Promise.all(chainKeys.map(loadPrices));
    // Rows arrive many times a second on big lists: put them into the table at most every 0.75 s, so the page (and
    // the scan's own timers on this same thread) stay responsive with tens of thousands of rows.
    let buffer: JobView["rows"] = [];
    const flush = () => {
      if (buffer.length === 0) return;
      const updates = buffer;
      buffer = [];
      merge(updates, (c) => tokensOf[c] ?? [], scanAssets);
    };
    const flusher = setInterval(flush, 750);
    const { runBrowserScan } = await import("./browser-scan");
    const finalStates = await runBrowserScan({
      chains: scanChains.map((c) => ({ key: c.key, urls: c.publicRpcUrls ?? [], tokens: tokensOf[c.key]! })),
      addresses: entries.map((e) => e.address),
      signal: run.controller.signal,
      isPaused: () => run.paused,
      onRows: (chain, list, block) => {
        for (const row of list) buffer.push({ chain, block, row });
      },
      onState: (chain, state) =>
        setProgress((p) => ({ ...p, [chain]: { ...state, tokens: tokensOf[chain]!, notOnChain: [], prices: null } })),
    });
    clearInterval(flusher);
    flush();
    await pricesLoaded;
    await Promise.all(chainKeys.filter((c) => !priced.has(c)).map(loadPrices));
    if (browserRun.current !== run) return;
    const cancelled = Object.values(finalStates).some((st) => st.phase === "cancelled");
    setJob((j) => ({ ...j, status: cancelled ? "cancelled" : "done" }));
    setScan({ assets: scanAssets, entries, chains: chainKeys, at, cancelled, rateLimited: false, lost: false });
    setPhase("done");
  }

  /** Browser mode: rows the public nodes couldn't read are finished by a scan on CRYPY's servers. */
  async function finishOnServer(list: ScanRow[]) {
    if (!scan) return;
    const current = scan;
    const chainKeys = [...new Set(list.map((r) => r.chain))];
    const addresses = [...new Set(list.map((r) => r.entry.address))];
    const body = {
      chains: chainKeys,
      addresses,
      tokens: Object.fromEntries(
        chainKeys.map((chain) => [
          chain,
          current.assets.filter((a) => a.key !== "native" && a.chains[chain]).map((a) => a.chains[chain]!.address),
        ]),
      ),
    };
    let result: CreateResult | null = null;
    try {
      const response = await fetch("/api/v1/batch-scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await response.json()) as { ok: boolean; data?: CreateResult };
      if (json.ok && json.data) result = json.data;
    } catch {
      // Shown below.
    }
    if (!result || result.refused) {
      setNotice({
        text:
          result?.refused === "busy"
            ? s.refused.busy
            : result?.refused === "daily-limit"
              ? fill(s.refused.daily, { limit: new Intl.NumberFormat(locale).format(result.dailyWallets) })
              : result?.refused === "too-many"
                ? fill(s.refused.tooMany, { max: result.maxWallets })
                : result?.refused === "plan-limit"
                  ? fill(s.refused.planLimit, { max: number.format(result.maxWallets) })
                  : result?.refused === "daily-scans"
                    ? fill(s.refused.dailyScans, { limit: number.format(result.perDay) })
                    : result?.refused === "active"
                      ? s.refused.active
                      : s.refused.failed,
        stopJob: result?.refused === "active" ? result.jobId : undefined,
        pro: result?.refused === "plan-limit" || result?.refused === "daily-scans",
      });
      return;
    }
    setNotice(null);
    seq.current = 0;
    setRunMode("server");
    setJob({ id: result.jobId, status: "starting", position: null, startsIn: null });
    setPhase("scanning");
    void follow(result.jobId, current.entries, current.chains, current.assets, current.at);
  }

  async function control(action: "pause" | "resume" | "cancel", id = job.id) {
    if (runMode === "browser" && browserRun.current && id === job.id) {
      if (action === "cancel") browserRun.current.controller.abort();
      else {
        browserRun.current.paused = action === "pause";
        setJob((j) => ({ ...j, status: action === "pause" ? "paused" : "running" }));
      }
      return;
    }
    try {
      await fetch(`/api/v1/batch-scans/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
    } catch {
      // The next progress answer shows the real state.
    }
    if (action === "cancel" && id !== job.id) setNotice(null);
  }

  /** One row again (old single-batch API), for rows still unread after the scan. */
  async function retryRows(list: ScanRow[]) {
    if (!scan) return;
    const byChain = new Map<string, ScanRow[]>();
    for (const row of list) byChain.set(row.chain, [...(byChain.get(row.chain) ?? []), row]);
    for (const [chain, chainRows] of byChain) {
      for (let i = 0; i < chainRows.length; i += 100) {
        const part = chainRows.slice(i, i + 100);
        const tokenAssets = scan.assets.filter((a) => a.key !== "native" && a.chains[chain]);
        try {
          const response = await fetch("/api/v1/batch-balances", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              chain,
              addresses: part.map((r) => r.entry.address),
              tokens: tokenAssets.map((a) => a.chains[chain]!.address),
            }),
          });
          const json = (await response.json()) as BatchResponse;
          if (!json.ok || !json.data) continue;
          const data = json.data;
          setRows((current) =>
            current.map((row) => {
              if (row.chain !== chain) return row;
              const read = data.rows.find((r) => r.address.toLowerCase() === row.entry.address.toLowerCase());
              if (!read) return row;
              const balances: ScanRow["balances"] = { ...row.balances, native: read.native };
              tokenAssets.forEach((asset, t) => (balances[asset.key] = read.tokens[t] ?? null));
              return { ...row, status: "ok", type: read.type, balances, block: data.block };
            }),
          );
        } catch {
          // Stays "still being read".
        }
      }
    }
  }

  const scanChains = scan ? chains.filter((c) => scan.chains.includes(c.key)) : activeChains;
  const assetCount = Object.fromEntries(
    scanChains.map((c) => [
      c.key,
      (scan?.assets ?? assets).filter((a) => a.key === "native" || a.chains[c.key]).length,
    ]),
  );

  /** A saved list into the editor: its addresses, chains and tokens (labels aren't saved). */
  const loadList = (list: LoadedList) => {
    setText(list.addresses.join("\n"));
    setSelected(chains.filter((c) => list.chains.includes(c.key)).map((c) => c.key));
    setTokens(list.assets.map((a) => ({ ...a, chains: { ...a.chains } })));
    setNotice(null);
    setPhase("input");
  };
  const saveBar = (addresses: string[], chainKeys: string[], scanAssets: ScanAsset[]) => (
    <SaveListBar
      s={listStrings}
      locale={locale}
      addresses={addresses}
      chains={chainKeys}
      assets={scanAssets
        .filter((a) => a.key !== "native")
        .map((a) => ({
          key: a.key,
          symbol: a.symbol,
          name: a.name,
          chains: Object.fromEntries(
            Object.entries(a.chains).filter((e): e is [string, { address: string; decimals: number }] => !!e[1]),
          ),
        }))}
      listsHref={listsHref}
      proHref={proHref}
      onLoad={loadList}
    />
  );

  if ((phase === "done" && scan) || phase === "scanning") {
    const shownAssets = scan?.assets ?? assets;
    return (
      <div className="flex flex-col gap-4">
        {phase === "scanning" && (
          <ScanProgress
            s={s}
            locale={locale}
            chains={scanChains}
            wallets={scanEntries.length}
            silent={silent}
            assets={assetCount}
            status={job.status}
            position={job.position}
            startsIn={job.startsIn}
            progress={progress}
            onPause={() => void control("pause")}
            onResume={() => void control("resume")}
            onCancel={() => void control("cancel")}
            where={runMode === "browser" ? s.run.whereBrowser : s.run.where}
          />
        )}
        {notice && (
          <p role="alert" className="rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm">
            {notice.text}{" "}
            {notice.pro && (
              <a href={`/${locale}/pro`} className="font-semibold text-primary underline">
                {s.refused.seePro}
              </a>
            )}
          </p>
        )}
        {phase === "done" &&
          scan &&
          saveBar(
            scan.entries.map((e) => e.address),
            scan.chains,
            scan.assets,
          )}
        {scanWhen && runMode === "server" && (
          <p
            role="note"
            className="rounded-xl border border-primary/40 bg-primary/8 px-4 py-2.5 text-sm"
            data-testid="past-note"
          >
            <span className="font-semibold">{fill(s.past.resultNote, { when: scanWhen.label })}</span>{" "}
            {Object.entries(scanWhen.blocks)
              .map(([chain, block]) =>
                fill(s.past.resultBlock, {
                  block: number.format(Number(block)),
                  chain: chains.find((c) => c.key === chain)?.name ?? chain,
                }),
              )
              .join(" · ")}
          </p>
        )}
        <ResultsView
          s={s}
          locale={locale}
          chains={chains}
          rows={rows}
          assets={shownAssets}
          prices={prices}
          entries={scan?.entries ?? scanEntries}
          scannedAt={scan?.at ?? new Date()}
          cancelled={scan?.cancelled ?? false}
          rateLimited={false}
          lost={scan?.lost ?? false}
          running={phase === "scanning"}
          progress={progress}
          addressPathPrefix={addressPathPrefix}
          onEdit={() => {
            following.current += 1;
            browserRun.current?.controller.abort();
            writeSaved(null);
            setPhase("input");
          }}
          onScanAgain={() => void startScan()}
          onRetry={(row) => void retryRows([row])}
          onRetryAll={(list) => void (runMode === "browser" ? finishOnServer(list) : retryRows(list))}
          onRetryPrices={retryPrices}
          retryLabel={runMode === "browser" ? s.mode.finishOnServer : undefined}
          doneNote={runMode === "browser" ? s.mode.scannedInBrowser : undefined}
        />
        {phase === "done" && scan && !scan.lost && (
          <Discovery
            s={s}
            locale={locale}
            chains={chains}
            rows={rows}
            scanChains={scan.chains}
            nextTokens={tokens}
            onAdd={(asset) => setTokens((list) => (list.length >= MAX_TOKENS ? list : [...list, asset]))}
            onScanAgain={() => void startScan()}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Step n={1} title={s.steps.addresses} hint={s.addressesHint} className="flex flex-col">
          <AddressEditor
            s={s}
            text={text}
            onText={setText}
            parsed={parsed}
            max={maxAddresses}
            proHref={plan.tier === "pro" ? undefined : `/${locale}/pro`}
            locale={locale}
          />
        </Step>
        <Step n={2} title={s.steps.chains} hint={s.chainsHint} className="flex flex-col">
          {/* One column beside the address list on wide screens, so both cards end at the same height. */}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {chains.map((chain) => {
              const on = selected.includes(chain.key);
              return (
                <button
                  key={chain.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setSelected((list) => (on ? list.filter((k) => k !== chain.key) : [...list, chain.key]))
                  }
                  className={cn(
                    "flex h-10 min-w-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none",
                    on ? "border-primary bg-primary/8" : "hover:border-primary/60",
                  )}
                >
                  <ChainIcon chain={chain.key} size={20} />
                  <span className="truncate">{chain.name}</span>
                  {on && <Check className="ms-auto size-4 text-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground lg:mt-auto lg:pt-3">{s.chainsMore}</p>
        </Step>
      </div>

      <Step n={3} title={s.steps.assets} hint={s.assetsHint}>
        <AssetPicker
          s={s}
          chains={chains}
          selected={activeChains}
          tokens={tokens}
          setTokens={setTokens}
          knownAssets={knownAssets}
        />
      </Step>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 font-semibold">{s.mode.title}</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {(["server", "browser"] as const).map((value) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer gap-3 rounded-2xl border bg-card p-4 transition-colors focus-within:ring-3 focus-within:ring-ring/25",
                mode === value ? "border-primary bg-primary/8" : "hover:border-primary/60",
              )}
            >
              <input
                type="radio"
                name="scan-mode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                className="mt-1 size-4 accent-primary"
              />
              <span className="flex flex-col gap-1 text-sm">
                <span className="text-base font-semibold">
                  {value === "server" ? s.mode.server : s.mode.browser}{" "}
                  <span
                    className={cn(
                      "ms-1 rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      value === "server" ? "bg-primary/15 text-primary" : "bg-low/15 text-low",
                    )}
                  >
                    {value === "server" ? s.mode.serverBadge : s.mode.browserBadge}
                  </span>
                </span>
                <span>
                  {value === "server"
                    ? s.mode.serverNote
                    : fill(s.mode.browserNote, { max: number.format(plan.limits.browserScanWallets) })}
                </span>
                {value === "server" ? (
                  <ServerUsage plan={plan} u={s.usage} locale={locale} />
                ) : (
                  <span className="text-muted-foreground">{s.mode.browserKeepOpen}</span>
                )}
              </span>
            </label>
          ))}
        </div>
        {mode === "browser" && (
          <div role="note" className="flex gap-3 rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm">
            <TriangleAlert className="mt-0.5 size-5 shrink-0 text-high" aria-hidden="true" />
            <div>
              <p className="font-semibold">{s.mode.warningTitle}</p>
              <p className="mt-0.5 text-muted-foreground">{s.mode.warning}</p>
            </div>
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:p-5" data-testid="past-scan">
        <legend className="sr-only">{s.past.title}</legend>
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <History className="size-4 text-primary" aria-hidden="true" />
          {s.past.title}
          {!plan.limits.pastScans && (
            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary">Pro</span>
          )}
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm" role="radiogroup" aria-label={s.past.title}>
          {(["now", "date", "block"] as const).map((value) => (
            <label key={value} className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="scan-when"
                value={value}
                checked={when === value}
                disabled={value !== "now" && !plan.limits.pastScans}
                onChange={() => setWhen(value)}
                className="size-4 accent-primary"
              />
              {s.past[value]}
            </label>
          ))}
        </div>
        {when === "date" && (
          <label className="flex flex-col gap-1 text-sm sm:max-w-xs">
            {s.past.dateLabel}
            <input
              type="datetime-local"
              value={whenDate}
              max={new Date().toISOString().slice(0, 16)}
              onChange={(e) => setWhenDate(e.target.value)}
              className="h-10 rounded-lg border bg-background px-3"
            />
          </label>
        )}
        {when === "block" && (
          <label className="flex flex-col gap-1 text-sm sm:max-w-xs">
            {s.past.blockInput}
            <input
              type="text"
              inputMode="numeric"
              value={whenBlock}
              onChange={(e) => setWhenBlock(e.target.value.replace(/[^\d]/g, ""))}
              className="technical h-10 rounded-lg border bg-background px-3"
              placeholder="19000000"
            />
          </label>
        )}
        <p className="text-sm text-muted-foreground">
          {!plan.limits.pastScans ? (
            <>
              {s.past.proOnly}{" "}
              <a href={`/${locale}/pro`} className="text-primary underline">
                {s.refused.seePro}
              </a>
            </>
          ) : when === "now" ? (
            s.past.nowNote
          ) : mode === "browser" ? (
            <span className="text-high">{s.past.browserNote}</span>
          ) : when === "block" && activeChains.length !== 1 ? (
            <span className="text-high">{s.past.blockOnlyOne}</span>
          ) : (
            s.past.note
          )}
        </p>
      </fieldset>

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="min-w-0 flex-1">
          {parsed.entries.length > 0 && activeChains.length > 0 ? (
            <>
              <p className="font-semibold">
                {fill(s.ready, {
                  addresses: number.format(parsed.entries.length),
                  chains: activeChains.length,
                  assets: assets.length,
                })}
              </p>
              <p className="text-sm text-muted-foreground">
                {fill(s.estimateTime, {
                  balances: new Intl.NumberFormat(locale).format(balances),
                  time:
                    seconds < 60
                      ? s.estimateUnderMinute
                      : fill(s.estimateMinutes, { minutes: Math.ceil(seconds / 60) }),
                })}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{s.readyNone}</p>
          )}
          {mode === "server" && plan.loaded && parsed.entries.length > 0 && activeChains.length > 0 && (
            <CostLine plan={plan} cost={cost} u={s.usage} locale={locale} />
          )}
        </div>
        <button
          type="button"
          disabled={!canScan}
          onClick={() => void startScan()}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Search className="size-4" aria-hidden="true" />
          {s.scan}
        </button>
      </div>

      {saveBar(
        parsed.entries.map((e) => e.address),
        activeChains.map((c) => c.key),
        assets,
      )}

      {notice && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-high/40 bg-high/8 px-4 py-3 text-sm sm:flex-row sm:items-center"
        >
          <p className="flex-1">{notice.text}</p>
          {notice.pro && (
            <a
              href={`/${locale}/pro`}
              className="inline-flex h-9 items-center rounded-lg bg-primary px-3 font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {s.refused.seePro}
            </a>
          )}
          {notice.stopJob && (
            <button
              type="button"
              onClick={() => void control("cancel", notice.stopJob)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 hover:border-primary"
            >
              <X className="size-4" aria-hidden="true" />
              {s.refused.stopOther}
            </button>
          )}
        </div>
      )}

      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        <li className="flex items-center gap-2">
          <Lock className="size-4 text-low" aria-hidden="true" />
          {s.trust.public}
        </li>
        <li className="flex items-center gap-2">
          <Check className="size-4 text-low" aria-hidden="true" />
          {s.trust.notStored}
        </li>
        <li className="flex items-center gap-2">
          <Check className="size-4 text-low" aria-hidden="true" />
          {s.trust.noWallet}
        </li>
      </ul>
    </div>
  );
}

function Step({
  n,
  title,
  hint,
  className,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-2xl border bg-card p-4 sm:p-5", className)} aria-label={title}>
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
          {n}
        </span>
        <h2 className="font-sans text-base font-semibold">{title}</h2>
        <span className="ms-auto text-xs text-muted-foreground">{hint}</span>
      </div>
      {children}
    </section>
  );
}

/** One chip per selected network: the contract (shortened), with decimals once when they are the same everywhere. */
function TokenDeployments({ s, token, chains }: { s: BatchStrings; token: ScanAsset; chains: BatchChain[] }) {
  const on = chains.flatMap((c) => (token.chains[c.key] ? [{ chain: c, d: token.chains[c.key]! }] : []));
  const missing = chains.filter((c) => !token.chains[c.key]);
  const decimals = new Set(on.map((x) => x.d.decimals));
  const same = decimals.size === 1;
  return (
    <div className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
      <ul className="flex flex-wrap gap-1">
        {on.map(({ chain, d }) => (
          <li
            key={chain.key}
            title={`${chain.name} ${d.address}`}
            className="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5"
          >
            <ChainIcon chain={chain.key} size={14} />
            <span className="sr-only">{chain.name}</span>
            <span className="technical" dir="ltr">
              {d.address.slice(0, 6)}…{d.address.slice(-4)}
            </span>
            {!same && <span>· {fill(s.decimals, { decimals: d.decimals })}</span>}
          </li>
        ))}
      </ul>
      {same && on.length > 0 && <p>{fill(s.decimals, { decimals: [...decimals][0]! })}</p>}
      {missing.map((c) => (
        <p key={c.key}>{fill(s.notOnChain, { chain: c.name })}</p>
      ))}
    </div>
  );
}

interface TokenInfoResponse {
  ok: boolean;
  data?: { token: { name: string; symbol: string; decimals: number } | null };
}

function AssetPicker({
  s,
  chains,
  selected,
  tokens,
  setTokens,
  knownAssets,
}: {
  s: BatchStrings;
  chains: BatchChain[];
  selected: BatchChain[];
  tokens: ScanAsset[];
  setTokens: (fn: (list: ScanAsset[]) => ScanAsset[]) => void;
  knownAssets: BatchAssetDef[];
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const full = tokens.length >= MAX_TOKENS;
  const suggestions = knownAssets.filter(
    (def) => !tokens.some((t) => t.key === def.key) && selected.some((c) => def.chains[c.key]),
  );
  const chainName = (key: string) => chains.find((c) => c.key === key)?.name ?? key;

  const add = (asset: ScanAsset) => {
    setError("");
    if (full) return setError(s.tokenLimit);
    const addresses = new Set(tokens.flatMap((t) => Object.values(t.chains).map((d) => d?.address.toLowerCase())));
    if (Object.values(asset.chains).some((d) => d && addresses.has(d.address.toLowerCase()))) {
      return setError(s.alreadyAdded);
    }
    setTokens((list) => [...list, asset]);
  };

  const addContract = async () => {
    const value = input.trim();
    setError("");
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) return setError(s.notToken);
    if (full) return setError(s.tokenLimit);
    setBusy(true);
    try {
      const found = await Promise.all(
        chains.map(async (chain) => {
          const response = await fetch(`/api/v1/token-info?chain=${chain.key}&address=${value.toLowerCase()}`);
          const json = (await response.json()) as TokenInfoResponse;
          if (!json.ok) throw new Error("lookup");
          return [chain.key, json.data?.token ?? null] as const;
        }),
      );
      const on = found.filter(([, token]) => token);
      if (on.length === 0) return setError(s.notToken);
      const first = on[0]![1]!;
      add({
        key: value.toLowerCase(),
        symbol: first.symbol || value.slice(0, 8),
        name: first.name,
        chains: Object.fromEntries(on.map(([key, token]) => [key, { address: value, decimals: token!.decimals }])),
      });
      setInput("");
    } catch {
      setError(s.lookupFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
        <span className="hidden shrink-0 -space-x-1.5 sm:flex">
          {selected.map((c) => (
            <ChainIcon key={c.key} chain={c.key} size={20} className="ring-2 ring-card" />
          ))}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {s.nativeCoin}{" "}
            <span className="font-normal text-muted-foreground">
              {[...new Set(selected.map((c) => c.nativeSymbol))].join(" · ")}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">{selected.map((c) => c.name).join(" · ")}</p>
        </div>
        <span className="shrink-0 text-xs text-muted-foreground">{s.alwaysIncluded}</span>
      </div>
      {tokens.map((token) => (
        <div key={token.key} className="flex items-start gap-3 rounded-xl border px-3 py-2.5">
          <Layers className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <bdi className="font-semibold">{token.symbol}</bdi>{" "}
              <bdi className="text-muted-foreground">{token.name}</bdi>
            </p>
            <TokenDeployments s={s} token={token} chains={selected} />
          </div>
          <button
            type="button"
            onClick={() => setTokens((list) => list.filter((t) => t.key !== token.key))}
            aria-label={fill(s.remove, { symbol: token.symbol })}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      {!full && (
        <div className="rounded-xl border border-dashed px-3 py-2.5 focus-within:ring-2 focus-within:ring-ring">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void addContract();
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={s.addPlaceholder}
              aria-label={s.addPlaceholder}
              spellCheck={false}
              dir="ltr"
              className="technical min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:font-sans placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm hover:border-primary disabled:opacity-50"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              {s.add}
            </button>
          </form>
          {suggestions.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {s.pick}
              {suggestions.slice(0, 10).map((def) => (
                <button
                  key={def.key}
                  type="button"
                  onClick={() => add(fromDef(def))}
                  title={def.name}
                  className="rounded-full border px-2 py-0.5 text-foreground hover:border-primary"
                >
                  {def.symbol}
                  {(() => {
                    const on = selected.filter((c) => def.chains[c.key]);
                    if (selected.length < 2 || on.length === selected.length) return null;
                    return (
                      <span className="ms-1 text-muted-foreground">
                        (
                        {on.length === 1
                          ? fill(s.onlyOn, { chain: chainName(on[0]!.key) })
                          : fill(s.onSome, { count: on.length, total: selected.length })}
                        )
                      </span>
                    );
                  })()}
                </button>
              ))}
            </p>
          )}
        </div>
      )}
      {busy && <p className="text-xs text-muted-foreground">{s.checking}</p>}
      {error && (
        <p role="alert" className="text-xs text-critical">
          {error}
        </p>
      )}
    </div>
  );
}
