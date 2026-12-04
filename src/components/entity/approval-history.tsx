"use client";

import { ChevronDown, History, Search, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type enMessages from "@/../messages/en.json";
import { ChainIcon } from "@/components/chain-icon";
import { isUnlimited } from "@/lib/approvals/evaluate";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { usePlan } from "@/lib/plans/use-plan";
import { cn } from "@/lib/utils";
import type { ChainHistory, HistoryRow } from "@/lib/approvals/history";
import { nothingRead } from "@/lib/approvals/history-state";

export type ApprovalHistoryStrings = (typeof enMessages)["entity"]["approvalHistory"];

type View =
  | { kind: "idle"; error?: string }
  | { kind: "starting" }
  | { kind: "running"; id: string; chains: ChainHistory[] }
  | { kind: "done"; id: string; chains: ChainHistory[] };

const POLL_MS = 2_000;
const STATUS_ORDER = { active: 0, expired: 1, unknown: 2, "used-up": 3, revoked: 4 } as const;

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

const keyOf = (r: { chain: string; kind: string; token: string; spender: string }) =>
  `${r.chain}:${r.kind}:${r.token.toLowerCase()}:${r.spender.toLowerCase()}`;

/**
 * Approval history on the Approvals tab: started on request (a background job on the server), then every permission
 * the wallet gave with its timeline and today's status. `listed` holds the approvals the list above shows, so active
 * permissions it misses can be pointed out. `chains` are the networks the page scanned: only those are read.
 */
export function ApprovalHistory({
  s,
  address,
  chains,
  locale,
  chainNames,
  listed,
  tokenPath,
  addressPath,
  txPath,
}: {
  s: ApprovalHistoryStrings;
  address: string;
  chains: string[];
  locale: string;
  chainNames: Record<string, string>;
  listed: string[];
  tokenPath: string;
  addressPath: string;
  txPath: string;
}) {
  const plan = usePlan();
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "idle" });
  /** The job id whose permissions were sent to the list above (the page was refreshed once for it). */
  const [refreshedFor, setRefreshedFor] = useState<string | null>(null);
  const [status, setStatus] = useState<"all" | keyof typeof STATUS_ORDER>("all");
  const [chain, setChain] = useState("all");
  const [query, setQuery] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const store = `crypy:approval-history:${address.toLowerCase()}`;

  const follow = useCallback(
    (id: string) => {
      const tick = async () => {
        try {
          const response = await fetch(`/api/v1/approval-history/${id}`, { cache: "no-store" });
          if (response.status === 404) {
            sessionStorage.removeItem(store);
            return setView({ kind: "idle", error: s.errors.lost });
          }
          const json = (await response.json()) as { ok: boolean; data?: { status: string; chains: ChainHistory[] } };
          if (!json.ok || !json.data) throw new Error("bad answer");
          if (json.data.status === "done") return setView({ kind: "done", id, chains: json.data.chains });
          setView({ kind: "running", id, chains: json.data.chains });
        } catch {
          // Keep following: a missed poll is retried.
        }
        timer.current = setTimeout(() => void tick(), POLL_MS);
      };
      void tick();
    },
    [s, store],
  );

  useEffect(() => {
    const saved = sessionStorage.getItem(store);
    if (saved && /^[0-9a-f]{32}$/.test(saved)) follow(saved);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [follow, store]);

  const start = async () => {
    if (timer.current) clearTimeout(timer.current);
    setView({ kind: "starting" });
    try {
      const response = await fetch("/api/v1/approval-history", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, chains }),
      });
      const json = (await response.json()) as {
        ok: boolean;
        data?: { id?: string; refused?: string; perDay?: number; resetsAt?: string };
      };
      const data = json.data;
      if (!json.ok || !data) return setView({ kind: "idle", error: s.errors.network });
      if (data.id && (!data.refused || data.refused === "active")) {
        sessionStorage.setItem(store, data.id);
        return follow(data.id);
      }
      const key = (data.refused ?? "network") as keyof typeof s.errors;
      const time = data.resetsAt ? new Date(data.resetsAt).toISOString().slice(11, 16) : "00:00";
      setView({ kind: "idle", error: fill(s.errors[key] ?? s.errors.network, { perDay: data.perDay ?? 0, time }) });
    } catch {
      setView({ kind: "idle", error: s.errors.network });
    }
  };

  const listedSet = useMemo(() => new Set(listed), [listed]);
  const rows = useMemo(
    () =>
      view.kind === "done"
        ? view.chains
            .flatMap((c) => c.rows)
            .sort(
              (a, b) =>
                STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
                (b.steps.at(-1)?.block ?? 0) - (a.steps.at(-1)?.block ?? 0),
            )
        : [],
    [view],
  );
  // Single-NFT approvals aren't in the list above by design; Permit2 ones are listed under kind "permit2".
  const missed = rows.filter((r) => r.status === "active" && r.kind !== "nft-one" && !listedSet.has(keyOf(r)));
  // The finished history saved what it found for the list above: refresh the page once so the list reads them too.
  const doneId = view.kind === "done" ? view.id : null;
  const needsRefresh = doneId !== null && missed.length > 0 && refreshedFor !== doneId;
  useEffect(() => {
    if (!needsRefresh || !doneId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRefreshedFor(doneId);
    router.refresh();
  }, [needsRefresh, doneId, router]);
  const adding = doneId !== null && refreshedFor === doneId;
  const unread = view.kind === "done" && nothingRead(view.chains);

  const shown = rows.filter((r) => {
    if (status !== "all" && r.status !== status) return false;
    if (chain !== "all" && r.chain !== chain) return false;
    const q = query.trim().toLowerCase();
    if (q && ![r.token, r.spender, r.tokenSymbol ?? "", r.spenderName ?? ""].some((v) => v.toLowerCase().includes(q)))
      return false;
    return true;
  });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const number = new Intl.NumberFormat(locale);

  const amountText = (row: HistoryRow, raw: string | null) => {
    if (raw === null) return "—";
    if (row.kind === "nft-all") return raw === "0" ? s.notNow : s.approvedAll;
    if (row.kind === "nft-one") return raw === "0" ? s.notNow : fill(s.itemId, { id: row.steps.at(-1)?.amount ?? "" });
    if (raw === "0") return s.notNow;
    if (isUnlimited(BigInt(raw), row.kind)) return s.unlimited;
    const symbol = row.tokenSymbol ?? "";
    return row.tokenDecimals === null ? raw : `${formatAmount(raw, row.tokenDecimals, locale, 4)} ${symbol}`.trim();
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:p-5" data-testid="approval-history">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
            <History className="size-5 text-primary" aria-hidden="true" />
            {s.title}
          </h2>
          <p className="text-sm text-muted-foreground">{s.intro}</p>
        </div>
        {(view.kind === "idle" || view.kind === "done") && (
          <button
            type="button"
            onClick={() => void start()}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium",
              view.kind === "idle"
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "border border-border hover:bg-muted",
            )}
            data-testid="history-start"
          >
            {view.kind === "idle" ? s.start : s.again}
          </button>
        )}
      </div>
      {view.kind === "idle" && (
        <p className="text-xs text-muted-foreground">
          {fill(s.perDay, { count: plan.limits.approvalHistoriesPerDay })}
        </p>
      )}
      {view.kind === "idle" && view.error && (
        <p role="alert" className="text-sm text-critical">
          {view.error}
        </p>
      )}
      {(view.kind === "starting" || view.kind === "running") && (
        <ul role="status" className="flex flex-col gap-1 text-sm text-muted-foreground" data-testid="history-progress">
          {view.kind === "running" &&
            view.chains.map((c) => (
              <li key={c.chain} className="flex items-center gap-2">
                <ChainIcon chain={c.chain} size={16} />
                {fill(s.progress, { chain: chainNames[c.chain] ?? c.chain, state: s.states[c.state] })}
              </li>
            ))}
        </ul>
      )}

      {view.kind === "done" && unread && (
        <div className="flex flex-col gap-2 rounded-xl border border-high/40 bg-high/10 p-3 text-sm" role="alert">
          <ul className="flex flex-col gap-1" data-testid="history-unread">
            {view.chains.map((c) => (
              <li key={c.chain} className="flex items-center gap-2">
                <ChainIcon chain={c.chain} size={16} />
                {fill(s.progress, { chain: chainNames[c.chain] ?? c.chain, state: s.states[c.state] })}
              </li>
            ))}
          </ul>
          <p className="font-medium" data-testid="history-nothing-read">
            {s.nothingRead}
          </p>
        </div>
      )}

      {view.kind === "done" && !unread && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                [s.summary.grants, rows.length],
                [s.summary.active, rows.filter((r) => r.status === "active").length],
                [s.summary.revoked, rows.filter((r) => r.status === "revoked").length],
                [s.summary.usedUp, rows.filter((r) => r.status === "used-up" || r.status === "expired").length],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-xl border px-3 py-2.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">{number.format(value)}</dd>
              </div>
            ))}
          </dl>

          {missed.length > 0 && (
            <div className="rounded-xl border border-high/40 bg-high/10 p-3 text-sm" data-testid="history-missed">
              {adding && <p className="mb-1 text-xs text-muted-foreground">{s.adding}</p>}
              <p className="flex items-center gap-2 font-semibold">
                <TriangleAlert className="size-4 text-high" aria-hidden="true" />
                {fill(s.missedTitle, { count: missed.length })}
              </p>
              <p className="mt-1">{s.missedBody}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              aria-label={s.filterStatus}
              className="rounded-lg border border-input bg-card px-2.5 py-1.5 text-sm"
            >
              <option value="all">{s.all}</option>
              {(Object.keys(STATUS_ORDER) as (keyof typeof STATUS_ORDER)[]).map((k) => (
                <option key={k} value={k}>
                  {s.status[k]}
                </option>
              ))}
            </select>
            <select
              value={chain}
              onChange={(e) => setChain(e.target.value)}
              aria-label={s.allNetworks}
              className="rounded-lg border border-input bg-card px-2.5 py-1.5 text-sm"
            >
              <option value="all">{s.allNetworks}</option>
              {view.chains.map((c) => (
                <option key={c.chain} value={c.chain}>
                  {chainNames[c.chain] ?? c.chain}
                </option>
              ))}
            </select>
            <label className="relative min-w-0 flex-1 basis-56">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={s.search}
                aria-label={s.search}
                spellCheck={false}
                className="w-full rounded-lg border border-input bg-card py-1.5 ps-8 pe-2.5 text-sm"
              />
            </label>
          </div>

          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.empty}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">{s.noMatch}</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border">
              {shown.map((r) => {
                const missedHere = r.status === "active" && r.kind !== "nft-one" && !listedSet.has(keyOf(r));
                return (
                  <li key={keyOf(r)} className="flex flex-col gap-2 px-3 py-3" data-testid="history-row">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <ChainIcon chain={r.chain} size={16} />
                      <a href={`${tokenPath}/${r.chain}/${r.token}`} className="font-semibold hover:underline">
                        {r.tokenSymbol ?? s.unknownToken}
                      </a>
                      <span className="text-sm text-muted-foreground">→</span>
                      <a href={`${addressPath}/${r.spender}`} className="text-sm hover:underline">
                        {r.spenderName ?? <span className="technical">{shortenId(r.spender)}</span>}
                      </a>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          r.status === "active"
                            ? "bg-high/15 text-high"
                            : r.status === "revoked"
                              ? "bg-low/15 text-low"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {s.status[r.status]}
                      </span>
                      {r.spenderFlagged && (
                        <span className="rounded-full bg-critical/15 px-2 py-0.5 text-xs font-medium text-critical">
                          {s.flagged}
                        </span>
                      )}
                      {missedHere && (
                        <span className="rounded-full bg-high/15 px-2 py-0.5 text-xs font-medium text-high">
                          {s.notInList}
                        </span>
                      )}
                      <span className="ms-auto text-xs text-muted-foreground">{s.kinds[r.kind]}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {fill(s.now, { amount: amountText(r, r.allowanceNow) })}
                      {r.spends > 0 &&
                        ` · ${
                          r.lastUsed
                            ? fill(s.spends, { count: r.spends, date: date.format(new Date(r.lastUsed * 1000)) })
                            : fill(s.spendsNoDate, { count: r.spends })
                        }`}
                    </p>
                    <details className="group text-xs">
                      <summary className="flex cursor-pointer list-none items-center gap-1 text-muted-foreground">
                        <ChevronDown className="size-3.5 transition group-open:rotate-180" aria-hidden="true" />
                        {s.history} ({r.steps.length})
                      </summary>
                      <ol className="mt-2 flex flex-col gap-1 border-s ps-3">
                        {r.steps.map((step) => (
                          <li key={`${step.tx}:${step.block}`} className="flex flex-wrap items-center gap-x-2">
                            <span className="font-medium">{s.steps[step.step]}</span>
                            <span>
                              {r.kind === "nft-one" ? fill(s.itemId, { id: step.amount }) : amountText(r, step.amount)}
                            </span>
                            <span className="text-muted-foreground">
                              {step.time
                                ? dateTime.format(new Date(step.time * 1000))
                                : `#${number.format(step.block)}`}
                            </span>
                            <a href={`${txPath}/${step.tx}?chain=${r.chain}`} className="text-primary hover:underline">
                              {s.viewTx}
                            </a>
                          </li>
                        ))}
                      </ol>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}

          <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
            {view.chains.map((c) => {
              const name = chainNames[c.chain] ?? c.chain;
              if (c.state !== "ok" && c.state !== "partial") {
                return <li key={c.chain}>{fill(s.progress, { chain: name, state: s.states[c.state] })}</li>;
              }
              return (
                <li key={c.chain}>
                  {c.older && c.from
                    ? fill(s.older, { chain: name, date: date.format(new Date(c.from * 1000)) })
                    : c.from
                      ? fill(s.coverageAll, { chain: name, count: number.format(c.transactions) })
                      : fill(s.coverageAll, { chain: name, count: 0 })}
                </li>
              );
            })}
            <li>{s.notSeen}</li>
          </ul>
        </>
      )}
    </section>
  );
}
