"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ExternalLink, Minus } from "lucide-react";
import { CopyButton } from "@/components/entity/copy-button";
import { buttonVariants } from "@/components/ui/button-variants";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Panel, fill } from "../shared/ui";
import type { ChainInfo, ContractReaderStrings, Loaded } from "./types";

interface Facts {
  created: { time: number | null; creator: string | null; tx: string | null } | null;
  lastUpgrade: { time: number | null; tx: string | null } | null;
  upgradeCoverage: "full" | "partial" | "recent" | "none" | null;
  pending?: boolean;
}

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function initials(name: string): string {
  const parts = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "")).toUpperCase() || "0x";
}

function Tick({ state, label }: { state: "yes" | "no" | "unknown"; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {state === "yes" ? (
        <Check aria-hidden="true" className="size-4 text-low" />
      ) : (
        <Minus aria-hidden="true" className="size-4 text-muted-foreground" />
      )}
      {label}
    </span>
  );
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 text-sm font-medium">{children}</div>
    </div>
  );
}

/**
 * Contract header (design canvas "Main"): name, proxy and token chips, address with copy and explorer link, where
 * the functions come from, four facts (source verification on each service, compiler, creation, last upgrade) and
 * links to the token's safety scan, approvals and holders.
 */
export function ContractHeader({
  loaded,
  chain,
  token,
  strings,
  locale,
  walletAddress,
}: {
  loaded: Loaded;
  chain: ChainInfo;
  token: { symbol: string } | null;
  strings: ContractReaderStrings;
  locale: string;
  walletAddress: string | null;
}) {
  const h = strings.header;
  const [facts, setFacts] = useState<Facts | "loading" | null>("loading");
  const proxy = loaded.proxy;

  useEffect(() => {
    if (loaded.pasted) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A long lookup (old-block search) keeps running on the server and is cached: asked again twice at most.
    const ask = (round: number) =>
      fetch(`/api/v1/contract/facts?chain=${loaded.chain}&address=${loaded.address}${proxy ? "&proxy=1" : ""}`)
        .then((r) => r.json() as Promise<{ ok: boolean; data?: Facts }>)
        .then((body) => {
          if (!live) return;
          const data = body.ok && body.data ? body.data : null;
          if (data?.pending && round < 2) timer = setTimeout(() => void ask(round + 1), 8_000);
          else setFacts(data);
        })
        .catch(() => live && setFacts(null));
    void ask(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [loaded.chain, loaded.address, loaded.pasted, proxy]);

  const date = (time: number | null) =>
    time ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(time * 1000) : null;
  const addressLink = (address: string) => (
    <Link
      href={localePath(locale as never, `/address/${address}`)}
      prefetch={false}
      dir="ltr"
      className="technical text-primary hover:underline"
      title={address}
    >
      {short(address)}
    </Link>
  );
  const v = loaded.verification;
  const created = facts !== "loading" && facts?.created ? facts.created : null;
  const upgrade = facts !== "loading" && facts?.lastUpgrade ? facts.lastUpgrade : null;
  const historyHref = `${localePath(locale as never, `/token/${loaded.chain}/${loaded.address}`)}#sec-owner`;
  const name = loaded.name || (loaded.pasted ? h.pastedName : short(loaded.address));

  return (
    <Panel data-testid="contract-summary">
      <div className="flex flex-wrap items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
        >
          {initials(loaded.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold break-all">{name}</h2>
          <div className="mt-1 flex flex-wrap gap-2">
            {proxy && (
              <span
                className="rounded-full bg-medium/14 px-2 py-0.5 text-xs font-medium text-medium"
                data-testid="proxy-chip"
              >
                {h.proxyKinds[proxy.kind]}
              </span>
            )}
            {token && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {fill(h.tokenChip, { symbol: token.symbol })}
              </span>
            )}
            {loaded.pasted && (
              <span className="rounded-full bg-medium/14 px-2 py-0.5 text-xs font-medium text-medium">
                {h.pastedChip}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span dir="ltr" className="technical text-sm break-all text-muted-foreground">
              {loaded.address}
            </span>
            <CopyButton value={loaded.address} label={h.copyAddress} copiedLabel={h.copied} />
            <a
              href={`${chain.explorer.url}/address/${loaded.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              {chain.explorer.name}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </div>
        </div>
      </div>

      {proxy && (
        <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm" data-testid="implementation-note">
          {proxy.kind === "diamond" && proxy.facets ? (
            fill(h.diamondNote, { count: proxy.facets.length })
          ) : (
            <>
              {fill(h.implementationNote, { name: proxy.name || short(proxy.implementation) })}{" "}
              {addressLink(proxy.implementation)}
              {" · "}
              <Link
                href={`${localePath(locale as never, "/tools/contract-reader")}?chain=${loaded.chain}&address=${proxy.implementation}`}
                prefetch={false}
                className="text-primary hover:underline"
              >
                {h.openImplementation}
              </Link>
            </>
          )}
          {!proxy.verified && <span className="mt-1 block text-medium">{strings.proxyUnverified}</span>}
          {proxy.verified && !proxy.selfVerified && (
            <span className="mt-1 block text-muted-foreground">{strings.proxyImplementationOnly}</span>
          )}
          {proxy.facets && (
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {proxy.facets.map((f) => (
                <span key={f.address}>
                  {f.name ? `${f.name} ` : ""}
                  {addressLink(f.address)}
                </span>
              ))}
            </span>
          )}
        </p>
      )}

      {!loaded.pasted && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label={h.sourceCode}>
            <span className="flex flex-wrap gap-x-3 gap-y-1" data-testid="verification-ticks">
              <Tick
                state={
                  v.sourcify === "exact" || v.sourcify === "partial" ? "yes" : v.sourcify === "none" ? "no" : "unknown"
                }
                label={v.sourcify === "exact" ? `Sourcify (${h.exact})` : "Sourcify"}
              />
              <Tick
                state={v.etherscan === "verified" ? "yes" : v.etherscan === "missing" ? "no" : "unknown"}
                label={chain.explorer.name}
              />
            </span>
            {(v.sourcify === "unknown" || v.etherscan === "unknown") && (
              <span className="mt-1 block text-xs font-normal text-muted-foreground">{h.notChecked}</span>
            )}
          </Tile>
          <Tile label={h.compiler}>
            <span dir="ltr" className="technical">
              {loaded.compiler ?? "—"}
            </span>
          </Tile>
          <Tile label={h.created}>
            {facts === "loading" ? (
              <span className="text-muted-foreground">{h.looking}</span>
            ) : created ? (
              <>
                {date(created.time) ?? "—"}
                {created.creator && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {h.by} {addressLink(created.creator)}
                  </span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">{h.notFound}</span>
            )}
          </Tile>
          <Tile label={h.lastUpgrade}>
            {!proxy || proxy.kind === "eip1167" ? (
              <span className="text-muted-foreground">{h.notUpgradeable}</span>
            ) : facts === "loading" ? (
              <span className="text-muted-foreground">{h.looking}</span>
            ) : upgrade ? (
              <>
                {date(upgrade.time) ?? "—"}
                {" · "}
                <Link href={historyHref} prefetch={false} className="text-primary hover:underline">
                  {h.history}
                </Link>
              </>
            ) : (
              <span className="text-muted-foreground">
                {facts?.upgradeCoverage === "full" ? h.neverUpgraded : h.notFound}
              </span>
            )}
          </Tile>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={localePath(locale as never, `/token/${loaded.chain}/${loaded.address}`)}
          prefetch={false}
          className={cn(buttonVariants({ variant: "outline", size: "md" }))}
        >
          {h.tokenScan}
        </Link>
        <Link
          href={
            walletAddress
              ? localePath(locale as never, `/address/${walletAddress}/approvals`)
              : localePath(locale as never, "/tools/approval-checker")
          }
          prefetch={false}
          className={cn(buttonVariants({ variant: "outline", size: "md" }))}
          title={h.approvalsHint}
        >
          {h.approvals}
        </Link>
        {token && (
          <Link
            href={`${localePath(locale as never, `/token/${loaded.chain}/${loaded.address}`)}#sec-holders`}
            prefetch={false}
            className={cn(buttonVariants({ variant: "outline", size: "md" }))}
          >
            {h.topHolders}
          </Link>
        )}
      </div>
    </Panel>
  );
}
