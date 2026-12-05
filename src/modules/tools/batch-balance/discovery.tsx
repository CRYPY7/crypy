"use client";

import { Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { ChainIcon } from "@/components/chain-icon";
import { formatAmount } from "@/lib/format/amount";
import { formatUsd } from "@/lib/format/money";
import { usePlan } from "@/lib/plans/use-plan";
import { LIMITS } from "@/lib/plans/plans";
import { cn } from "@/lib/utils";
import { fill } from "@/modules/tools/shared/ui";
import {
  DISCOVER_CHUNK,
  DISCOVER_SHOWN,
  type DiscoverChunk,
  type DiscoveredToken,
  type DiscoveryState,
  addChunk,
  assetFor,
  emptyDiscovery,
  inScan,
  ranked,
  sampleWallets,
  toPrice,
  withPrices,
} from "./extras";
import type { ScanAsset, ScanRow } from "./results";
import type { BatchChain, BatchStrings } from "./widget";

type Answer<T> = { ok: true; data: T } | { ok: false; error: { code: string } };
type Refusal = { refused: "daily" | "unavailable" | "gone" | "spent" | "chain" | "budget"; perDay?: number };

/** A POST that never throws: a page instead of JSON (a proxy's error page) or no answer becomes an error code. */
async function post<T>(url: string, body: unknown): Promise<Answer<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    return { ok: false, error: { code: "network" } };
  }
  try {
    return (await response.json()) as Answer<T>;
  } catch {
    return { ok: false, error: { code: `HTTP ${response.status}` } };
  }
}

/** Errors worth another try: limits, outages and proxies' error pages. */
const retryable = (code: string) =>
  code === "RATE_LIMITED" || code === "UPSTREAM_UNAVAILABLE" || code === "network" || code.startsWith("HTTP ");

const MAX_TOKENS = 5;

/**
 * "Find other tokens these wallets hold" (Batch Scanner Part B): looks through a sample of the scanned wallets with
 * the server's token discovery, lists the tokens most of them hold, and lets the visitor add them to the next scan.
 */
