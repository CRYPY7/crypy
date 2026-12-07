"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { formatAmount } from "@/lib/format/amount";
import { toDisplay } from "@/lib/math/decimal";
import { type PairLookup, type PairLookupError, sortPools, spotPrice } from "@/lib/pools/pair-lookup";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { FieldError, Panel, fill, inputClass } from "../shared/ui";

export interface PoolLookupStrings {
  network: string;
  tokenA: string;
  tokenB: string;
  /** {symbol} */
  tokenBHint: string;
  placeholder: string;
  find: string;
  finding: string;
  example: string;
  /** {exchanges} */
  exchangesNote: string;
  /** {a}, {b} */
  pair: string;
  found: string;
  none: string;
  empty: string;
  poolAddress: string;
  /** {symbol} */
  inPool: string;
  priceLabel: string;
  /** {a}, {b}, {price} */
  price: string;
  lpSupply: string;
  noneNote: string;
  tokenLink: string;
  note: string;
  unnamed: string;
  errors: Record<"address" | "address-b" | PairLookupError | "unavailable" | "rate-limited", string>;
}

type ErrorKey = keyof PoolLookupStrings["errors"];
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Pool lookup (F-104): a token's v2 pools with another token (default: the network's wrapped coin) on the exchanges
 * CRYPY knows, read from the chain through CRYPY's server. Read-only: no wallet, nothing signed.
 */
