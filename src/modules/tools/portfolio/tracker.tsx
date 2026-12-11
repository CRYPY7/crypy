"use client";

import { ProLockedLink } from "@/components/plans/pro-locked";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  Ellipsis,
  KeyRound,
  Loader2,
  Pencil,
  PieChart,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PortfolioAccount, WatchForChanges } from "./account";
import { PortfolioBackup } from "./backup";
import { BuyPrices, matchesBuyPrice, useBuyPrices } from "./buy-prices";
import { versusBuy } from "@/lib/portfolio/buy-import";
import { ManualEntries } from "./manual";
import { ChainIcon } from "@/components/chain-icon";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatUsd } from "@/lib/format/money";
import type { ChainHoldings } from "@/lib/portfolio/holdings";
import { type CombinedHolding, type WalletOverview, combinePortfolio, portfolioCsv } from "@/lib/portfolio/combine";
import {
  type ChainQuotes,
  type HoldingSort,
  type Quote,
  arrangeHoldings,
  changeTokens,
  dayChange,
} from "@/lib/portfolio/day-change";
import { HISTORY_RANGES, type HistoryRange } from "@/lib/portfolio/history";
import { concentration } from "@/lib/portfolio/concentration";
import { checkWalletInput, cleanLabel } from "@/lib/portfolio/input";
import { FREE_CHAINS, LIMITS, extraList } from "@/lib/plans/plans";
import { usePlan } from "@/lib/plans/use-plan";
import {
  PORTFOLIO_KEY,
  type PortfolioData,
  type SavedWallet,
  type Snapshot,
  nextSnapshot,
  parsePortfolio,
  serializePortfolio,
} from "@/lib/portfolio/storage";
import { PortfolioActivity } from "./activity";
import { type HistorySource, PortfolioHistory, SPARK_EVENT, SPARK_KEY } from "./history";
import { type PnlSource, RealizedPnl } from "./realized";
import { cn } from "@/lib/utils";
import { Panel, fill, inputClass } from "@/modules/tools/shared/ui";
import { useWallet } from "@/wallets/wallet-root";

import type { PortfolioProps, PortfolioStrings } from "./widget";
import {
  SAFETY_KEY,
  type SafetyCache,
  type SafetyReport,
  forgetSafety,
  freshEntry,
  parseSafetyCache,
  rememberSafety,
  serializeSafetyCache,
} from "@/lib/portfolio/safety-cache";

interface WalletReport {
  overview: {
    chains: ChainHoldings[];
    unavailable: string[];
    pricesAvailable: boolean;
    /** Chains shown from an earlier reading (stabilization S2). */
    saved?: Record<string, string>;
    refreshing?: Record<string, string>;
    completing?: string[];
    /** R3: chains still being read (not in `chains` yet). */
    pending?: string[];
  };
}

type LoadState = { status: "loading" } | { status: "ok"; report: WalletReport } | { status: "error"; limited: boolean };
/**
 * B-034: read after the balances, in its own request, so balances never wait for it; remembered in this browser for
 * 6 hours (safety-cache.ts). No entry: not asked yet (balances still loading) or checking.
 */
type SafetyState = { status: "ok"; report: SafetyReport; at: number } | { status: "error" };

function readSafetyCache(): SafetyCache {
  try {
    return parseSafetyCache(localStorage.getItem(SAFETY_KEY));
  } catch {
    return {};
  }
}

function writeSafetyCache(cache: SafetyCache) {
  try {
    localStorage.setItem(SAFETY_KEY, serializeSafetyCache(cache));
  } catch {
    // Storage blocked or full: the result is still shown for this visit.
  }
}

/** Chain colours for the by-chain bar (brand-like hues that read in both themes). */
const chainColor: Record<string, string> = {
  ethereum: "#7b8cf0",
  bsc: "#e8b30b",
  base: "#2f6bff",
  arbitrum: "#2a9fd6",
  polygon: "#8247e5",
  optimism: "#ff0420",
  avalanche: "#e84142",
  linea: "#61dfff",
};
const PARALLEL = 4;
/** Safety checks are heavier (GoPlus and on-chain scans per chain): fewer at once, behind the balances. */
const SAFETY_PARALLEL = 2;
/** B-035: how often, and how long apart, a wallet whose token list is still being read is read again. */
const COMPLETING_TRIES = 6;
const COMPLETING_DELAY_MS = 4_000;

/**
 * Balances still being read on the server: a token list still completing, or (R2, stored first) a stored reading
 * shown while the fresh one finishes. Both are read again quietly, so fresh numbers replace them.
 */
function stillReading(report: WalletReport): boolean {
  return Boolean(
    report.overview.completing?.length ||
    report.overview.pending?.length ||
    Object.keys(report.overview.refreshing ?? {}).length,
  );
}
const HOLDINGS_PAGE = 25;

/**
 * The one network a signed-in free account adds to Ethereum and BNB Chain (plan of 2026-12-05), kept in this browser
 * with the rest of the portfolio. The server applies it only on a free account's plan.
 */
const EXTRA_KEY = "crypy.portfolioExtraChain";

const PORTFOLIO_TABS = ["overview", "holdings", "history", "pnl", "activity"] as const;
type PortfolioTab = (typeof PORTFOLIO_TABS)[number];

interface Spark {
  range: HistoryRange;
  at: number;
  points: [string, number | null][];
}

function readSpark(): string | null {
  try {
    return window.localStorage.getItem(SPARK_KEY);
  } catch {
    return null;
  }
}

