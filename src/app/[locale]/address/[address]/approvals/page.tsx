import { resultPageMeta } from "@/lib/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { AddressTabs } from "@/components/entity/address-tabs";
import type { ApprovalsStrings } from "@/components/entity/approvals-shared";
import { ApprovalsView } from "@/components/entity/approvals-view";
import { ApprovalHistory, type ApprovalHistoryStrings } from "@/components/entity/approval-history";
import { DelegationNotices } from "@/components/entity/delegation";
import { ShareBar } from "@/components/entity/share-bar";
import { ChainScopeBar } from "@/components/entity/chain-scope";
import { EntityHeader, EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { RecordVisit } from "@/components/recent/recent";
import { getChain, liveChains } from "@/config/chains";
import { isLocale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { PageAccessNotice } from "@/components/entity/page-access-notice";
import { pageAccess } from "@/server/page-guard";
import { DailyLimitNotice } from "@/components/plans/plan-gate";
import { pageDeepCheck } from "@/server/plans/page";
import { AddressQrButton } from "@/components/entity/address-qr";
import { AddressIdentity } from "@/components/entity/address-identity";
import { addressQrProps } from "@/components/entity/address-qr-props";
import { cachedApprovals } from "@/server/services/approvals";
import { chainScopeFor } from "@/server/services/chain-scope";
import { explorerLink, resolveAddressPage } from "@/server/services/lookups";
import { observe } from "@/server/outcomes/record";
import { classifyApprovals } from "@/lib/outcomes/classify";
import { parseTronAddress } from "@/lib/chains/tron-address";
import { TronApprovalsContent } from "@/components/entity/tron-approvals";
import { FREE_PAGES, PRO_PAGES } from "@/server/chains/tron/approvals";

type Props = PageProps<"/[locale]/address/[address]/approvals">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address } = await params;
  const t = await getTranslations("entity.approvals");
  // F-237: the approvals card is the link's preview image on X and Telegram.
  const images = /^0x[0-9a-fA-F]{40}$/.test(address) ? [`/api/v1/address/${address}/card`] : undefined;
  return {
    title: t("metaTitle", { short: shortenId(address) }),
    ...resultPageMeta(await localeParam(), `/address/${address}/approvals`),
    openGraph: { images },
    twitter: { card: "summary_large_image", images },
  };
}

