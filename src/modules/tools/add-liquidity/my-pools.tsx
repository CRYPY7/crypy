"use client";

import { Loader2, Lock, Minus, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import type { TcChainKey } from "@/config/token-creator";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { withdrawal } from "@/lib/liquidity/v2";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { inputClass } from "../shared/ui";
import { InfoTip } from "../token-creator/info-tip";
import type { LiquidityChain } from "./panel";
import type { AddLiquidityStrings, PoolsStrings } from "./strings";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** One position from /api/v1/liquidity/positions (server/liquidity/positions.ts). */
interface Position {
  pool: string;
  dexId: string;
  exchange: string;
  token: string;
  tokenSymbol: string;
  tokenDecimals: number;
  pair: string;
  pairSymbol: string;
  pairDecimals: number;
  tokenReserve: string;
  pairReserve: string;
  totalSupply: string;
  balance: string;
  locked: string;
  crypy: boolean;
}

type Load =
  | { status: "idle" | "loading" | "error" }
  | { status: "done"; items: Position[]; lookup: "none" | "found" | "unknown" };

export interface PoolTarget {
  chain: TcChainKey;
  token: string;
  dexId: string;
  pair: string;
}

/**
 * "My pools" (TC-3 part 2): the v2 positions of the connected wallet (or any pasted address, read-only) for the tokens
 * it created with CRYPY, plus a looked-up token or pool. Each row offers Add more, Remove and Lock.
 */
export function MyPools({
  chains,
  strings: s,
  add: a,
  locale,
  lockBase,
  onOpen,
  onChainChange,
}: {
  chains: readonly LiquidityChain[];
  strings: PoolsStrings;
  add: AddLiquidityStrings;
  locale: string;
  /** The lock form; null where the lock isn't offered. */
  lockBase: string | null;
  onOpen: (tab: "add" | "remove", target: PoolTarget) => void;
  /** Told when the person picks another network (the standalone page shows the test-network note from it). */
  onChainChange?: (key: TcChainKey) => void;
}) {
  const { state: wallet, openWallet } = useWallet();
  const connected = wallet.status === "connected" ? (wallet.address ?? null) : null;
  const [chainKey, setChainKey] = useState<TcChainKey>(chains[0]?.key ?? "bsc");
  const chain = chains.find((c) => c.key === chainKey) ?? chains[0];
  const [ownerText, setOwnerText] = useState<string | null>(null);
  const owner = (ownerText ?? connected ?? "").trim();
  const [lookupText, setLookupText] = useState("");
  const lookup = lookupText.trim();
  const [asked, setAsked] = useState<{ owner: string; lookup: string; chain: string; n: number } | null>(null);

  // The connected wallet's list loads by itself; a pasted address or a lookup waits for "Show pools".
  const auto =
    ownerText === null && connected && chain ? { owner: connected, lookup: "", chain: chain.key, n: 0 } : null;
  const query = asked ?? auto;
  const key = query && ADDRESS.test(query.owner) ? JSON.stringify(query) : "";
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [loadFor, setLoadFor] = useState("");
  if (key !== loadFor) {
    setLoadFor(key);
    setLoad(key ? { status: "loading" } : { status: "idle" });
  }
  useEffect(() => {
    if (!key) return;
    let active = true;
    const q = JSON.parse(key) as { owner: string; lookup: string; chain: string };
    const params = new URLSearchParams({ chain: q.chain, owner: q.owner });
    if (q.lookup) params.set("q", q.lookup);
    void fetch(`/api/v1/liquidity/positions?${params}`)
      .then(
        (r) => r.json() as Promise<{ ok: boolean; data?: { items: Position[]; lookup: "none" | "found" | "unknown" } }>,
      )
      .then(
        (body) =>
          active &&
          setLoad(
            body.ok && body.data
              ? { status: "done", items: body.data.items, lookup: body.data.lookup }
              : { status: "error" },
          ),
        () => active && setLoad({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [key]);

  if (!chain) return null;
  const ownerValid = ADDRESS.test(owner);
  const lookupValid = lookup === "" || ADDRESS.test(lookup);
  const percent = (ppm: number) =>
    new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 4 }).format(ppm / 1_000_000);
  const viewingOwn = connected !== null && query !== null && query.owner.toLowerCase() === connected.toLowerCase();

  return (
    <div data-testid="my-pools" className="flex flex-col gap-4 text-sm">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ownerValid && lookupValid) setAsked({ owner, lookup, chain: chain.key, n: (asked?.n ?? 0) + 1 });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{a.network}</span>
            <select
              value={chain.key}
              onChange={(e) => {
                setChainKey(e.target.value as TcChainKey);
                onChainChange?.(e.target.value as TcChainKey);
                setAsked(null);
              }}
              className={inputClass}
            >
              {chains.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">{s.owner}</span>
            <input
              value={owner}
              onChange={(e) => setOwnerText(e.target.value)}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              aria-invalid={owner !== "" && !ownerValid}
              data-testid="pools-owner"
              className={cn(inputClass, "technical")}
            />
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {owner !== "" && !ownerValid ? a.tokenInvalid : s.ownerHint}
              {connected && ownerText !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setOwnerText(null);
                    setAsked(null);
                  }}
                  className="text-primary hover:underline"
                >
                  {s.useMine}
                </button>
              )}
              {!connected && (
                <button type="button" onClick={openWallet} className="text-primary hover:underline">
                  {a.connect}
                </button>
              )}
            </span>
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-foreground">
            {s.lookup}
            <InfoTip id="pools-help-lookup" label={s.lookup} text={s.lookupInfo} moreInfo={a.moreInfo} />
          </span>
          <input
            value={lookupText}
            onChange={(e) => setLookupText(e.target.value)}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
            aria-invalid={!lookupValid}
            data-testid="pools-lookup"
            className={cn(inputClass, "technical")}
          />
          <span className="text-xs text-muted-foreground">{lookupValid ? s.lookupHint : a.tokenInvalid}</span>
        </label>
        <button
          type="submit"
          disabled={!ownerValid || !lookupValid}
          className={cn(buttonVariants({ variant: "outline", size: "md" }), "self-start")}
        >
          <Search aria-hidden="true" />
          {s.show}
        </button>
      </form>

      {load.status === "loading" && (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {s.loading}
        </p>
      )}
      {load.status === "error" && (
        <p role="alert" className="rounded-lg bg-critical/8 p-3">
          {s.error}
        </p>
      )}
      {load.status === "done" && (
        <>
          {load.lookup === "unknown" && <p className="rounded-lg bg-high/10 p-3 text-high">{s.unknown}</p>}
          {load.items.length === 0 && load.lookup !== "unknown" && (
            <p className="rounded-lg bg-muted p-3 text-muted-foreground">{s.empty}</p>
          )}
          {load.items.length > 0 && (
            <ul data-testid="pools-list" className="flex flex-col gap-3">
              {load.items.map((p) => {
                const pool = {
                  tokenReserve: BigInt(p.tokenReserve),
                  pairReserve: BigInt(p.pairReserve),
                  totalSupply: BigInt(p.totalSupply),
                };
                const own = BigInt(p.balance) + BigInt(p.locked);
                const worth = own > 0n ? withdrawal(pool, own, 0) : null;
                const target: PoolTarget = { chain: chain.key, token: p.token, dexId: p.dexId, pair: p.pair };
                const symbol = p.tokenSymbol || shortenId(p.token, 6, 4);
                return (
                  <li key={p.pool} className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-semibold text-foreground">
                        {symbol}/{p.pairSymbol}{" "}
                        <span className="font-normal text-muted-foreground">· {p.exchange}</span>
                      </p>
                      {p.crypy && (
                        <span className="rounded-full bg-primary/8 px-2 py-0.5 text-xs text-primary">{s.crypy}</span>
                      )}
                    </div>
                    <p className="technical text-xs break-all text-muted-foreground" dir="ltr">
                      {p.pool}
                    </p>
                    {own > 0n ? (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                        <dt className="text-muted-foreground">{s.inWallet}</dt>
                        <dd className="technical text-end">{formatAmount(p.balance, 18, locale, 6)} LP</dd>
                        {BigInt(p.locked) > 0n && (
                          <>
                            <dt className="text-muted-foreground">{s.inLock}</dt>
                            <dd className="technical text-end">{formatAmount(p.locked, 18, locale, 6)} LP</dd>
                          </>
                        )}
                        {worth && (
                          <>
                            <dt className="text-muted-foreground">{s.share}</dt>
                            <dd className="text-end tabular-nums">{percent(worth.sharePpm)}</dd>
                            <dt className="text-muted-foreground">{s.worth}</dt>
                            <dd className="technical text-end">
                              {formatAmount(String(worth.token), p.tokenDecimals, locale, 4)} {symbol} ·{" "}
                              {formatAmount(String(worth.pair), p.pairDecimals, locale, 6)} {p.pairSymbol}
                            </dd>
                          </>
                        )}
                      </dl>
                    ) : (
                      <p className="text-muted-foreground">{s.noShare}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onOpen("add", target)}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        <Plus aria-hidden="true" />
                        {s.add}
                      </button>
                      {viewingOwn && BigInt(p.balance) > 0n && (
                        <button
                          type="button"
                          onClick={() => onOpen("remove", target)}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          <Minus aria-hidden="true" />
                          {s.remove}
                        </button>
                      )}
                      {lockBase && viewingOwn && BigInt(p.balance) > 0n && (
                        <Link
                          href={`${lockBase}?chain=${chain.key}&token=${p.pool}`}
                          prefetch={false}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          <Lock aria-hidden="true" />
                          {s.lock}
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{s.limit}</p>
        </>
      )}
    </div>
  );
}
