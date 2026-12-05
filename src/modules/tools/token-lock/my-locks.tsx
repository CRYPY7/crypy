"use client";

import { Loader2, Lock, LockOpen } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import { lockDate, tokenAmount } from "./format";
import type { LockMineStrings, LockViewStrings } from "./strings";

export interface ListedLock {
  chain: string;
  id: string;
  token: string;
  amount: string;
  withdrawn: string;
  unlocked: string;
  startTime: number;
  endTime: number;
  status: "locked" | "unlocking" | "unlocked" | "closed";
  meta: { name: string; symbol: string; decimals: number; lp: { symbol0: string; symbol1: string } | null };
}

type Load =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; locks: ListedLock[]; more: boolean; unavailable: string[] };

/** "My locks": locks the connected wallet can withdraw from, read from CRYPY's lock contract on each network. */
export function MyLocks({
  strings: s,
  statusNames,
  chainNames,
  locale,
  links,
  view,
}: {
  strings: LockMineStrings;
  /** The lock page's words for the countdown, progress and LP names. */
  view: Pick<LockViewStrings, "countdown" | "progress" | "lpTitle" | "openLock">;
  statusNames: Record<ListedLock["status"], string>;
  chainNames: Record<string, string>;
  locale: string;
  links: { create: string | null; lockBase: string };
}) {
  const { state, openWallet } = useWallet();
  const address = state.status === "connected" ? state.address : undefined;
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [version, setVersion] = useState(0);
  // Each wallet (and each retry) starts from "loading"; the answer is kept only if it is still for that wallet.
  const key = `${address ?? ""}|${version}`;
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (key !== loadedFor) {
    setLoadedFor(key);
    setLoad({ status: address ? "loading" : "idle" });
  }
  useEffect(() => {
    if (!address) return;
    let active = true;
    void fetch(`/api/v1/token-lock/mine?owner=${address}`)
      .then(
        (response) =>
          response.json() as Promise<{
            ok: boolean;
            data?: { locks: ListedLock[]; more: boolean; unavailable: string[] };
          }>,
      )
      .then(
        (body) => active && setLoad(body.ok && body.data ? { status: "done", ...body.data } : { status: "error" }),
        () => active && setLoad({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [address, version]);

  if (!address)
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6">
        <p>{s.connect}</p>
        <button type="button" onClick={openWallet} className={cn(buttonVariants({ size: "md" }), "font-semibold")}>
          {s.connectButton}
        </button>
      </div>
    );
  if (load.status === "loading" || load.status === "idle")
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        {s.loading}
      </p>
    );
  if (load.status === "error")
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>{s.error}</p>
        <button
          type="button"
          onClick={() => setVersion((v) => v + 1)}
          className={buttonVariants({ variant: "outline", size: "md" })}
        >
          {s.retry}
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      {load.unavailable.length > 0 && (
        <p className="text-sm text-high">
          {fill(s.unavailable, { networks: load.unavailable.map((c) => chainNames[c] ?? c).join(", ") })}
        </p>
      )}
      {load.locks.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6">
          <p>{s.empty}</p>
          {links.create && (
            <Link href={links.create} prefetch={false} className={cn(buttonVariants({ size: "md" }), "font-semibold")}>
              {s.create}
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {load.locks.map((lock) => (
            <li key={`${lock.chain}-${lock.id}`}>
              <LockCard
                lock={lock}
                href={`${links.lockBase}/${lock.chain}/${lock.id}`}
                status={statusNames[lock.status]}
                chainName={chainNames[lock.chain] ?? lock.chain}
                view={view}
                locale={locale}
              />
            </li>
          ))}
        </ul>
      )}
      {load.more && <p className="text-sm text-muted-foreground">{s.more}</p>}
    </div>
  );
}

function LockCard({
  lock,
  href,
  status,
  chainName,
  view: v,
  locale,
}: {
  lock: ListedLock;
  href: string;
  status: string;
  chainName: string;
  view: Pick<LockViewStrings, "countdown" | "progress" | "lpTitle" | "openLock">;
  locale: string;
}) {
  const amount = BigInt(lock.amount);
  const withdrawn = BigInt(lock.withdrawn);
  const unlocked = BigInt(lock.unlocked);
  const part = (raw: bigint) => (amount > 0n ? Number((raw * 10_000n) / amount) / 100 : 0);
  const bars = [
    { key: "withdrawn", width: part(withdrawn), className: "bg-muted-foreground/40" },
    { key: "available", width: part(unlocked - withdrawn), className: "bg-primary" },
    { key: "locked", width: part(amount - unlocked), className: "bg-low" },
  ];
  // The list is read once; the countdown is worked out when it renders.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const left = (until: number) => {
    const seconds = until - now;
    if (seconds >= 2 * 86_400) return fill(v.countdown.days, { n: Math.floor(seconds / 86_400) });
    if (seconds >= 3_600) return fill(v.countdown.hours, { n: Math.floor(seconds / 3_600) });
    return v.countdown.lessThanHour;
  };
  const gradual = lock.startTime !== lock.endTime;
  const when =
    now < lock.startTime
      ? `${gradual ? v.countdown.startsIn : v.countdown.unlocksIn} ${left(lock.startTime)}`
      : now < lock.endTime
        ? `${v.countdown.fullyIn} ${left(lock.endTime)}`
        : `${v.countdown.done} ${lockDate(lock.endTime, locale)}`;
  const title = lock.meta.lp
    ? fill(v.lpTitle, { pair: `${lock.meta.lp.symbol0}/${lock.meta.lp.symbol1}` })
    : lock.meta.name || lock.meta.symbol;
  const locked = lock.status === "locked";
  return (
    <article className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            locked ? "bg-low/10 text-low" : "bg-primary/12 text-primary",
          )}
        >
          {locked ? <Lock className="size-5" /> : <LockOpen className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            <bdi>{title}</bdi>
          </h2>
          <p className="text-xs text-muted-foreground">
            #{lock.id} · {chainName}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            locked ? "bg-low/10 text-low" : lock.status === "closed" ? "bg-muted" : "bg-primary/12 text-primary",
          )}
        >
          {status}
        </span>
      </div>
      <p className="text-2xl font-bold">
        <span className="technical">{tokenAmount(lock.amount, lock.meta.decimals, locale)}</span>{" "}
        <bdi className="text-base text-muted-foreground">{lock.meta.symbol}</bdi>
      </p>
      <div className="flex flex-col gap-1.5">
        <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          {bars.map((b) => (
            <span key={b.key} className={b.className} style={{ width: `${b.width}%` }} />
          ))}
        </div>
        <p className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
          <span>{when}</span>
          <span>{fill(v.progress.unlocked, { percent: `${Math.round(part(unlocked))}%` })}</span>
        </p>
      </div>
      <Link href={href} prefetch={false} className={cn(buttonVariants({ variant: "outline", size: "md" }), "mt-auto")}>
        {v.openLock}
      </Link>
    </article>
  );
}
