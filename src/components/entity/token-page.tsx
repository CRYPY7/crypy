import "server-only";
import { shortenId } from "@/lib/format/amount";
import { RecordVisit } from "@/components/recent/recent";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ChainIcon } from "@/components/chain-icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AddToWallet, type AddToWalletStrings } from "@/wallets/add-to-wallet";
import { getAddress } from "viem";
import { EntityHeader, Notice } from "@/components/entity/entity-parts";
import { getChain } from "@/config/chains";
import { isLocale } from "@/i18n/locales";
import { looksLikeLink } from "@/lib/chains/sanitize";
import { parseTronAddress } from "@/lib/chains/tron-address";
import { TronTokenContent } from "./tron-token";
import { localePath, toolPath } from "@/lib/routes";
import { OtherChains } from "@/components/entity/other-chains";
import { TokenSecuritySection } from "@/components/entity/token-security";
import { TokenMarketSection } from "@/components/entity/token-market-section";
import { LargeTransfersCard } from "@/components/entity/token-large-transfers";
import { V4PoolsCard } from "@/components/entity/token-v4-pools";
import { CurvePoolsCard } from "@/components/entity/token-curve-pools";
import { BalancerPoolsCard } from "@/components/entity/token-balancer-pools";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { TokenStarButton } from "@/components/token-watch/star-button";
import { MadeWithCrypyLine } from "@/components/entity/made-with-crypy";
import { TokenLocksSection } from "@/components/entity/token-locks";
import { PageAccessNotice } from "@/components/entity/page-access-notice";
import { pageAccess } from "@/server/page-guard";
import { DailyLimitNotice } from "@/components/plans/plan-gate";
import { pageDeepCheck } from "@/server/plans/page";
import { cachedTokenLookup, explorerLink } from "@/server/services/lookups";