export function PoolLookup({
  strings: s,
  chains,
  locale,
  example,
}: {
  strings: PoolLookupStrings;
  chains: { key: string; name: string; wrapped: string; exchanges: string[] }[];
  locale: string;
  example: { chain: string; a: string };
}) {
  const id = useId();
  const [chain, setChain] = useState(chains[0]?.key ?? "bsc");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PairLookup | null>(null);
  const current = chains.find((c) => c.key === chain) ?? chains[0];

  const find = useCallback(async (nextChain: string, nextA: string, nextB: string) => {
    const ta = nextA.trim();
    const tb = nextB.trim();
    setResult(null);
    if (!ADDRESS.test(ta)) return setError("address");
    if (tb && !ADDRESS.test(tb)) return setError("address-b");
    setError(null);
    setBusy(true);
    try {
      const query = new URLSearchParams({ chain: nextChain, a: ta, b: tb });
      const response = await fetch(`/api/v1/pool-lookup?${query}`);
      const body = (await response.json()) as {
        ok: boolean;
        data?: { lookup: PairLookup | null; error: PairLookupError | null };
        error?: { code?: string };
      };
      if (!body.ok || !body.data) return setError(body.error?.code === "RATE_LIMITED" ? "rate-limited" : "unavailable");
      if (body.data.error || !body.data.lookup) return setError(body.data.error ?? "unavailable");
      setResult(body.data.lookup);
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  }, []);

  // Opened from another page: /tools/pool-lookup?chain=bsc&a=0x…&b=0x…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qa = params.get("a");
    if (!qa || !ADDRESS.test(qa)) return;
    const qc = params.get("chain");
    const nextChain = qc && chains.some((c) => c.key === qc) ? qc : chain;
    const qb = params.get("b") ?? "";
    // Reading the URL once on arrival; the form then shows what was opened.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChain(nextChain);
    setA(qa);
    setB(qb);
    void find(nextChain, qa, qb);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const symbol = (t: PairLookup["a"]) => t.symbol || s.unnamed;

  return (
    <div className="flex flex-col gap-6">
      <Panel>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void find(chain, a, b);
          }}
        >
          <div>
            <label htmlFor={`${id}-chain`} className="mb-1.5 block text-sm font-medium">
              {s.network}
            </label>
            <select
              id={`${id}-chain`}
              value={chain}
              onChange={(e) => {
                setChain(e.target.value);
                setResult(null);
              }}
              className={cn(inputClass, "sm:w-60")}
            >
              {chains.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
            {current && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {fill(s.exchangesNote, { exchanges: current.exchanges.join(", ") })}
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-a`} className="mb-1.5 block text-sm font-medium">
                {s.tokenA}
              </label>
              <input
                id={`${id}-a`}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={a}
                placeholder={s.placeholder}
                aria-invalid={error === "address" || undefined}
                aria-describedby={`${id}-error`}
                onChange={(e) => setA(e.target.value)}
                className={cn(inputClass, "technical text-sm")}
              />
            </div>
            <div>
              <label htmlFor={`${id}-b`} className="mb-1.5 block text-sm font-medium">
                {s.tokenB}
              </label>
              <input
                id={`${id}-b`}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={b}
                placeholder={s.placeholder}
                aria-invalid={error === "address-b" || undefined}
                aria-describedby={`${id}-b-hint ${id}-error`}
                onChange={(e) => setB(e.target.value)}
                className={cn(inputClass, "technical text-sm")}
              />
              <p id={`${id}-b-hint`} className="mt-1.5 text-xs text-muted-foreground">
                {fill(s.tokenBHint, { symbol: current?.wrapped ?? "" })}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? s.finding : s.find}
            </button>
            <button
              type="button"
              onClick={() => {
                setChain(example.chain);
                setA(example.a);
                setB("");
                void find(example.chain, example.a, "");
              }}
              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {s.example}
            </button>
          </div>
          <FieldError id={`${id}-error`}>{error ? s.errors[error] : ""}</FieldError>
        </form>
      </Panel>

      {result && (
        <Panel aria-live="polite" data-testid="pool-results">
          <h2 className="font-heading text-lg font-semibold">
            {fill(s.pair, { a: symbol(result.a), b: symbol(result.b) })}
          </h2>
          <p className="mt-1 text-sm">
            <Link
              href={localePath(locale as never, `/token/${result.chain}/${result.a.address}`)}
              className="text-primary underline-offset-4 hover:underline"
              prefetch={false}
            >
              {s.tokenLink}
            </Link>
          </p>
          <ul className="mt-4 flex flex-col gap-3">
            {sortPools(result.pools).map((pool) => {
              const price = spotPrice(pool, result.a, result.b);
              const empty = pool.exists && price === null;
              return (
                <li key={pool.dexId} className="rounded-xl border border-border p-4" data-testid={`pool-${pool.dexId}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{pool.exchange}</h3>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        pool.exists && !empty ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {!pool.exists ? s.none : empty ? s.empty : s.found}
                    </span>
                  </div>
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <dt className="text-muted-foreground">{s.poolAddress}</dt>
                      <dd dir="ltr" className="technical break-all">
                        {pool.exists ? (
                          <Link
                            href={localePath(locale as never, `/address/${pool.address}`)}
                            className="text-primary underline-offset-4 hover:underline"
                            prefetch={false}
                          >
                            {pool.address}
                          </Link>
                        ) : (
                          pool.address
                        )}
                      </dd>
                    </div>
                    {pool.exists && pool.reserveA !== null && pool.reserveB !== null && (
                      <>
                        <div>
                          <dt className="text-muted-foreground">{fill(s.inPool, { symbol: symbol(result.a) })}</dt>
                          <dd>{formatAmount(pool.reserveA, result.a.decimals, locale)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">{fill(s.inPool, { symbol: symbol(result.b) })}</dt>
                          <dd>{formatAmount(pool.reserveB, result.b.decimals, locale)}</dd>
                        </div>
                        {price && (
                          <div className="sm:col-span-2">
                            <dt className="text-muted-foreground">{s.priceLabel}</dt>
                            <dd>
                              {fill(s.price, {
                                a: symbol(result.a),
                                b: symbol(result.b),
                                price: toDisplay(price, { places: 6, significant: 4, locale }),
                              })}
                            </dd>
                          </div>
                        )}
                        {pool.lpSupply !== null && (
                          <div>
                            <dt className="text-muted-foreground">{s.lpSupply}</dt>
                            <dd>{formatAmount(pool.lpSupply, 18, locale)}</dd>
                          </div>
                        )}
                      </>
                    )}
                  </dl>
                  {!pool.exists && <p className="mt-2 text-sm text-muted-foreground">{s.noneNote}</p>}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-sm text-muted-foreground">{s.note}</p>
        </Panel>
      )}
    </div>
  );
}
