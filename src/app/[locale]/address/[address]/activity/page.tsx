import { resultPageMeta } from "@/lib/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { type ActivityStrings, ActivityView } from "@/components/entity/activity-view";
import { AddressTabs } from "@/components/entity/address-tabs";
import { ChainScopeBar } from "@/components/entity/chain-scope";
import { EntityHeader, EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { RecordVisit } from "@/components/recent/recent";
import { getChain, liveChains } from "@/config/chains";
import { knownContract, knownContractsFor } from "@/config/known-contracts";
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
import { cachedActivity, formatCursor } from "@/server/services/activity";
import { chainScopeFor } from "@/server/services/chain-scope";
import { explorerLink, resolveAddressPage } from "@/server/services/lookups";
import { observe } from "@/server/outcomes/record";
import { classifyActivity } from "@/lib/outcomes/classify";
import { RiskyContacts } from "@/components/entity/risky-contacts";
import { contactsToCheck, riskyContacts } from "@/lib/activity/risky";
import { contactCandidates } from "@/lib/activity/contact-contracts";
import { ContactContracts } from "@/components/entity/contact-contracts";
import { addressFlags } from "@/server/security/lists";
import { Counterparties } from "@/components/entity/counterparties";
import { type CounterpartyLabel, MAX_COUNTERPARTIES, appsUsed, counterparties } from "@/lib/activity/counterparties";
import { exchangeWallet } from "@/config/exchange-wallets";

type Props = PageProps<"/[locale]/address/[address]/activity">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address } = await params;
  const t = await getTranslations("entity.activity");
  return {
    title: t("metaTitle", { short: shortenId(address) }),
    ...resultPageMeta(await localeParam(), `/address/${address}/activity`),
  };
}

export default function ActivityPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <ActivityContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ActivityContent({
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

  const result = await resolveAddressPage(address);
  if (result.status === "bad-checksum") {
    return (
      <Notice tone="danger">
        {t("entity.address.badChecksum")}{" "}
        <Link
          href={localePath(locale, `/address/${address.toLowerCase()}/activity`)}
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

  const scope = await chainScopeFor(result.address, "activity", query.chains, plan.limits);
  const report = await observe("activity", () => cachedActivity(result.address, null, scope.scan), classifyActivity);
  const basePath = localePath(locale, `/address/${result.address}`);
  const links = result.lookups.flatMap((lookup) => {
    const chain = getChain(lookup.chain);
    const href = explorerLink(lookup.chain, "address", result.address);
    return chain && href ? [{ href, label: t("entity.viewOn", { explorer: chain.explorer.name }) }] : [];
  });
  const active = liveChains.filter((c) => c.capabilities.activity);
  // Names for counterparties that appear on this page only (CRYPY's own list).
  const names: Record<string, Record<string, string>> = {};
  for (const c of active) {
    const listed = new Set(knownContractsFor(c.key));
    names[c.key] = {};
    for (const tr of report.transfers.filter((x) => x.chain === c.key))
      for (const a of [tr.from, tr.to]) {
        const key = a.toLowerCase();
        if (listed.has(key)) names[c.key]![key] = knownContract(c.key, key)!.name;
      }
  }

  // F-049: addresses in this history that public drainer / scam lists name (lists already in memory; no extra reads).
  const toCheck = contactsToCheck(result.address, report.transfers);
  const flags = toCheck.length > 0 ? await addressFlags(toCheck).catch(() => null) : null;
  const risky = flags ? riskyContacts(result.address, report.transfers, flags.flagged) : [];
  // F-049 follow-up: unpublished or very new contracts it sent to (streams in; known names and list matches skipped).
  const contacts = contactCandidates(
    result.address,
    report.transfers,
    (chain, a) => !!knownContract(chain, a) || !!flags?.flagged[a]?.length,
  );

  // F-013 / F-012: who the wallet deals with most and the known apps it uses, from the transfers already read (no extra
  // reads). Free plans: the top 3 from the transfers they see; Pro: up to 20 from the whole first page.
  const full = plan.limits.activityRows === Infinity;
  const seen = full ? report.transfers : report.transfers.slice(0, plan.limits.activityRows);
  const labelOf = (chain: string, a: string): CounterpartyLabel | null => {
    if (flags?.flagged[a]?.length) return { kind: "flagged" };
    const exchange = exchangeWallet(chain, a);
    if (exchange) return { kind: "exchange", name: exchange.exchange };
    const known = knownContract(chain, a);
    return known ? { kind: "contract", name: known.name, type: known.kind } : null;
  };
  const parties = counterparties(result.address, seen, labelOf, new Set(report.hiddenTokens));
  const people = parties.filter((c) => c.label?.kind !== "contract").slice(0, MAX_COUNTERPARTIES);
  const apps = appsUsed(parties).slice(0, MAX_COUNTERPARTIES);

  const qr = await addressQrProps();
  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("entity.address.title"), href: basePath },
          { label: shortenId(result.address), mono: true, href: basePath },
          { label: t("entity.activity.title") },
        ]}
      />
      <RecordVisit path={`/address/${result.address}`} kind="address" value={result.address} />
      <EntityHeader
        title={t("entity.activity.title")}
        id={result.address}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        idActions={<AddressQrButton address={result.address} {...qr} />}
        links={links}
      >
        <AddressIdentity address={result.address} locale={locale} />
        <p className="max-w-3xl text-sm text-muted-foreground">{t("entity.activity.intro")}</p>
      </EntityHeader>
      <AddressTabs
        basePath={basePath}
        current="activity"
        chains={typeof query.chains === "string" ? query.chains : undefined}
        labels={t.raw("entity.tabs") as { label: string; overview: string; approvals: string; activity: string }}
      />
      <ChainScopeBar scope={scope} path={`${basePath}/activity`} />
      {flags && (
        <RiskyContacts
          contacts={risky}
          checked={toCheck.length}
          listLoaded={flags.listAt !== null}
          owner={result.address}
          locale={locale}
          t={t}
        />
      )}
      <Suspense fallback={null}>
        <ContactContracts candidates={contacts} locale={locale} />
      </Suspense>
      <Counterparties people={people} apps={apps} transfers={seen.length} full={full} locale={locale} />
      <ActivityView
        owner={result.address}
        initial={{
          chains: report.chains,
          // Free plans: the newest activityRows transfers; "pro" marks that more exist (shown as a Pro link).
          transfers:
            plan.limits.activityRows === Infinity
              ? report.transfers
              : report.transfers.slice(0, plan.limits.activityRows),
          next:
            plan.limits.activityRows === Infinity
              ? formatCursor(report.chains)
              : report.transfers.length > plan.limits.activityRows || formatCursor(report.chains) !== null
                ? "pro"
                : null,
          checkedAt: report.checkedAt,
          saved: report.saved,
          refreshing: report.refreshing,
        }}
        fresh={t.raw("entity.freshness") as Record<string, string>}
        hiddenTokens={report.hiddenTokens}
        names={names}
        strings={t.raw("entity.activity.ui") as ActivityStrings}
        suspicious={t.raw("entity.suspicious") as Record<string, string>}
        locale={locale}
        chains={active.map((c) => ({
          key: c.key,
          id: c.evmChainId,
          name: t(`chains.${c.key}`),
          coin: c.nativeSymbol,
        }))}
        paths={{
          address: localePath(locale, "/address"),
          token: localePath(locale, "/token"),
          tx: localePath(locale, "/tx"),
        }}
      />
    </div>
  );
}