function subscribeSpark(listener: () => void) {
  window.addEventListener(SPARK_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(SPARK_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

function parseSpark(raw: string | null): Spark | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Spark;
    if (!HISTORY_RANGES.includes(value.range) || !Array.isArray(value.points)) return null;
    const points = value.points.filter(
      (p): p is [string, number | null] =>
        Array.isArray(p) && typeof p[0] === "string" && (p[1] === null || Number.isFinite(p[1])),
    );
    return { range: value.range, at: Number(value.at) || 0, points: points.slice(-400) };
  } catch {
    return null;
  }
}

function readExtra(): string | null {
  try {
    const value = window.localStorage.getItem(EXTRA_KEY);
    return value && /^[a-z0-9-]{1,32}(,[a-z0-9-]{1,32}){0,9}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

const extraListeners = new Set<() => void>();
function subscribeExtra(listener: () => void) {
  extraListeners.add(listener);
  return () => extraListeners.delete(listener);
}

function portfolioUrl(address: string, part?: "safety") {
  const query = new URLSearchParams();
  if (part) query.set("part", part);
  const extra = readExtra();
  if (extra) query.set("extra", extra);
  const text = query.toString();
  return `/api/v1/address/${address}/portfolio${text ? `?${text}` : ""}`;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function usd(value: number, locale: string) {
  return value > 0 && value < 0.01 ? `< ${formatUsd(0.01, locale)}` : formatUsd(value, locale);
}

/**
 * The saved portfolio as a small external store over localStorage: every open tab stays in step, and a browser that
 * blocks storage (private mode) still works for the visit from an in-memory copy.
 */
const listeners = new Set<() => void>();
let memoryCopy: string | null = null;

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(PORTFOLIO_KEY) ?? memoryCopy;
  } catch {
    return memoryCopy;
  }
}

function writeSaved(data: PortfolioData) {
  memoryCopy = serializePortfolio(data);
  try {
    window.localStorage.setItem(PORTFOLIO_KEY, memoryCopy);
  } catch {
    // Storage blocked or full: the in-memory copy keeps this visit working.
  }
  for (const listener of listeners) listener();
}

function subscribeSaved(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === PORTFOLIO_KEY) listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function since(at: number, now: number, locale: string) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 60) return rtf.format(-Math.max(1, minutes), "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 48) return rtf.format(-hours, "hour");
  return rtf.format(-Math.round(hours / 24), "day");
}

export default function PortfolioTracker({
  strings: s,
  locale,
  chainNames,
  extraNetworks = [],
  addressPrefix,
  tokenPrefix,
  txPrefix,
  activityStrings,
  historyStrings,
  buyStrings,
  realizedStrings,
  suspiciousStrings,
}: PortfolioProps) {
  const { state: wallet } = useWallet();
  const buyPrices = useBuyPrices();
  // The saved portfolio, read from this browser (undefined on the server and before hydration).
  const raw = useSyncExternalStore(subscribeSaved, readSaved, () => undefined);
  const data = useMemo(() => (raw === undefined ? null : parsePortfolio(raw)), [raw]);
  const [loads, setLoads] = useState<Record<string, LoadState>>({});
  const [safety, setSafety] = useState<Record<string, SafetyState>>({});
  /** For "Checked 2 hours ago": updated once a minute. */
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [comparison, setComparison] = useState<{ snapshot: Snapshot; now: number } | null>(null);
  const [dialog, setDialog] = useState<{ edit?: SavedWallet } | null>(null);
  const [showAll, setShowAll] = useState(false);
  /** Latest request per address: an older answer never overwrites a newer one. */
  const requests = useRef(new Map<string, number>());
  /** Safety checks waiting for a free slot, and how many run (B-034). */
  const safetyQueue = useRef<{ address: string; id: number }[]>([]);
  const safetyRunning = useRef(0);

  /**
   * B-035: a wallet with thousands of tokens is shown after its first part; its full list is still being read on the
   * server. Its balances are read again quietly (no loading state, safety untouched) a few seconds later.
   */
  const followCompleting = useCallback((address: string, id: number) => {
    void (async () => {
      for (let attempt = 1; attempt <= COMPLETING_TRIES; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, COMPLETING_DELAY_MS));
        if (requests.current.get(address) !== id) return; // refreshed or removed meanwhile
        try {
          const response = await fetch(portfolioUrl(address), {
            headers: { accept: "application/json" },
          });
          const body = (await response.json()) as { ok: boolean; data?: WalletReport };
          if (!body.ok || !body.data || requests.current.get(address) !== id) return;
          const report = body.data;
          setLoads((prev) => ({ ...prev, [address]: { status: "ok", report } }));
          if (!stillReading(report)) return;
        } catch {
          return; // The balances already shown stay; the next refresh reads again.
        }
      }
    })();
  }, []);

  /** Reads queued safety checks, SAFETY_PARALLEL at a time. */
  const pumpSafety = useCallback(() => {
    const worker = async () => {
      for (let next = safetyQueue.current.shift(); next; next = safetyQueue.current.shift()) {
        const { address, id } = next;
        if (requests.current.get(address) !== id) continue; // refreshed or removed meanwhile
        let result: SafetyState;
        try {
          const response = await fetch(portfolioUrl(address, "safety"), {
            headers: { accept: "application/json" },
          });
          const body = (await response.json()) as { ok: boolean; data?: SafetyReport };
          const at = Date.now();
          result = body.ok && body.data ? { status: "ok", report: body.data, at } : { status: "error" };
          if (result.status === "ok") writeSafetyCache(rememberSafety(readSafetyCache(), address, result.report, at));
        } catch {
          result = { status: "error" };
        }
        if (requests.current.get(address) === id) setSafety((prev) => ({ ...prev, [address]: result }));
      }
      safetyRunning.current -= 1;
    };
    while (safetyRunning.current < SAFETY_PARALLEL && safetyQueue.current.length) {
      safetyRunning.current += 1;
      void worker();
    }
  }, []);
  const chainName = useCallback((key: string) => chainNames[key] ?? key, [chainNames]);

  /** Reads the wallets, a few at a time. A wallet without an entry in `loads` shows as loading. */
  const fetchWallets = useCallback(
    async (addresses: string[]) => {
      const queue = addresses.map((address) => {
        const id = (requests.current.get(address) ?? 0) + 1;
        requests.current.set(address, id);
        return { address, id };
      });
      const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const { address, id } = next;
          let result: LoadState;
          try {
            const response = await fetch(portfolioUrl(address), {
              headers: { accept: "application/json" },
            });
            const body = (await response.json()) as { ok: boolean; data?: WalletReport };
            result =
              body.ok && body.data
                ? { status: "ok", report: body.data }
                : { status: "error", limited: response.status === 429 };
          } catch {
            result = { status: "error", limited: false };
          }
          if (requests.current.get(address) !== id) continue;
          setLoads((prev) => ({ ...prev, [address]: result }));
          // Balances are shown; the safety badges come from this browser's result of the last 6 hours, else from their
          // own request.
          if (result.status === "ok") {
            if (stillReading(result.report)) followCompleting(address, id);
            const remembered = freshEntry(readSafetyCache(), address, Date.now());
            if (remembered) {
              const state: SafetyState = { status: "ok", report: remembered.report, at: remembered.at };
              setSafety((prev) => ({ ...prev, [address]: state }));
            } else {
              safetyQueue.current.push({ address, id });
              pumpSafety();
            }
          }
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
    },
    [pumpSafety, followCompleting],
  );

  /** Shows wallets as loading again, then reads them (refresh and retry). */
  const reload = (addresses: string[]) => {
    const forget = <T,>(prev: Record<string, T>) => {
      const next = { ...prev };
      for (const a of addresses) delete next[a];
      return next;
    };
    setLoads(forget);
    setSafety(forget);
    void fetchWallets(addresses);
  };

  // Read every saved wallet not read yet: on open, after adding one, or when another tab changes the portfolio.
  useEffect(() => {
    const missing = (data?.wallets ?? []).map((w) => w.address).filter((a) => !requests.current.has(a));
    if (missing.length) void fetchWallets(missing);
  }, [data, fetchWallets]);

  const overviews: WalletOverview[] = useMemo(
    () =>
      (data?.wallets ?? []).map((w) => {
        const load = loads[w.address];
        return {
          address: w.address,
          label: w.label,
          chains: load?.status === "ok" ? load.report.overview.chains : null,
          pricesAvailable: load?.status === "ok" ? load.report.overview.pricesAvailable : true,
        };
      }),
    [data, loads],
  );
  const summary = useMemo(() => combinePortfolio(overviews), [overviews]);
  const concentrated = useMemo(() => concentration(summary), [summary]);
  const loading = (data?.wallets ?? []).some((w) => !loads[w.address] || loads[w.address]!.status === "loading");
  const failed = (data?.wallets ?? []).filter((w) => loads[w.address]?.status === "error");
  const allLoaded = !!data && data.wallets.length > 0 && !loading && failed.length === 0;

  // "Since you last looked": compare with the saved total once every wallet has loaded, then keep the new one.
  // Only once per visit, and only when every price was read (a missing price would look like a loss).
  const snapshotDone = useRef(false);
  useEffect(() => {
    if (!data || !allLoaded || snapshotDone.current) return;
    if (overviews.some((o) => !o.pricesAvailable)) return;
    // A chain left out, or shown from an earlier reading, would make the comparison wrong.
    if (
      Object.values(loads).some(
        (l) =>
          l?.status === "ok" &&
          (l.report.overview.unavailable.length > 0 ||
            l.report.overview.saved ||
            l.report.overview.refreshing ||
            l.report.overview.pending?.length),
      )
    )
      return;
    snapshotDone.current = true;
    const now = Date.now();
    const { compareTo, keep } = nextSnapshot(data.snapshot, summary.totalUsd, now);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- runs once per visit, after the wallets load
    if (compareTo) setComparison({ snapshot: compareTo, now });
    if (keep !== data.snapshot) writeSaved({ ...data, snapshot: keep });
  }, [allLoaded, data, loads, overviews, summary.totalUsd]);

  const reports = (data?.wallets ?? []).flatMap((w) => {
    const load = loads[w.address];
    const check = safety[w.address];
    return load?.status === "ok" && check?.status === "ok" ? [{ wallet: w, report: check.report }] : [];
  });
  /** Wallets whose balances are shown and whose safety checks are still running. */
  const checking = (data?.wallets ?? []).some((w) => loads[w.address]?.status === "ok" && !safety[w.address]);
  const safetyFailed = (data?.wallets ?? []).some((w) => safety[w.address]?.status === "error");
  const approvalWallets = reports.filter((r) => (r.report.approvals?.attention ?? 0) > 0);
  const approvalCount = approvalWallets.reduce((n, r) => n + r.report.approvals!.attention, 0);
  const flagged = reports.flatMap((r) => (r.report.flagged?.tokens ?? []).map((t) => ({ ...t, wallet: r.wallet })));
  const fullyChecked = (r: SafetyReport) =>
    r.approvals !== null && !r.approvals.partial && r.flagged !== null && r.flagged.skipped === 0;
  const someUnchecked = safetyFailed || reports.some((r) => !fullyChecked(r.report));
  const balanceReports = (data?.wallets ?? []).flatMap((w) => {
    const load = loads[w.address];
    return load?.status === "ok" ? [load.report] : [];
  });
  const unavailableChains = [...new Set(balanceReports.flatMap((r) => r.overview.unavailable))];
  const readingChains = [...new Set(balanceReports.flatMap((r) => r.overview.pending ?? []))];
  const pricesMissing = balanceReports.some((r) => !r.overview.pricesAvailable);
  const savedChains = [
    ...new Set(
      balanceReports.flatMap((r) => [
        ...Object.keys(r.overview.saved ?? {}),
        ...Object.keys(r.overview.refreshing ?? {}),
      ]),
    ),
  ];

  const refresh = () => {
    if (!data) return;
    snapshotDone.current = true; // a manual refresh keeps the comparison already shown
    reload(data.wallets.map((w) => w.address));
  };

  const remove = (address: string) => {
    if (!data) return;
    writeSaved({ ...data, wallets: data.wallets.filter((w) => w.address !== address) });
    requests.current.delete(address);
    const forget = <T,>(prev: Record<string, T>) => {
      const next = { ...prev };
      delete next[address];
      return next;
    };
    setLoads(forget);
    setSafety(forget);
    writeSafetyCache(forgetSafety(readSafetyCache(), address));
  };

  /** "Check again": forgets this wallet's remembered result and runs its safety checks now. */
  const checkAgain = (address: string) => {
    const id = requests.current.get(address);
    if (id === undefined) return;
    writeSafetyCache(forgetSafety(readSafetyCache(), address));
    setSafety((prev) => {
      const next = { ...prev };
      delete next[address];
      return next;
    });
    safetyQueue.current.push({ address, id });
    pumpSafety();
  };

  const saveWallet = (address: string, label: string, editing?: SavedWallet) => {
    if (!data) return;
    if (editing) {
      writeSaved({ ...data, wallets: data.wallets.map((w) => (w.address === editing.address ? { ...w, label } : w)) });
      return;
    }
    // A wallet added later starts a fresh comparison, so its value isn't shown as a gain.
    writeSaved({ wallets: [...data.wallets, { address, label, addedAt: Date.now() }], snapshot: null });
    snapshotDone.current = true;
    setComparison(null);
  };

  const plan = usePlan();
  // The extra networks (visitors, comma-separated): read from this browser after the first render.
  const extra = useSyncExternalStore(subscribeExtra, readExtra, () => null);
  const extraPicked = extraList(extra)
    .filter((key) => extraNetworks.includes(key))
    .slice(0, plan.limits.extraChains);
  const chooseExtra = (value: string | null) => {
    try {
      if (value) window.localStorage.setItem(EXTRA_KEY, value);
      else window.localStorage.removeItem(EXTRA_KEY);
    } catch {
      // Storage blocked: the choice can't be kept, so nothing changes.
      return;
    }
    for (const listener of extraListeners) listener();
    // Saved safety results were read without (or with other) extra networks: read everything again.
    writeSafetyCache({});
    refresh();
  };

  const [tab, setTab] = useState<PortfolioTab>(() => {
    if (typeof window === "undefined") return "overview";
    const hash = window.location.hash.slice(1) as PortfolioTab;
    return PORTFOLIO_TABS.includes(hash) ? hash : "overview";
  });
  const chooseTab = (next: PortfolioTab) => {
    setTab(next);
    try {
      window.history.replaceState(null, "", next === "overview" ? window.location.pathname : `#${next}`);
    } catch {
      // History blocked: the tab still changes.
    }
  };
  const [sort, setSort] = useState<{ by: HoldingSort; desc: boolean }>({ by: "value", desc: true });
  const [showSmall, setShowSmall] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sparkRaw = useSyncExternalStore(subscribeSpark, readSpark, () => null);
  const spark = useMemo(() => parseSpark(sparkRaw), [sparkRaw]);

  // The 24-hour column and change: prices now and 24 hours ago for the largest holdings, once the balances are in.
  const [quotes, setQuotes] = useState<ChainQuotes>({});
  const changeAsk = useMemo(() => (loading ? null : JSON.stringify(changeTokens(overviews))), [loading, overviews]);
  useEffect(() => {
    if (!changeAsk) return;
    let live = true;
    const wanted = Object.entries(JSON.parse(changeAsk) as Record<string, string[]>);
    void Promise.all(
      wanted.map(async ([chain, tokens]) => {
        try {
          const response = await fetch("/api/v1/portfolio/changes", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ chain, tokens }),
          });
          const body = (await response.json()) as { ok: boolean; data?: { quotes: Record<string, Quote> } };
          return body.ok && body.data ? ([chain, body.data.quotes] as const) : null;
        } catch {
          return null;
        }
      }),
    ).then((answers) => {
      if (live) setQuotes(Object.fromEntries(answers.filter((a) => a !== null)));
    });
    return () => {
      live = false;
    };
  }, [changeAsk]);
  const day = useMemo(() => dayChange(overviews, quotes), [overviews, quotes]);

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([portfolioCsv(summary, chainName)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `crypy-portfolio-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!data) {
    return (
      <Panel>
        <p className="text-muted-foreground" aria-busy="true">
          {s.loadingSaved}
        </p>
      </Panel>
    );
  }

  const connected = wallet.status === "connected" && wallet.address ? wallet.address : null;
  const connectedSaved = connected && data.wallets.some((w) => w.address.toLowerCase() === connected.toLowerCase());
  // Plan limit (lib/plans/plans.ts). Wallets already saved stay; only new ones are refused.
  const maxWallets = plan.limits.portfolioWallets;
  const full = data.wallets.length >= maxWallets;

  const addDialog = dialog && (
    <WalletDialog
      s={s}
      existing={data.wallets}
      max={maxWallets}
      editing={dialog.edit}
      onClose={() => setDialog(null)}
      onSave={(address, label) => {
        saveWallet(address, label, dialog.edit);
        setDialog(null);
      }}
    />
  );

  if (data.wallets.length === 0) {
    return (
      <>
        <Panel className="flex flex-col items-center gap-4 py-10 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Wallet className="size-7" aria-hidden="true" />
          </span>
          <div className="max-w-md">
            <h2 className="text-xl font-semibold">{s.emptyTitle}</h2>
            <p className="mt-2 text-muted-foreground">{s.emptyText}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setDialog({})} className={primaryButton}>
              <Plus className="size-4" aria-hidden="true" />
              {s.addWallet}
            </button>
            {connected && (
              <button type="button" onClick={() => saveWallet(connected, s.myWallet!)} className={secondaryButton}>
                <Wallet className="size-4" aria-hidden="true" />
                {fill(s.addConnected!, { address: short(connected) })}
              </button>
            )}
          </div>
          <ul className="mt-2 grid max-w-xl gap-2 text-start text-sm text-muted-foreground sm:grid-cols-3">
            <li className="rounded-xl border border-border p-3">{s.emptyPoint1}</li>
            <li className="rounded-xl border border-border p-3">{s.emptyPoint2}</li>
            <li className="rounded-xl border border-border p-3">{s.emptyPoint3}</li>
          </ul>
          <div className="w-full max-w-xl text-start">
            <PortfolioAccount s={s} data={data} save={writeSaved} />
            <PortfolioBackup s={s} data={data} limit={maxWallets} save={writeSaved} />
            <div className="mt-4">
              <ManualEntries s={s} locale={locale} onChainTotal={null} />
            </div>
          </div>
        </Panel>
        {addDialog}
      </>
    );
  }

  const change = comparison ? summary.totalUsd - comparison.snapshot.totalUsd : null;
  const arranged = arrangeHoldings(summary.holdings, sort.by, sort.desc, day?.byKey ?? null);
  const holdings = showAll ? arranged.main : arranged.main.slice(0, HOLDINGS_PAGE);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "always" });
  const share = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const signedUsd = (v: number) => `${v >= 0 ? "+" : "−"}${usd(Math.abs(v), locale)}`;
  const tabs: { key: PortfolioTab; label: string }[] = [
    { key: "overview", label: s.tabOverview! },
    { key: "holdings", label: s.tabHoldings! },
    { key: "history", label: s.tabHistory! },
    { key: "pnl", label: s.tabPnl! },
    { key: "activity", label: s.tabActivity! },
  ];
  const onTabKey = (e: React.KeyboardEvent) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const at = tabs.findIndex((t) => t.key === tab);
    const step = (e.key === "ArrowRight") !== rtl ? 1 : -1;
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (at + step + tabs.length) % tabs.length;
    chooseTab(tabs[next]!.key);
    document.getElementById(`portfolio-tab-${tabs[next]!.key}`)?.focus();
  };
  const sortHeader = (by: HoldingSort, label: string, align: "start" | "end", className?: string) => (
    <th
      className={cn("py-2 font-medium", align === "end" ? "text-end" : "text-start", className ?? "px-2")}
      aria-sort={sort.by === by ? (sort.desc ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 hover:text-foreground"
        onClick={() => setSort((prev) => ({ by, desc: prev.by === by ? !prev.desc : by !== "name" }))}
      >
        {label}
        {sort.by === by &&
          (sort.desc ? (
            <ArrowDown className="size-3" aria-hidden="true" />
          ) : (
            <ArrowUp className="size-3" aria-hidden="true" />
          ))}
      </button>
    </th>
  );
  const holdingRow = (h: CombinedHolding, small: boolean) => {
    const move = day?.byKey.get(h.key);
    return (
      <tr key={h.key} data-testid={small ? "holding-small" : "holding-row"}>
        <td className="px-4 py-2 sm:px-6">
          <span className="flex items-center gap-2">
            <TokenMark holding={h} />
            <span className="min-w-0">
              {h.link ? (
                <a className="font-medium hover:underline" href={`${tokenPrefix}${h.link.chain}/${h.link.address}`}>
                  <bdi>{h.symbol}</bdi>
                </a>
              ) : (
                <bdi className="font-medium">{h.symbol}</bdi>
              )}
              <span className="block max-w-56 truncate text-xs text-muted-foreground">{h.name}</span>
            </span>
          </span>
        </td>
        <td className="px-2 py-2">
          <span className="flex gap-1">
            {h.chains.map((c) => (
              <ChainIcon key={c} chain={c} size={16} />
            ))}
          </span>
        </td>
        <td className="px-2 py-2 text-end tabular-nums">
          {new Intl.NumberFormat(locale, { maximumSignificantDigits: 6 }).format(h.amount)}
        </td>
        <td className="px-2 py-2 text-end tabular-nums">
          {h.valueUsd === null ? <span className="text-muted-foreground">{s.noPrice}</span> : usd(h.valueUsd, locale)}
        </td>
        <td className="px-2 py-2 text-end tabular-nums text-muted-foreground">
          {h.valueUsd !== null && summary.totalUsd > 0 ? share.format(h.valueUsd / summary.totalUsd) : "—"}
        </td>
        <td
          className={cn(
            "px-2 py-2 text-end tabular-nums",
            move === undefined ? "text-muted-foreground" : move < 0 ? "text-critical" : "text-low",
          )}
        >
          {move === undefined ? "—" : percent.format(move)}
        </td>
        {buyPrices.size > 0 && <VsBuy h={h} buyPrices={buyPrices} locale={locale} />}
        <td className="px-4 py-2 text-end tabular-nums sm:px-6">{h.wallets}</td>
      </tr>
    );
  };

  const safetyStatus = checking ? s.safetyChecking : someUnchecked ? s.safetySome : s.safetyClear;

  return (
    <div className="flex flex-col gap-4">
      {/* Summary */}
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <div>
              <p className="text-sm text-muted-foreground">{fill(s.totalOf!, { count: data.wallets.length })}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums sm:text-4xl" data-testid="portfolio-total">
                {loading && summary.loadedWallets === 0 ? "…" : usd(summary.totalUsd, locale)}
              </p>
              {day && !loading && (
                <p
                  className={cn("mt-1 text-sm font-medium tabular-nums", day.usd < 0 ? "text-critical" : "text-low")}
                  data-testid="portfolio-24h"
                  title={fill(s.change24hNote!, { covered: share.format(day.covered) })}
                >
                  {fill(s.change24h!, {
                    change: signedUsd(day.usd),
                    percent: day.percent === null ? "" : percent.format(day.percent),
                  })}
                </p>
              )}
              {change !== null && comparison && Math.abs(change) >= 0.01 && (
                <p className={cn("mt-1 text-sm tabular-nums", change >= 0 ? "text-low" : "text-critical")}>
                  {fill(s.sinceLast!, {
                    change: signedUsd(change),
                    when: since(comparison.snapshot.at, comparison.now, locale),
                  })}
                </p>
              )}
              {loading && (
                <p className="mt-1 text-sm text-muted-foreground" role="status">
                  {fill(s.loadingWallets!, { done: summary.loadedWallets + failed.length, total: data.wallets.length })}
                </p>
              )}
            </div>
            {spark && (
              <Sparkline spark={spark} label={fill(s.sparkLabel!, { range: historyStrings.ranges[spark.range] })} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={refresh} disabled={loading} className={secondaryButton}>
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              {s.refresh}
            </button>
            {plan.limits.richExports ? (
              <button type="button" onClick={exportCsv} disabled={!summary.holdings.length} className={secondaryButton}>
                <Download className="size-4" aria-hidden="true" />
                {s.exportCsv}
              </button>
            ) : (
              <ProLockedLink
                href={`/${locale}/pro`}
                label={s.exportCsv!}
                badge={s.proTag!}
                className={secondaryButton}
                testId="portfolio-export-pro"
              />
            )}
            <button type="button" onClick={() => setDialog({})} disabled={full} className={primaryButton}>
              <Plus className="size-4" aria-hidden="true" />
              {s.addWallet}
            </button>
            <button
              type="button"
              className={cn(secondaryButton, "px-3")}
              aria-expanded={menuOpen}
              aria-controls="portfolio-more"
              aria-label={s.moreOptions}
              title={s.moreOptions}
              onClick={() => setMenuOpen((v) => !v)}
              data-testid="portfolio-more"
            >
              <Ellipsis className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        {(change !== null && comparison && Math.abs(change) >= 0.01) || day ? (
          <p className="mt-2 text-xs text-muted-foreground">{s.notProfit}</p>
        ) : null}

        <div id="portfolio-more" hidden={!menuOpen} className="mt-4 rounded-xl border border-border p-4">
          <PortfolioAccount s={s} data={data} save={writeSaved} />
          <PortfolioBackup s={s} data={data} limit={maxWallets} save={writeSaved} />
        </div>

        {plan.loaded && plan.limits.extraChains !== Infinity && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" data-testid="portfolio-networks">
            <span className="text-muted-foreground">
              {fill(s.networksIncluded!, { chains: FREE_CHAINS.map(chainName).join(", ") })}
            </span>
            {plan.limits.extraChains > 0 ? (
              <span role="group" aria-labelledby="portfolio-extra-label" className="flex flex-wrap items-center gap-2">
                <span id="portfolio-extra-label">
                  {fill(s.extraNetwork!, { count: Math.min(plan.limits.extraChains, extraNetworks.length) })}
                </span>
                {extraNetworks.map((key) => {
                  const on = extraPicked.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      disabled={loading || (!on && extraPicked.length >= plan.limits.extraChains)}
                      onClick={() =>
                        chooseExtra(
                          (on ? extraPicked.filter((k) => k !== key) : [...extraPicked, key]).join(",") || null,
                        )
                      }
                      className={cn(
                        "h-9 rounded-md border px-3 disabled:opacity-50",
                        on ? "border-primary bg-primary/14 font-medium" : "border-input",
                      )}
                    >
                      {chainName(key)}
                    </button>
                  );
                })}
              </span>
            ) : null}
            <a href={`/${locale}/account`} className="font-medium text-primary underline-offset-4 hover:underline">
              {s.extraVisitor}
            </a>
          </div>
        )}

        {(failed.length > 0 ||
          unavailableChains.length > 0 ||
          readingChains.length > 0 ||
          savedChains.length > 0 ||
          pricesMissing) && (
          <div className="mt-4 flex flex-col gap-1 rounded-xl border border-medium/40 bg-medium/8 p-3 text-sm">
            {failed.length > 0 && (
              <p className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-medium" aria-hidden="true" />
                <span>
                  {fill(
                    failed.some((w) => (loads[w.address] as { limited?: boolean }).limited)
                      ? s.rateLimited!
                      : s.someFailed!,
                    {
                      count: failed.length,
                    },
                  )}{" "}
                  <button
                    type="button"
                    className="underline underline-offset-3"
                    onClick={() => reload(failed.map((w) => w.address))}
                  >
                    {s.retry}
                  </button>
                </span>
              </p>
            )}
            {unavailableChains.length > 0 && (
              <p>{fill(s.chainsDown!, { chains: unavailableChains.map(chainName).join(", ") })}</p>
            )}
            {readingChains.length > 0 && (
              <p data-freshness="reading">
                {fill(s.chainsReading!, { chains: readingChains.map(chainName).join(", ") })}
              </p>
            )}
            {savedChains.length > 0 && (
              <p data-freshness="saved">{fill(s.chainsSaved!, { chains: savedChains.map(chainName).join(", ") })}</p>
            )}
            {pricesMissing && <p>{s.pricesMissing}</p>}
          </div>
        )}
      </Panel>

      {/* Sections */}
      <div
        role="tablist"
        aria-label={s.tabsLabel}
        className="flex gap-1 overflow-x-auto pb-1"
        data-testid="portfolio-tabs"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            id={`portfolio-tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={`portfolio-panel-${t.key}`}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => chooseTab(t.key)}
            onKeyDown={onTabKey}
            className={cn(
              "h-10 shrink-0 rounded-xl px-4 text-sm font-medium whitespace-nowrap",
              tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      <div
        role="tabpanel"
        id="portfolio-panel-overview"
        aria-labelledby="portfolio-tab-overview"
        hidden={tab !== "overview"}
        className="flex flex-col gap-4"
      >
        <Panel>
          <dl className="grid gap-3 sm:grid-cols-3">
            <Stat
              value={String(summary.pricedTokens)}
              label={s.statTokens!}
              note={summary.unpricedTokens ? fill(s.statTokensNote!, { count: summary.unpricedTokens }) : undefined}
            />
            <Stat
              value={approvalCount || !checking ? String(approvalCount) : "…"}
              label={s.statApprovals!}
              note={
                approvalCount
                  ? fill(s.inWallets!, { count: approvalWallets.length })
                  : checking
                    ? s.checking
                    : s.noneFound
              }
              tone={approvalCount ? "warn" : undefined}
            />
            <Stat
              value={flagged.length || !checking ? String(flagged.length) : "…"}
              label={s.statFlagged!}
              note={flagged.length ? s.flaggedBy : checking ? s.checking : s.noneFound}
              tone={flagged.length ? "bad" : undefined}
            />
          </dl>
          {!loading && approvalCount === 0 && flagged.length === 0 && (
            <p
              className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"
              data-testid="safety-status"
            >
              {checking ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-3.5" aria-hidden="true" />
              )}
              <span aria-live="polite">{safetyStatus}</span>
              {!checking && someUnchecked && (
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() => data.wallets.forEach((w) => checkAgain(w.address))}
                >
                  {s.retry}
                </button>
              )}
            </p>
          )}

          {summary.byChain.length > 0 && summary.totalUsd > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-sm font-medium">{s.byChain}</p>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                {summary.byChain.map((c) => (
                  <span
                    key={c.chain}
                    style={{ width: `${(c.totalUsd / summary.totalUsd) * 100}%`, background: chainColor[c.chain] }}
                  />
                ))}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {summary.byChain.map((c) => (
                  <li key={c.chain} className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-full"
                      style={{ background: chainColor[c.chain] }}
                      aria-hidden="true"
                    />
                    {chainName(c.chain)}
                    <span className="text-muted-foreground tabular-nums">
                      {usd(c.totalUsd, locale)} · {Math.round((c.totalUsd / summary.totalUsd) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {concentrated && !loading && (
            <div
              role="note"
              data-testid="portfolio-concentration"
              data-level={concentrated.level}
              className={cn(
                "mt-5 flex items-start gap-2 rounded-xl border p-3 text-sm",
                concentrated.level === "warning" ? "border-high/50 bg-high/8" : "border-border bg-muted/40",
              )}
            >
              <PieChart
                className={cn(
                  "mt-0.5 size-4 shrink-0",
                  concentrated.level === "warning" ? "text-high" : "text-muted-foreground",
                )}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <p className="font-medium">
                  {fill(s.concentrationTitle!, {
                    share: `${Math.round(concentrated.share * 100)}%`,
                    symbol: concentrated.holding.symbol,
                  })}
                </p>
                <p className="text-muted-foreground">
                  {s.concentrationBody}{" "}
                  {concentrated.level === "warning" && (
                    <>
                      {s.concentrationUnknown}{" "}
                      {concentrated.holding.link && (
                        <a
                          className="font-medium text-primary hover:underline"
                          href={`${tokenPrefix}${concentrated.holding.link.chain}/${concentrated.holding.link.address}`}
                        >
                          {s.concentrationCheck}
                        </a>
                      )}
                    </>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">{s.concentrationNote}</p>
              </div>
            </div>
          )}
        </Panel>
        {/* Safety */}
        {(approvalCount > 0 || flagged.length > 0) && (
          <Panel>
            <h2 className="text-lg font-semibold">{s.safetyTitle}</h2>
            <div className="mt-3 flex flex-col gap-3">
              {approvalWallets.map(({ wallet: w, report }) => (
                <div key={w.address} className="flex items-start gap-3 rounded-xl border border-high/40 bg-high/8 p-3">
                  <KeyRound className="mt-0.5 size-5 shrink-0 text-high" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-medium">
                      {fill(s.approvalsIn!, { count: report.approvals!.attention, name: w.label || short(w.address) })}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {fill(s.onChains!, { chains: report.approvals!.chains.map(chainName).join(", ") })}
                    </p>
                    <a className="text-sm text-primary hover:underline" href={`${addressPrefix}${w.address}/approvals`}>
                      {s.reviewApprovals}
                    </a>
                  </div>
                </div>
              ))}
              {flagged.map((t) => (
                <div
                  key={`${t.wallet.address}:${t.chain}:${t.address}`}
                  className="flex items-start gap-3 rounded-xl border border-critical/40 bg-critical/8 p-3"
                >
                  <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-medium">
                      {fill(t.reason === "honeypot" ? s.flagHoneypot! : s.flagSellTax!, {
                        symbol: t.symbol,
                        name: t.wallet.label || short(t.wallet.address),
                        chain: chainName(t.chain),
                        tax: t.sellTax === null ? "?" : `${Math.round(t.sellTax * 100)}%`,
                      })}
                    </p>
                    <p className="text-sm text-muted-foreground">{s.flagSource}</p>
                    <a className="text-sm text-primary hover:underline" href={`${tokenPrefix}${t.chain}/${t.address}`}>
                      {s.openReport}
                    </a>
                  </div>
                </div>
              ))}
              {someUnchecked && <p className="text-sm text-muted-foreground">{s.someUnchecked}</p>}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{s.safetyNote}</p>
          </Panel>
        )}

        {/* Wallets */}
        <Panel className="p-0 sm:p-0">
          <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
            <h2 className="text-lg font-semibold">{s.walletsTitle}</h2>
            <span className="text-sm text-muted-foreground">
              {fill(s.walletCount!, { count: data.wallets.length, max: maxWallets })}
            </span>
            {full && plan.tier !== "pro" && (
              <a
                href={`/${locale}/pro`}
                className="text-sm font-semibold text-primary underline"
                data-testid="portfolio-pro"
              >
                {fill(s.morePro!, { max: LIMITS.pro.portfolioWallets })}
              </a>
            )}
          </div>
          <ul className="mt-3 divide-y divide-border border-t border-border">
            {summary.wallets.map((w, i) => {
              const saved = data.wallets[i]!;
              const load = loads[w.address];
              const check = safety[w.address];
              const report = load?.status === "ok" && check?.status === "ok" ? check.report : null;
              const checkingThis = load?.status === "ok" && !check;
              const attention = report?.approvals?.attention ?? 0;
              const risky = report?.flagged?.tokens.length ?? 0;
              const share = summary.totalUsd > 0 ? Math.round((w.totalUsd / summary.totalUsd) * 100) : 0;
              return (
                <li
                  key={w.address}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6"
                  data-testid="portfolio-wallet"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-medium">{w.label || s.unnamed}</p>
                    <p className="technical text-xs text-muted-foreground" dir="ltr">
                      {short(w.address)}
                    </p>
                    {w.chains.length > 0 && (
                      <span className="mt-1 flex gap-1">
                        {w.chains.map((c) => (
                          <ChainIcon key={c.chain} chain={c.chain} size={16} />
                        ))}
                      </span>
                    )}
                  </div>
                  <div className="text-end">
                    <p className="font-semibold tabular-nums">
                      {load?.status === "ok" ? usd(w.totalUsd, locale) : load?.status === "error" ? s.notLoaded : "…"}
                    </p>
                    {load?.status === "ok" && <p className="text-xs text-muted-foreground tabular-nums">{share}%</p>}
                  </div>
                  <div className="flex min-w-36 flex-wrap justify-end gap-1">
                    {attention > 0 && <Badge tone="warn">{fill(s.badgeApprovals!, { count: attention })}</Badge>}
                    {risky > 0 && <Badge tone="bad">{fill(s.badgeFlagged!, { count: risky })}</Badge>}
                    {report && !attention && !risky && fullyChecked(report) && <Badge>{s.badgeNothing}</Badge>}
                    {checkingThis && <Badge>{s.checking}</Badge>}
                    {check?.status === "ok" && (
                      <span className="w-full text-end text-xs text-muted-foreground">
                        {fill(s.checkedAgo!, { when: since(check.at, Math.max(clock, check.at), locale) })}
                        {" · "}
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          onClick={() => checkAgain(w.address)}
                        >
                          {s.checkAgain}
                          <span className="sr-only"> ({w.label || short(w.address)})</span>
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={`${addressPrefix}${w.address}`}
                      className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-primary hover:bg-muted"
                    >
                      {s.open}
                      <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                    </a>
                    <IconButton
                      label={fill(s.editLabel!, { name: w.label || short(w.address) })}
                      onClick={() => setDialog({ edit: saved })}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={fill(s.remove!, { name: w.label || short(w.address) })}
                      onClick={() => remove(w.address)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </IconButton>
                  </div>
                </li>
              );
            })}
          </ul>
          {connected && !connectedSaved && !full && (
            <div className="border-t border-border px-4 py-3 sm:px-6">
              <button
                type="button"
                className="text-sm text-primary hover:underline"
                onClick={() => saveWallet(connected, s.myWallet!)}
              >
                {fill(s.addConnected!, { address: short(connected) })}
              </button>
            </div>
          )}
        </Panel>

        <WatchForChanges s={s} watchlistPath={`/${locale}/tools/watchlist`} count={data.wallets.length} />
        <Panel>
          <ManualEntries s={s} locale={locale} onChainTotal={loading ? null : summary.totalUsd} />
        </Panel>
      </div>

      {/* Holdings */}
      <div
        role="tabpanel"
        id="portfolio-panel-holdings"
        aria-labelledby="portfolio-tab-holdings"
        hidden={tab !== "holdings"}
        className="flex flex-col gap-4"
      >
        <Panel className="p-0 sm:p-0">
          <h2 className="px-4 pt-4 text-lg font-semibold sm:px-6 sm:pt-5">{s.holdingsTitle}</h2>
          <p className="px-4 text-sm text-muted-foreground sm:px-6">{s.holdingsNote}</p>
          {summary.holdings.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted-foreground sm:px-6">{loading ? s.checking : s.noneFound}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm" data-testid="holdings-table">
                <thead className="border-y border-border text-start text-muted-foreground">
                  <tr>
                    {sortHeader("name", s.colToken!, "start", "px-4 sm:px-6")}
                    <th className="px-2 py-2 text-start font-medium">{s.colChains}</th>
                    {sortHeader("amount", s.colAmount!, "end")}
                    {sortHeader("value", s.colValue!, "end")}
                    <th className="px-2 py-2 text-end font-medium">{s.colShare}</th>
                    {sortHeader("change", s.col24h!, "end")}
                    {buyPrices.size > 0 && <th className="px-2 py-2 text-end font-medium">{buyStrings.colVsBuy}</th>}
                    <th className="px-4 py-2 text-end font-medium sm:px-6">{s.colWallets}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {holdings.map((h) => holdingRow(h, false))}
                  {showSmall && arranged.small.map((h) => holdingRow(h, true))}
                </tbody>
              </table>
            </div>
          )}
          {buyPrices.size > 0 && (
            <p className="px-4 pt-3 text-xs text-muted-foreground sm:px-6">{buyStrings.vsBuyNote}</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-muted-foreground sm:px-6">
            <span className="flex flex-col gap-1">
              {arranged.small.length > 0 && (
                <button
                  type="button"
                  className="text-start text-primary hover:underline"
                  aria-expanded={showSmall}
                  onClick={() => setShowSmall((v) => !v)}
                  data-testid="holdings-small"
                >
                  {showSmall ? s.smallHide : fill(s.smallGroup!, { count: arranged.small.length })}
                </button>
              )}
              {arranged.small.length > 0 && <span className="text-xs">{s.smallNote}</span>}
              {summary.hiddenSpam > 0 && <span>{fill(s.spamHidden!, { count: summary.hiddenSpam })}</span>}
            </span>
            {arranged.main.length > HOLDINGS_PAGE && (
              <button type="button" className="text-primary hover:underline" onClick={() => setShowAll((v) => !v)}>
                {showAll ? s.showFewer : fill(s.showAll!, { count: arranged.main.length })}
              </button>
            )}
          </div>
          {day && (
            <p className="px-4 pb-4 text-xs text-muted-foreground sm:px-6">
              {fill(s.change24hNote!, { covered: share.format(day.covered) })}
            </p>
          )}
        </Panel>
        <BuyPrices s={buyStrings} locale={locale} />
      </div>

      {/* History */}
      <div
        role="tabpanel"
        id="portfolio-panel-history"
        aria-labelledby="portfolio-tab-history"
        hidden={tab !== "history"}
      >
        <PortfolioHistory
          s={historyStrings}
          sources={(data.wallets ?? []).flatMap((w): HistorySource[] => {
            const load = loads[w.address];
            if (load?.status !== "ok") return [];
            return load.report.overview.chains.map((c) => ({
              wallet: w.address,
              chain: c.chain,
              nativeSymbol: c.visible.find((h) => h.kind === "native")?.symbol ?? "",
              tokens: c.visible
                .filter((h) => h.kind === "token" && h.address && !h.spam)
                .slice(0, 60)
                .map((h) => ({ address: h.address!, decimals: h.amount.decimals, symbol: h.symbol })),
            }));
          })}
          locale={locale}
          chainNames={chainNames}
          maxDays={(plan.tier === "pro" ? LIMITS.pro : LIMITS.free).portfolioHistoryDays}
          extra={extra}
          proHref={`/${locale}/pro`}
        />
      </div>

      {/* P&L */}
      <div role="tabpanel" id="portfolio-panel-pnl" aria-labelledby="portfolio-tab-pnl" hidden={tab !== "pnl"}>
        <RealizedPnl
          s={realizedStrings}
          sources={(data.wallets ?? []).flatMap((w): PnlSource[] => {
            const load = loads[w.address];
            if (load?.status !== "ok") return [];
            return load.report.overview.chains.map((c) => ({ wallet: w.address, chain: c.chain }));
          })}
          wallets={data.wallets.map((w) => w.address)}
          locale={locale}
          chainNames={chainNames}
          maxDays={(plan.tier === "pro" ? LIMITS.pro : LIMITS.free).realizedPnlDays}
          extra={extra}
          proHref={`/${locale}/pro`}
        />
      </div>

      {/* Activity */}
      <div
        role="tabpanel"
        id="portfolio-panel-activity"
        aria-labelledby="portfolio-tab-activity"
        hidden={tab !== "activity"}
      >
        <PortfolioActivity
          s={activityStrings}
          suspicious={suspiciousStrings}
          wallets={data.wallets.map((w) => ({ address: w.address, label: w.label }))}
          locale={locale}
          chainNames={chainNames}
          addressPrefix={addressPrefix}
          txPrefix={txPrefix}
          proHref={`/${locale}/pro`}
        />
      </div>

      <p className="text-xs text-muted-foreground">{s.privacyNote}</p>
      {addDialog}
    </div>
  );
}

const NATIVE_ICON: Record<string, string> = { ETH: "ethereum", BNB: "bsc", POL: "polygon", AVAX: "avalanche" };
const COIN_ICON: Record<string, string> = { "asset:usdt": "usdt", "asset:usdc": "usdc" };

/**
 * A holding's mark: the coin's own logo where CRYPY ships one (network coins, USDT, USDC: local CC0 files), otherwise
 * its first letter. No outside logo service: images load only from this site.
 */
function TokenMark({ holding }: { holding: CombinedHolding }) {
  const native = holding.key.startsWith("native:") ? NATIVE_ICON[holding.symbol] : undefined;
  if (native) return <ChainIcon chain={native} size={24} />;
  const coin = COIN_ICON[holding.key];
  if (coin)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/coins/${coin}.svg`} width={24} height={24} alt="" aria-hidden="true" className="shrink-0" />
    );
  return (
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
    >
      {Array.from(holding.symbol)[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

/** The summary's small chart: the total series of the last "Value over time" reading kept in this browser. */
function Sparkline({ spark, label }: { spark: Spark; label: string }) {
  const values = spark.points.map(([, v]) => v).filter((v): v is number => v !== null);
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const known = spark.points.flatMap(([, v], i) => (v === null ? [] : [{ i, v }]));
  const line = known
    .map(
      ({ i, v }, n) =>
        `${n ? "L" : "M"}${((i / (spark.points.length - 1)) * 120).toFixed(1)},${(36 - ((v - min) / span) * 32).toFixed(1)}`,
    )
    .join("");
  const up = values.at(-1)! >= values[0]!;
  return (
    <figure className="flex flex-col gap-1" dir="ltr" data-testid="portfolio-spark">
      <svg
        viewBox="0 0 120 40"
        width="120"
        height="40"
        className={up ? "text-low" : "text-critical"}
        role="img"
        aria-label={label}
      >
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

/** Today's price against the visitor's average buy price (from their file), for coins and well-known tokens. */
function VsBuy({
  h,
  buyPrices,
  locale,
}: {
  h: { key: string; symbol: string; amount: number; valueUsd: number | null };
  buyPrices: ReturnType<typeof useBuyPrices>;
  locale: string;
}) {
  const bought = matchesBuyPrice(h.key) ? buyPrices.get(h.symbol.toUpperCase()) : undefined;
  const vs = bought && h.valueUsd !== null ? versusBuy(bought.averageBuy, h.amount, h.valueUsd) : null;
  if (!vs) return <td className="px-2 py-2 text-end text-muted-foreground">—</td>;
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "always" });
  return (
    <td
      className={cn("px-2 py-2 text-end tabular-nums", vs.usd < 0 ? "text-critical" : "text-low")}
      data-testid="vs-buy"
    >
      {percent.format(vs.percent)}
      <span className="block text-xs">
        {vs.usd < 0 ? "−" : "+"}
        {usd(Math.abs(vs.usd), locale)}
      </span>
    </td>
  );
}

const primaryButton =
  "inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const secondaryButton =
  "inline-flex h-10 items-center gap-2 rounded-xl border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50";

function Stat({ value, label, note, tone }: { value: string; label: string; note?: string; tone?: "warn" | "bad" }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "text-2xl font-semibold tabular-nums",
          tone === "warn" && "text-high",
          tone === "bad" && "text-critical",
        )}
      >
        {value}
      </dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "warn" | "bad" }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "warn"
          ? "bg-high/14 text-high"
          : tone === "bad"
            ? "bg-critical/14 text-critical"
            : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

/** Add or rename a wallet. Read from the form on submit; a pasted seed phrase or key is cleared at once, never kept. */
function WalletDialog({
  s,
  existing,
  max,
  editing,
  onClose,
  onSave,
}: {
  s: PortfolioStrings;
  existing: SavedWallet[];
  max: number;
  editing?: SavedWallet;
  onClose: () => void;
  onSave: (address: string, label: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const addressRef = useRef<HTMLInputElement>(null);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const label = cleanLabel(String(form.get("label") ?? ""));
    if (editing) return onSave(editing.address, label);
    const checked = checkWalletInput(String(form.get("address") ?? ""));
    if (checked.kind !== "ok") {
      if (checked.kind === "secret" && addressRef.current) addressRef.current.value = "";
      return setError(
        checked.kind === "secret"
          ? s.errSecret!
          : checked.kind === "checksum"
            ? s.errChecksum!
            : checked.kind === "empty"
              ? s.errEmpty!
              : s.errInvalid!,
      );
    }
    if (existing.some((w) => w.address === checked.address)) return setError(s.errDuplicate!);
    if (existing.length >= max) return setError(fill(s.errFull!, { max }));
    onSave(checked.address, label);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{editing ? s.editTitle : s.addTitle}</DialogTitle>
        <DialogDescription>{s.addText}</DialogDescription>
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          {!editing && (
            <div>
              <label htmlFor="portfolio-address" className="mb-1 block text-sm font-medium">
                {s.addressLabel}
              </label>
              <input
                ref={addressRef}
                id="portfolio-address"
                name="address"
                autoComplete="off"
                spellCheck={false}
                dir="ltr"
                placeholder="0x…"
                aria-invalid={error ? true : undefined}
                aria-describedby="portfolio-address-error"
                onChange={() => error && setError(null)}
                className={cn(inputClass, "technical text-sm")}
              />
              <p id="portfolio-address-error" role="alert" className="mt-2 text-sm text-critical empty:hidden">
                {error}
              </p>
            </div>
          )}
          <div>
            <label htmlFor="portfolio-label" className="mb-1 block text-sm font-medium">
              {s.labelLabel}
            </label>
            <input
              id="portfolio-label"
              name="label"
              maxLength={40}
              defaultValue={editing?.label ?? ""}
              placeholder={s.labelPlaceholder}
              className={inputClass}
            />
          </div>
          <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">{s.watchOnly}</p>
          <div className="flex justify-end gap-2">
            <DialogClose className={secondaryButton}>{s.cancel}</DialogClose>
            <button type="submit" className={primaryButton}>
              {editing ? s.save : s.add}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
