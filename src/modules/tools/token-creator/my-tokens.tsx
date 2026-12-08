"use client";

import { Check, Clock, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { shortenId } from "@/lib/format/amount";
import { cn } from "@/lib/utils";
import { fill } from "@/modules/tools/shared/ui";
import { useWallet } from "@/wallets/wallet-root";
import type { MineStrings } from "./strings";

interface MineToken {
  chain: string;
  token: string;
  kind: "standard" | "tax";
  txHash: string;
  createdAt: string;
  name: string;
  symbol: string;
  verification: {
    sourcify: VerifyState;
    /** null: CRYPY doesn't submit to the explorer on this server, so it claims nothing about it. */
    explorer: VerifyState | null;
    explorerName: string;
    sourcifyUrl: string;
    explorerUrl: string;
  };
}

type VerifyState = "pending" | "verified" | "failed";

/** One service's status; linked to that service's page only once it says "verified". */
function VerifyLine({ state, text, link }: { state: VerifyState; text: string; link: string }) {
  const Icon = state === "verified" ? Check : state === "failed" ? X : Clock;
  return (
    <span
      className={cn(
        "flex items-center gap-1.5",
        state === "verified" ? "text-low" : state === "failed" ? "text-high" : "text-muted-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
      {state === "verified" && link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {text}
        </a>
      ) : (
        text
      )}
    </span>
  );
}

type Load = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "done"; tokens: MineToken[] };

/** "My tokens": every token the connected wallet created with CRYPY's factories (public on-chain events). */
export function MyTokens({
  strings: s,
  chainNames,
  locale,
  links,
}: {
  strings: MineStrings;
  chainNames: Record<string, string>;
  locale: string;
  links: { create: string | null; doneBase: string };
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
    void fetch(`/api/v1/token-creator/mine?creator=${address}`)
      .then((response) => response.json() as Promise<{ ok: boolean; data?: { tokens: MineToken[] } }>)
      .then(
        (body) =>
          active && setLoad(body.ok && body.data ? { status: "done", tokens: body.data.tokens } : { status: "error" }),
        () => active && setLoad({ status: "error" }),
      );
    return () => {
      active = false;
    };
  }, [address, version]);

  if (!address)
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5">
        <p>{s.connect}</p>
        <button type="button" onClick={openWallet} className={buttonVariants({ size: "md" })}>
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
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5">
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
  if (load.tokens.length === 0)
    return (
      <div
        data-testid="tc-mine-empty"
        className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5"
      >
        <p>{s.empty}</p>
        <p className="text-sm text-muted-foreground">{s.lag}</p>
        {links.create && (
          <Link href={links.create} prefetch={false} className={buttonVariants({ size: "md" })}>
            {s.create}
          </Link>
        )}
      </div>
    );

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              {[s.columns.token, s.columns.network, s.columns.type, s.columns.created, s.columns.verification].map(
                (label) => (
                  <th key={label} scope="col" className="px-4 py-3 text-start font-medium">
                    {label}
                  </th>
                ),
              )}
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">{s.open}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {load.tokens.map((token) => {
              const v = token.verification;
              return (
                <tr key={`${token.chain}-${token.token}`} className="border-b last:border-b-0">
                  <td className="px-4 py-3">
                    <span className="block font-medium">
                      <bdi>{token.name || s.unnamed}</bdi>{" "}
                      {token.symbol && <span className="technical text-muted-foreground">{token.symbol}</span>}
                    </span>
                    <span className="technical text-xs text-muted-foreground">{shortenId(token.token, 8, 6)}</span>
                  </td>
                  <td className="px-4 py-3">{chainNames[token.chain] ?? token.chain}</td>
                  <td className="px-4 py-3">{token.kind === "tax" ? s.tax : s.standard}</td>
                  <td className="px-4 py-3">
                    {Number.isNaN(new Date(token.createdAt).getTime()) ? "—" : date.format(new Date(token.createdAt))}
                  </td>
                  <td className="px-4 py-3" data-testid="tc-mine-verification">
                    <span className="flex flex-col gap-1">
                      <VerifyLine state={v.sourcify} text={s[v.sourcify]} link={v.sourcifyUrl} />
                      {v.explorer && v.explorerName && (
                        <VerifyLine
                          state={v.explorer}
                          text={fill(s.explorer[v.explorer], { explorer: v.explorerName })}
                          link={v.explorerUrl}
                        />
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Link
                      href={`${links.doneBase}/${token.chain}/${token.txHash}`}
                      prefetch={false}
                      className="font-medium text-primary hover:underline"
                    >
                      {s.open}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{s.lag}</p>
    </div>
  );
}