export function Discovery({
  s,
  locale,
  chains,
  rows,
  scanChains,
  nextTokens,
  onAdd,
  onScanAgain,
}: {
  s: BatchStrings;
  locale: string;
  chains: BatchChain[];
  rows: ScanRow[];
  /** The chains of the finished scan. */
  scanChains: string[];
  /** The tokens of the next scan (what "Add to scan" changes). */
  nextTokens: ScanAsset[];
  onAdd: (asset: ScanAsset) => void;
  onScanAgain: () => void;
}) {
  const d = s.extras.discover;
  const plan = usePlan();
  const number = new Intl.NumberFormat(locale);
  const [state, setState] = useState<DiscoveryState>(emptyDiscovery);
  const [phase, setPhase] = useState<"idle" | "starting" | "running" | "done">("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [problem, setProblem] = useState<{ text: string; pro?: boolean } | null>(null);
  /** Per chain: why its wallets couldn't be looked through (the search goes on with the other chains). */
  const [chainErrors, setChainErrors] = useState<Record<string, string>>({});
  const [stopped, setStopped] = useState(false);
  const [spam, setSpam] = useState(false);
  const [added, setAdded] = useState(0);
  const stop = useRef(false);
  const chainName = (key: string) => chains.find((c) => c.key === key)?.name ?? key;
  const perRun = plan.limits.discoverWallets;
  const wallets = new Set(rows.filter((r) => r.status === "ok").map((r) => r.entry.address.toLowerCase())).size;
  const sampleSize = Math.min(perRun, wallets);
  const full = nextTokens.length >= MAX_TOKENS;

  const refusalText = (r: Refusal): { text: string; pro?: boolean } =>
    r.refused === "daily"
      ? { text: fill(d.refused.daily, { perDay: r.perDay ?? plan.limits.discoveriesPerDay }), pro: true }
      : r.refused === "unavailable"
        ? { text: d.refused.unavailable }
        : r.refused === "budget"
          ? { text: d.refused.budget }
          : r.refused === "gone"
            ? { text: d.refused.gone }
            : { text: `${d.refused.error} (${r.refused})` };

  const run = async () => {
    setProblem(null);
    setStopped(false);
    setAdded(0);
    setChainErrors({});
    stop.current = false;
    setPhase("starting");
    let current = emptyDiscovery();
    setState(current);
    try {
      const start = await post<{ id: string; wallets: number; chains: string[] } | Refusal>("/api/v1/batch-discover", {
        chains: scanChains,
        wallets: sampleSize,
      });
      if (!start.ok) throw new Error(start.error.code);
      const errors: Record<string, string> = {};
      let refused = false;
      if ("refused" in start.data) {
        setProblem(refusalText(start.data));
        return setPhase("idle");
      }
      const { id, chains: found } = start.data;
      const sample = sampleWallets(rows, found, start.data.wallets);
      const total = found.reduce((sum, c) => sum + (sample[c]?.length ?? 0), 0);
      let done = 0;
      setProgress({ done, total });
      setPhase("running");
      for (const chain of found) {
        const list = sample[chain] ?? [];
        for (let i = 0; i < list.length && !stop.current; i += DISCOVER_CHUNK) {
          const part = list.slice(i, i + DISCOVER_CHUNK);
          let answer: Answer<DiscoverChunk | Refusal> = { ok: false, error: { code: "network" } };
          for (let attempt = 0; attempt < 3; attempt++) {
            answer = await post<DiscoverChunk | Refusal>(`/api/v1/batch-discover/${id}`, {
              action: "list",
              chain,
              addresses: part,
            });
            if (answer.ok || !retryable(answer.error.code)) break;
            await new Promise((r) => setTimeout(r, 3_000 * (attempt + 1)));
          }
          if (!answer.ok) {
            // This chain's wallets couldn't be looked through: say why and go on with the next chain.
            errors[chain] = answer.error.code;
            setChainErrors({ ...errors });
            done += list.length - i;
            setProgress({ done, total });
            break;
          }
          if ("refused" in answer.data) {
            setProblem(refusalText(answer.data));
            refused = true;
            stop.current = true;
            break;
          }
          current = addChunk(current, answer.data);
          done += part.length;
          setState(current);
          setProgress({ done, total });
        }
        // Prices for the most widely held tokens of the chain.
        const tokens = toPrice(current, chain);
        if (tokens.length) {
          const priced = await post<{ prices: Record<string, number> } | Refusal>(`/api/v1/batch-discover/${id}`, {
            action: "prices",
            chain,
            tokens,
          }).catch(() => null);
          if (priced?.ok && "prices" in priced.data) {
            current = withPrices(current, chain, priced.data.prices);
            setState(current);
          }
        }
        if (stop.current) break;
      }
      setStopped(stop.current && !refused);
      if (found.length > 0 && found.every((c) => errors[c]))
        setProblem({ text: `${d.refused.error} (${[...new Set(Object.values(errors))].join(", ")})` });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setProblem({ text: code === "RATE_LIMITED" ? d.refused.rateLimited : `${d.refused.error} (${code || "?"})` });
    }
    setPhase("done");
  };

  const button =
    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm hover:border-primary disabled:opacity-60";

  const row = (t: DiscoveredToken) => {
    const asset = assetFor(t);
    const present = inScan(t, nextTokens);
    return (
      <tr key={`${t.chain}-${t.address}`} className="border-b last:border-b-0">
        <td className="px-3 py-2">
          <a
            href={`/${locale}/token/${t.chain}/${t.address}`}
            className="font-semibold hover:underline"
            title={t.address}
          >
            <bdi>{t.symbol || `${t.address.slice(0, 8)}…`}</bdi>
          </a>
          <span className="block max-w-56 truncate text-xs text-muted-foreground">
            <bdi>{t.name ?? ""}</bdi>
            {t.spam && <span className="ms-1 rounded bg-high/14 px-1 text-high">{d.spam}</span>}
          </span>
        </td>
        <td className="px-3 py-2 text-end tabular-nums">
          {fill(d.holders, {
            count: number.format(t.holders),
            total: number.format(state.wallets[t.chain] ?? 0),
          })}
        </td>
        <td className="px-3 py-2 text-end tabular-nums" dir="ltr">
          {t.decimals === null ? "—" : formatAmount(t.total, t.decimals, locale, 4)}
        </td>
        <td className="px-3 py-2 text-end tabular-nums">
          {t.usd === null ? (
            <span className="text-xs text-muted-foreground">{d.noPrice}</span>
          ) : (
            formatUsd(t.usd, locale)
          )}
        </td>
        <td className="px-3 py-2 text-end">
          {present ? (
            <span className="text-xs text-low">{d.added}</span>
          ) : (
            <button
              type="button"
              className={cn(button, "h-8")}
              disabled={!asset || full}
              title={full ? d.full : undefined}
              onClick={() => {
                if (!asset) return;
                onAdd(asset);
                setAdded((n) => n + 1);
              }}
            >
              {d.add}
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <section className="rounded-2xl border bg-card p-4" aria-labelledby="discover-title" data-testid="discovery">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Sparkles className="hidden size-5 shrink-0 text-primary sm:block" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="discover-title" className="font-semibold">
            {d.title}
          </h2>
          {perRun === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="discovery-signin">
              {d.needSignIn}{" "}
              <a href={`/${locale}/account`} className="text-primary underline">
                {d.signIn}
              </a>
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              {fill(d.intro, {
                wallets: number.format(sampleSize),
                chains: scanChains.map(chainName).join(", "),
              })}{" "}
              {fill(d.perDay, { perDay: number.format(plan.limits.discoveriesPerDay) })}
            </p>
          )}
          {plan.tier !== "pro" && wallets > perRun && (
            <p className="mt-1 text-xs text-muted-foreground">
              {fill(d.sampleNote, {
                wallets: number.format(perRun),
                pro: number.format(LIMITS.pro.discoverWallets),
              })}{" "}
              <a href={`/${locale}/pro`} className="text-primary underline">
                {d.seePro}
              </a>
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{d.privacy}</p>
        </div>
        {phase === "running" ? (
          <button
            type="button"
            className={button}
            onClick={() => {
              stop.current = true;
            }}
          >
            {d.cancel}
          </button>
        ) : (
          <button
            type="button"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            disabled={phase === "starting" || sampleSize === 0}
            onClick={() => void run()}
          >
            {phase === "starting" ? d.starting : d.start}
          </button>
        )}
      </div>

      {phase === "running" && (
        <div className="mt-3" role="status">
          <p className="text-sm">
            {fill(d.progress, { done: number.format(progress.done), total: number.format(progress.total) })}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-3 rounded-xl border border-high/40 bg-high/8 px-3 py-2 text-sm">
          {problem.text}{" "}
          {problem.pro && plan.tier !== "pro" && (
            <a href={`/${locale}/pro`} className="font-semibold text-primary underline">
              {d.seePro}
            </a>
          )}
        </p>
      )}
      {stopped && <p className="mt-3 text-sm text-muted-foreground">{d.stopped}</p>}
      {added > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-primary/40 bg-primary/8 px-3 py-2 text-sm sm:flex-row sm:items-center">
          <p className="flex-1">{fill(d.addedNote, { count: number.format(added) })}</p>
          <button
            type="button"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90"
            onClick={onScanAgain}
          >
            {d.scanAgain}
          </button>
        </div>
      )}

      {phase !== "idle" &&
        phase !== "starting" &&
        scanChains
          .filter((c) => state.wallets[c] !== undefined || chainErrors[c])
          .map((chain) => {
            const all = ranked(state, chain, true);
            const spamCount = all.filter((t) => t.spam).length;
            const list = ranked(state, chain, spam).slice(0, DISCOVER_SHOWN);
            return (
              <div key={chain} className="mt-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <ChainIcon chain={chain} size={18} />
                  {fill(d.chainTitle, { chain: chainName(chain) })}
                </h3>
                {chainErrors[chain] && (
                  <p className="mt-2 text-sm text-high">{fill(d.chainFailed, { reason: chainErrors[chain]! })}</p>
                )}
                {list.length === 0 ? (
                  !chainErrors[chain] && <p className="mt-2 text-sm text-muted-foreground">{d.none}</p>
                ) : (
                  <div className="mt-2 overflow-x-auto" tabIndex={0} role="group" aria-label={chainName(chain)}>
                    <table className="w-full min-w-[560px] text-sm">
                      <thead>
                        <tr className="border-b text-xs text-muted-foreground">
                          <th scope="col" className="px-3 py-2 text-start font-medium">
                            {d.head.token}
                          </th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">
                            {d.head.holders}
                          </th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">
                            {d.head.total}
                          </th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">
                            {d.head.value}
                          </th>
                          <th scope="col" className="px-3 py-2">
                            <span className="sr-only">{d.add}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>{list.map(row)}</tbody>
                    </table>
                  </div>
                )}
                <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                  {spamCount > 0 && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={spam}
                        onChange={(e) => setSpam(e.target.checked)}
                        className="size-3.5 accent-[var(--primary)]"
                      />
                      {fill(d.showSpam, { count: number.format(spamCount) })}
                    </label>
                  )}
                  {(state.failed[chain] ?? 0) > 0 && (
                    <span>{fill(d.failed, { count: number.format(state.failed[chain]!) })}</span>
                  )}
                  {(state.truncated[chain] ?? 0) > 0 && (
                    <span>{fill(d.truncated, { count: number.format(state.truncated[chain]!) })}</span>
                  )}
                </div>
              </div>
            );
          })}
    </section>
  );
}
