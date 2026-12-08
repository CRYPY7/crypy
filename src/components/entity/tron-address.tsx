import "server-only";
import { getTranslations } from "next-intl/server";
import { ChainIcon } from "@/components/chain-icon";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { RecordVisit } from "@/components/recent/recent";
import { EntityHeader, Notice } from "@/components/entity/entity-parts";
import { ChainHoldingsSection } from "@/components/entity/holdings";
import { AddressTabs } from "@/components/entity/address-tabs";
import { TRON_TABS } from "@/components/entity/tron-approvals";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { buildChainHoldings } from "@/lib/portfolio/holdings";
import { localePath } from "@/lib/routes";
import { tronToEvmHex } from "@/lib/chains/tron-address";
import { cachedTronAccount, tronExplorerLink } from "@/server/services/tron";

const K = "entity.tron";

/**
 * The address page for a Tron address (step 1 part B): TRX, staking, energy and bandwidth, and TRC-20 balances, read
 * from the Tron blockchain. EVM-only sections (other networks, Safe, timelock, approvals tab) don't apply here.
 */
export async function TronAddressContent({ address, locale }: { address: string; locale: Locale }) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) => t(`${K}.${key}` as "entity.tron.note", values);
  const account = await cachedTronAccount(address).catch(() => undefined);

  const header = (
    <>
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("entity.address.title") },
          { label: shortenId(address), mono: true },
        ]}
      />
      <RecordVisit path={`/address/${address}`} kind="address" value={address} chain="tron" />
      <EntityHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <ChainIcon chain="tron" size={18} />
            {t("chains.tron")}
          </span>
        }
        title={t("entity.address.title")}
        id={address}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        links={[{ href: tronExplorerLink("address", address), label: t("entity.viewOn", { explorer: "Tronscan" }) }]}
      />
      <AddressTabs
        basePath={localePath(locale, `/address/${address}`)}
        current="overview"
        labels={t.raw("entity.tabs") as { label: string; overview: string; approvals: string; activity: string }}
        only={TRON_TABS}
      />
    </>
  );

  if (account === undefined || account === null)
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Notice tone="warning">{k("unavailable")}</Notice>
      </div>
    );

  const { resources } = account;
  const holdings = buildChainHoldings(
    account.balances,
    { symbol: "TRX", name: t("entity.address.balances.nativeCoin"), priceKey: "native" },
    account.prices && new Map(Object.entries(account.prices).map(([key, usd]) => [key, { usd }])),
    (a) => tronToEvmHex(a),
  );
  const trx = (sun: string) => `${formatAmount(sun, 6, locale, 6)} TRX`;
  const number = (n: number) => new Intl.NumberFormat(locale).format(n);
  const rows = [
    { label: k("resources.staked"), value: trx(resources.stakedSun) },
    ...(resources.unstakingSun !== "0"
      ? [{ label: k("resources.unstaking"), value: trx(resources.unstakingSun) }]
      : []),
    {
      label: k("resources.energy"),
      value: k("resources.usedOf", { used: number(resources.energy.used), limit: number(resources.energy.limit) }),
    },
    {
      label: k("resources.bandwidth"),
      value: k("resources.usedOf", {
        used: number(resources.bandwidth.used),
        limit: number(resources.bandwidth.limit),
      }),
    },
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="tron-address">
      {header}
      {!resources.activated && <Notice>{k("notActivated")}</Notice>}

      <ChainHoldingsSection holdings={holdings} pricesAvailable={account.prices !== null} locale={locale} />

      {resources.activated && (
        <section
          aria-labelledby="tron-resources"
          data-testid="tron-resources"
          className="rounded-2xl border bg-card p-4 sm:p-5"
        >
          <h2 id="tron-resources" className="mb-2 font-sans text-base font-semibold">
            {k("resources.title")}
          </h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            {rows.map((row) => (
              <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd dir="ltr" className="font-semibold tabular-nums">
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">{k("resources.note")}</p>
        </section>
      )}

      <p className="text-xs text-muted-foreground">{k("note")}</p>
    </div>
  );
}
