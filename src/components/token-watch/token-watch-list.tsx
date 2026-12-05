"use client";

import { RefreshCw, Star, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { shortenId } from "@/lib/format/amount";
import { TOKEN_WATCH_KEY, type WatchedToken, parseWatched } from "@/lib/token-watch/list";
import { usePlan } from "@/lib/plans/use-plan";
import { cn } from "@/lib/utils";

export interface TokenWatchStrings {
  title: string;
  intro: string;
  empty: string;
  token: string;
  price: string;
  change: string;
  safety: string;
  noPrice: string;
  noChange: string;
  noCheck: string;
  checkedAt: string;
  remove: string;
  refresh: string;
  loading: string;
  failed: string;
  note: string;
  levels: Record<"serious" | "risks" | "warnings" | "none-found", string>;
}

interface Row {
  chain: string;
  address: string;
  symbol: string | null;
  name: string | null;
  priceUsd: number | null;
  change24h: number | null;
  level: "serious" | "risks" | "warnings" | "none-found" | null;
  levelAt: string | null;
}

const LEVEL_TONE = {
  serious: "border-critical/40 text-critical",
  risks: "border-critical/40 text-critical",
  warnings: "border-high/40 text-high",
  "none-found": "border-border text-muted-foreground",
} as const;

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));
}

/**
 * F-221: the tokens followed in this browser, with price, 24-hour change and the headline of CRYPY's last security
 * check. The list lives in localStorage; the server only answers for the tokens asked about and keeps nothing.
 */
export function TokenWatchList({
  s,
  locale,
  chainNames,
  tokenPrefix,
}: {
  s: TokenWatchStrings;
  locale: string;
  chainNames: Record<string, string>;
  tokenPrefix: string;
}) {
  const plan = usePlan();
  const [list, setList] = useState<WatchedToken[] | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  const load = useCallback(async (tokens: WatchedToken[]) => {
    if (tokens.length === 0) return;
    setState("loading");
    try {
      const response = await fetch("/api/v1/token-watch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tokens: tokens.map((t) => ({ chain: t.chain, address: t.address })) }),
        cache: "no-store",
      });
      const json = (await response.json()) as { ok: boolean; data?: { tokens: Row[] } };
      if (!json.ok || !json.data) throw new Error("failed");
      setRows(Object.fromEntries(json.data.tokens.map((r) => [`${r.chain}:${r.address}`, r])));
      setState("idle");
    } catch {
      setState("failed");
    }
  }, []);

  useEffect(() => {
    const read = () => parseWatched(localStorage.getItem(TOKEN_WATCH_KEY));
    const tokens = read();
    // Reading the browser's saved list once on arrival (it can't be known on the server).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setList(tokens);
    void load(tokens);
    const sync = () => setList(read());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [load]);

  const remove = (t: WatchedToken) => {
    const next = (list ?? []).filter((x) => !(x.chain === t.chain && x.address === t.address));
    localStorage.setItem(TOKEN_WATCH_KEY, JSON.stringify(next));
    setList(next);
  };

  const usd = (v: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      maximumSignificantDigits: v < 1 ? 4 : 6,
    }).format(v);
  const pct = (v: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" }).format(v);

  return (
    <section aria-labelledby="token-watch" className="rounded-xl border bg-card p-5" data-testid="token-watch">
      <div className="mb-1 flex items-center gap-2">
        <Star className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="token-watch" className="text-base font-semibold">
          {s.title}
        </h2>
        {list && list.length > 0 && (
          <button
            type="button"
            onClick={() => void load(list)}
            disabled={state === "loading"}
            className="ms-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-primary hover:bg-muted"
          >
            <RefreshCw className={cn("size-3.5", state === "loading" && "animate-spin")} aria-hidden="true" />
            {state === "loading" ? s.loading : s.refresh}
          </button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{fill(s.intro, { max: plan.limits.tokenWatchItems })}</p>
      {list === null ? null : list.length === 0 ? (
        <p className="mt-3 text-sm" data-testid="token-watch-empty">
          {s.empty}
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto" role="group" tabIndex={0} aria-labelledby="token-watch">
          <table className="w-full min-w-[34rem] text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 text-start font-medium">{s.token}</th>
                <th className="py-1.5 text-end font-medium">{s.price}</th>
                <th className="py-1.5 text-end font-medium">{s.change}</th>
                <th className="py-1.5 ps-3 text-start font-medium">{s.safety}</th>
                <th className="py-1.5" />
              </tr>
            </thead>
            <tbody>
              {list.map((t) => {
                const r = rows[`${t.chain}:${t.address}`];
                return (
                  <tr key={`${t.chain}:${t.address}`} className="border-t" data-testid="token-watch-row">
                    <td className="py-2">
                      <a
                        href={`${tokenPrefix}${t.chain}/${t.address}`}
                        className="font-medium text-primary hover:underline"
                      >
                        <bdi>{r?.symbol || t.symbol || shortenId(t.address)}</bdi>
                      </a>
                      <span className="block text-xs text-muted-foreground">{chainNames[t.chain] ?? t.chain}</span>
                    </td>
                    <td className="py-2 text-end tabular-nums">
                      {r?.priceUsd != null ? usd(r.priceUsd) : r ? s.noPrice : "…"}
                    </td>
                    <td
                      className={cn(
                        "py-2 text-end tabular-nums",
                        r?.change24h != null && (r.change24h < 0 ? "text-critical" : "text-low"),
                      )}
                      data-testid="token-watch-change"
                    >
                      {r?.change24h != null ? pct(r.change24h) : r ? s.noChange : "…"}
                    </td>
                    <td className="py-2 ps-3">
                      {r?.level ? (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-xs whitespace-nowrap",
                            LEVEL_TONE[r.level],
                          )}
                          title={
                            r.levelAt
                              ? fill(s.checkedAt, { time: new Date(r.levelAt).toLocaleString(locale) })
                              : undefined
                          }
                          data-testid="token-watch-level"
                        >
                          {s.levels[r.level]}
                        </span>
                      ) : r ? (
                        <span className="text-xs text-muted-foreground">{s.noCheck}</span>
                      ) : null}
                    </td>
                    <td className="py-2 text-end">
                      <button
                        type="button"
                        onClick={() => remove(t)}
                        aria-label={fill(s.remove, { token: r?.symbol || t.symbol || t.address })}
                        className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {state === "failed" && (
        <p role="alert" className="mt-2 text-sm text-high">
          {s.failed}
        </p>
      )}
      <p className="mt-3 text-xs text-muted-foreground">{s.note}</p>
    </section>
  );
}
