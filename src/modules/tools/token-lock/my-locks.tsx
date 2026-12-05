"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import { useWallet } from "@/wallets/wallet-root";
import { fill } from "../shared/ui";
import { lockDate, tokenAmount } from "./format";
import type { LockMineStrings } from "./strings";

export interface ListedLock {
  chain: string;
  id: string;
  token: string;
  amount: string;
  withdrawn: string;
  startTime: number;
  endTime: number;
  status: "locked" | "unlocking" | "unlocked" | "closed";
  meta: { name: string; symbol: string; decimals: number };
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
}: {
  strings: LockMineStrings;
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
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {s.columns.lock}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {s.columns.token}
                </th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  {s.columns.amount}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {s.columns.unlocks}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {s.columns.status}
                </th>
              </tr>
            </thead>
            <tbody>
              {load.locks.map((lock) => (
                <tr key={`${lock.chain}-${lock.id}`} className="border-b last:border-b-0">
                  <th scope="row" className="px-4 py-3 text-start font-medium">
                    <Link
                      href={`${links.lockBase}/${lock.chain}/${lock.id}`}
                      prefetch={false}
                      className="text-primary hover:underline"
                    >
                      #{lock.id}
                    </Link>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {chainNames[lock.chain] ?? lock.chain}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <bdi>{lock.meta.symbol || lock.meta.name}</bdi>
                  </td>
                  <td className="technical px-4 py-3 text-end">
                    {tokenAmount(lock.amount, lock.meta.decimals, locale)}
                  </td>
                  <td className="px-4 py-3">
                    {lock.startTime === lock.endTime
                      ? lockDate(lock.endTime, locale)
                      : `${lockDate(lock.startTime, locale)} – ${lockDate(lock.endTime, locale)}`}
                  </td>
                  <td className="px-4 py-3">{statusNames[lock.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {load.more && <p className="text-sm text-muted-foreground">{s.more}</p>}
    </div>
  );
}