/** The token page body: header, other chains, then the Security or Market section (tabs are links). */
export async function TokenContent({
  params,
  tab,
}: {
  params: Promise<{ chain: string; address: string }>;
  tab: "security" | "market";
}) {
  const [{ chain: chainKey, address }, locale] = await Promise.all([params, localeParam()]);
  const chain = getChain(chainKey);
  const tron = chainKey === "tron" ? parseTronAddress(decodeURIComponent(address)) : null;
  // Tron (step 1 part D): a basic token page, no market tab yet.
  if (!isLocale(locale) || !(chain || (tron?.checksumValid && tab === "security"))) notFound();
  const t = await getTranslations();

  const access = await pageAccess();
  if (access !== "ok") return <PageAccessNotice access={access} />;
  if (!chain) {
    const { check } = await pageDeepCheck(`token:tron:${tron!.normalized}`);
    if (!check.ok)
      return <DailyLimitNotice locale={locale} tier={check.tier} perDay={check.perDay} hours={check.hours} />;
    return <TronTokenContent address={tron!.normalized} locale={locale} />;
  }

  let lookup;
  try {
    lookup = await cachedTokenLookup(chain.key, address);
  } catch {
    return <Notice tone="warning">{t("search.result.unavailable")}</Notice>;
  }
  if (!lookup) notFound();

  const chainName = t(`chains.${chain.key}`);
  if (lookup.kind !== "token" || !lookup.token) {
    return (
      <Notice tone="warning">
        {t("entity.token.notToken", { chain: chainName })}{" "}
        <Link href={localePath(locale, `/address/${address}`)} className="font-semibold text-primary hover:underline">
          {t("entity.token.viewAsAddress")}
        </Link>
      </Notice>
    );
  }

  const token = lookup.token;
  const checksummed = getAddress(address.toLowerCase());
  // Owner decision 2026-12-05: one deep check per token a day (both tabs included); free plans see a shorter report.
  const { access: plan, check } = await pageDeepCheck(`token:${chain.key}:${checksummed}`);
  if (!check.ok)
    return <DailyLimitNotice locale={locale} tier={check.tier} perDay={check.perDay} hours={check.hours} />;
  const explorer = explorerLink(chain.key, "token", checksummed);
  const suspiciousName = looksLikeLink(token.name) || looksLikeLink(token.symbol);

  return (
    <div className="flex flex-col gap-8">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: chainName },
          { label: token.symbol || shortenId(checksummed) },
        ]}
      />
      <RecordVisit
        path={`/token/${chain.key}/${checksummed}`}
        kind="token"
        value={checksummed}
        chain={chain.key}
        label={token.symbol ? token.symbol.slice(0, 12) : undefined}
      />
      <EntityHeader
        eyebrow={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
              <ChainIcon chain={chain.key} size={14} />
              {chainName}
            </span>
            <span>{t("entity.kinds.token")}</span>
          </>
        }
        title={
          <>
            <bdi>{token.name || t("entity.token.unnamed")}</bdi>{" "}
            <span className="text-muted-foreground">
              (<bdi>{token.symbol}</bdi>)
            </span>
          </>
        }
        id={checksummed}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        links={explorer ? [{ href: explorer, label: t("entity.viewOn", { explorer: chain.explorer.name }) }] : []}
      >
        <div className="flex flex-wrap items-start gap-3">
          {token.symbol && !suspiciousName && (
            <AddToWallet
              chain={chain.key}
              token={{ address: checksummed, symbol: token.symbol, decimals: token.decimals }}
              strings={t.raw("wallet.add") as AddToWalletStrings}
            />
          )}
          <TokenStarButton
            chain={chain.key}
            address={checksummed}
            symbol={token.symbol}
            max={plan.limits.tokenWatchItems}
            labels={{
              add: t("entity.token.starAdd"),
              remove: t("entity.token.starRemove"),
              full: t("entity.token.starFull", { count: plan.limits.tokenWatchItems }),
            }}
          />
          <Link
            href={`${toolPath(locale, "contract-reader")}?chain=${chain.key}&address=${checksummed}`}
            prefetch={false}
            className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted"
          >
            {t("entity.token.readContract")}
          </Link>
        </div>
      </EntityHeader>

      <Suspense fallback={<div className="h-12 animate-pulse rounded-xl bg-muted" />}>
        <OtherChains address={checksummed} current={chain.key} locale={locale} />
      </Suspense>

      <Suspense fallback={null}>
        <MadeWithCrypyLine chain={chain.key} address={checksummed} />
      </Suspense>

      <Suspense fallback={null}>
        <TokenLocksSection chain={chain.key} address={checksummed} locale={locale} />
      </Suspense>

      {suspiciousName && (
        <Notice tone="danger" title={t("entity.token.linkWarningTitle")}>
          {t("entity.token.linkWarning")}
        </Notice>
      )}

      <nav aria-label={t("entity.tokenSecurity.tabs.label")} className="-mb-4 flex gap-1 border-b text-sm">
        {(["security", "market"] as const).map((key) => {
          const href = localePath(locale, `/token/${chain.key}/${checksummed}${key === "market" ? "/market" : ""}`);
          return key === tab ? (
            <span key={key} aria-current="page" className="border-b-2 border-primary px-3 py-2.5 font-semibold">
              {t(`entity.tokenSecurity.tabs.${key}`)}
            </span>
          ) : (
            <Link
              key={key}
              href={href}
              prefetch={false}
              className="px-3 py-2.5 text-muted-foreground hover:text-foreground"
            >
              {t(`entity.tokenSecurity.tabs.${key}`)}
            </Link>
          );
        })}
      </nav>

      {tab === "security" ? (
        <Suspense
          fallback={
            <div role="status" className="flex min-h-[100svh] flex-col gap-4">
              <p className="text-sm text-muted-foreground">{t("entity.tokenSecurity.loading")}</p>
              <div aria-hidden="true" className="h-40 animate-pulse rounded-2xl bg-muted" />
              <div aria-hidden="true" className="h-64 animate-pulse rounded-2xl bg-muted" />
            </div>
          }
        >
          <TokenSecuritySection
            chainKey={chain.key}
            address={checksummed}
            locale={locale}
            view={plan.limits.tokenView}
            scamClones={plan.limits.scamClones}
          />
        </Suspense>
      ) : (
        <>
          <TokenMarketSection
            chainKey={chain.key}
            address={checksummed}
            locale={locale}
            view={plan.limits.marketView}
          />
          <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl border bg-muted/40" />}>
            <LargeTransfersCard
              chainKey={chain.key}
              address={checksummed}
              locale={locale}
              supply={token.totalSupply.raw}
              decimals={token.decimals}
              symbol={sanitizeTokenText(token.symbol, 12)}
              shown={plan.limits.largeTransfers}
            />
          </Suspense>
          <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl border bg-muted/40" />}>
            <V4PoolsCard chainKey={chain.key} address={checksummed} locale={locale} shown={plan.limits.morePools} />
          </Suspense>
          <Suspense fallback={null}>
            <CurvePoolsCard chainKey={chain.key} address={checksummed} locale={locale} shown={plan.limits.morePools} />
          </Suspense>
          <Suspense fallback={null}>
            <BalancerPoolsCard
              chainKey={chain.key}
              address={checksummed}
              locale={locale}
              shown={plan.limits.morePools}
            />
          </Suspense>
        </>
      )}

      <Link
        href={localePath(locale, `/address/${checksummed}`)}
        className="text-sm font-semibold text-primary hover:underline"
      >
        {t("entity.token.viewAsAddress")}
      </Link>
    </div>
  );
}