export default function ApprovalsPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <ApprovalsContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ApprovalsContent({
  params,
  searchParams,
}: {
  params: Props["params"];
  searchParams: Props["searchParams"];
}) {
  const [{ address }, query, locale] = await Promise.all([params, searchParams, localeParam()]);
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const access = await pageAccess();
  if (access !== "ok") return <PageAccessNotice access={access} />;

  // A Tron address (step 1 part E): its own read-only list, found from its newest transactions.
  const tronAddress = parseTronAddress(decodeURIComponent(address));
  if (tronAddress) {
    if (tronAddress.checksumValid === false) return <Notice tone="danger">{t("entity.tron.badChecksum")}</Notice>;
    const { access: plan, check } = await pageDeepCheck(`address:${tronAddress.normalized}`);
    if (!check.ok)
      return <DailyLimitNotice locale={locale} tier={check.tier} perDay={check.perDay} hours={check.hours} />;
    // Free, limited: the newest 200 transactions; Pro searches up to 1,000.
    const pages = plan.limits.fullDetails ? PRO_PAGES : FREE_PAGES;
    return <TronApprovalsContent address={tronAddress.normalized} locale={locale} pages={pages} />;
  }

  const result = await resolveAddressPage(address);
  if (result.status === "bad-checksum") {
    return (
      <Notice tone="danger">
        {t("entity.address.badChecksum")}{" "}
        <Link
          href={localePath(locale, `/address/${address.toLowerCase()}/approvals`)}
          prefetch={false}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {t("entity.address.lookupAnyway")}
        </Link>
      </Notice>
    );
  }
  if (result.status === "unavailable") return <Notice tone="warning">{t("search.result.unavailable")}</Notice>;
  if (result.status !== "address") notFound();
  // Owner decision 2026-12-05: one deep check per address a day (all its tabs included); free plans read their networks.
  const { access: plan, check } = await pageDeepCheck(`address:${result.address}`);
  if (!check.ok)
    return <DailyLimitNotice locale={locale} tier={check.tier} perDay={check.perDay} hours={check.hours} />;

  const scope = await chainScopeFor(result.address, "approvals", query.chains, plan.limits);
  // Owner decision 2026-12-08: the full-history search is Pro only, decided here on the server from the plan.
  const report = await observe(
    "approvals",
    () => cachedApprovals(result.address, scope.scan, "page", plan.limits.fullApprovalHistory),
    classifyApprovals,
  );
  const basePath = localePath(locale, `/address/${result.address}`);
  const links = result.lookups.flatMap((lookup) => {
    const chain = getChain(lookup.chain);
    const href = explorerLink(lookup.chain, "address", result.address);
    return chain && href ? [{ href, label: t("entity.viewOn", { explorer: chain.explorer.name }) }] : [];
  });

  const qr = await addressQrProps();
  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("entity.address.title"), href: basePath },
          { label: shortenId(result.address), mono: true, href: basePath },
          { label: t("entity.approvals.title") },
        ]}
      />
      <RecordVisit path={`/address/${result.address}`} kind="address" value={result.address} />
      <EntityHeader
        title={t("entity.approvals.title")}
        id={result.address}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        idActions={<AddressQrButton address={result.address} {...qr} />}
        links={links}
      >
        <AddressIdentity address={result.address} locale={locale} />
        <p className="max-w-3xl text-sm text-muted-foreground">{t("entity.approvals.intro")}</p>
      </EntityHeader>
      <AddressTabs
        basePath={basePath}
        current="approvals"
        chains={typeof query.chains === "string" ? query.chains : undefined}
        labels={t.raw("entity.tabs") as { label: string; overview: string; approvals: string; activity: string }}
        approvalsCount={report.summary.total}
      />
      <ChainScopeBar scope={scope} path={`${basePath}/approvals`} safety />
      <Suspense fallback={null}>
        <DelegationNotices lookups={result.lookups.filter((l) => scope.scan.includes(l.chain))} locale={locale} />
      </Suspense>
      <ApprovalsView
        report={report}
        strings={{
          ...(t.raw("entity.approvals.ui") as ApprovalsStrings),
          neverExpires: t("utilities.signatureDecoder.finding.noExpiry"),
        }}
        locale={locale}
        chains={liveChains
          .filter((c) => c.capabilities.approvals)
          .map((c) => ({
            key: c.key,
            id: Number(c.caip2.split(":")[1]),
            name: t(`chains.${c.key}`),
            coin: c.nativeSymbol,
          }))}
        tokenPath={localePath(locale, "/token")}
        addressPath={localePath(locale, "/address")}
        fresh={t.raw("entity.freshness") as Record<string, string>}
      />
      <ApprovalHistory
        s={t.raw("entity.approvalHistory") as ApprovalHistoryStrings}
        address={result.address}
        chains={scope.scan}
        locale={locale}
        chainNames={Object.fromEntries(liveChains.map((c) => [c.key, t(`chains.${c.key}`)]))}
        listed={report.chains.flatMap((c) =>
          c.approvals.map(
            (a) => `${c.chain}:${a.kind}:${a.token.address.toLowerCase()}:${a.spender.address.toLowerCase()}`,
          ),
        )}
        tokenPath={localePath(locale, "/token")}
        addressPath={localePath(locale, "/address")}
        txPath={localePath(locale, "/tx")}
      />
      <ShareBar
        path={localePath(locale, `/address/${result.address}/approvals`)}
        image={`/api/v1/address/${result.address}/card`}
        text={t("entity.share.addressText", { address: shortenId(result.address) })}
      />
    </div>
  );
}
