import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChainIcon } from "@/components/chain-icon";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { RecordVisit } from "@/components/recent/recent";
import { EntityHeader, Notice } from "@/components/entity/entity-parts";
import type { Locale } from "@/i18n/locales";
import { looksLikeLink } from "@/lib/chains/sanitize";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { formatPrice, formatUsd } from "@/lib/format/money";
import { localePath } from "@/lib/routes";
import type { TronToken } from "@/server/chains/tron/token";
import { cachedTronToken, tronExplorerLink } from "@/server/services/tron";

const K = "entity.tron.token";

/**
 * The basic token page for a TRC-20 token (step 1 part D): the contract's name, symbol, decimals and total supply, and
 * a price from SunSwap v2. Token security checks don't run on Tron yet, and the page says so plainly.
 */
export async function TronTokenContent({ address, locale }: { address: string; locale: Locale }) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tron.token.note", values);

  let data: TronToken | null;
  try {
    data = await cachedTronToken(address);
  } catch {
    return <Notice tone="warning">{t("entity.tron.unavailable")}</Notice>;
  }
  const chainName = t("chains.tron");
  if (!data?.token)
    return (
      <Notice tone="warning">
        {t("entity.token.notToken", { chain: chainName })}{" "}
        <Link
          href={localePath(locale, `/address/${address}`)}
          prefetch={false}
          className="font-semibold text-primary hover:underline"
        >
          {t("entity.token.viewAsAddress")}
        </Link>
      </Notice>
    );

  const { token, price } = data;
  const suspiciousName = looksLikeLink(token.name) || looksLikeLink(token.symbol);
  const supply = token.totalSupply ? formatAmount(token.totalSupply.raw, token.decimals, locale, 2) : null;
  const facts = [
    { label: t("entity.token.contract"), value: <span className="technical">{address}</span> },
    { label: t("entity.token.decimals"), value: new Intl.NumberFormat(locale).format(token.decimals) },
    ...(supply ? [{ label: t("entity.token.totalSupply"), value: <span dir="ltr">{supply}</span> }] : []),
    {
      label: k("price"),
      value: price ? (
        <span data-testid="tron-token-price">
          <span dir="ltr" className="font-semibold tabular-nums">
            {formatPrice(price.usd, locale)}
          </span>{" "}
          <span className="text-muted-foreground">
            {price.source === "stablecoin"
              ? k("stablecoin")
              : k("fromPool", {
                  dex: price.dex,
                  depth: price.depthUsd === null ? "—" : formatUsd(price.depthUsd, locale),
                })}
          </span>
        </span>
      ) : (
        <span className="text-muted-foreground">{k("noPrice")}</span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="tron-token">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: chainName },
          { label: token.symbol || shortenId(address) },
        ]}
      />
      <RecordVisit
        path={`/token/tron/${address}`}
        kind="token"
        value={address}
        chain="tron"
        label={token.symbol ? token.symbol.slice(0, 12) : undefined}
      />
      <EntityHeader
        eyebrow={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 font-medium text-foreground">
              <ChainIcon chain="tron" size={14} />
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
        id={address}
        copyLabel={t("entity.copy")}
        copiedLabel={t("entity.copied")}
        links={[{ href: tronExplorerLink("token", address), label: t("entity.viewOn", { explorer: "Tronscan" }) }]}
      />

      {suspiciousName && (
        <Notice tone="danger" title={t("entity.token.linkWarningTitle")}>
          {t("entity.token.linkWarning")}
        </Notice>
      )}

      <Notice title={k("noChecksTitle")}>
        <span data-testid="tron-token-no-checks">{k("noChecks")}</span>
      </Notice>

      <section aria-labelledby="tron-token-facts" className="rounded-2xl border bg-card p-4 sm:p-5">
        <h2 id="tron-token-facts" className="mb-2 font-sans text-base font-semibold">
          {t("entity.token.facts")}
        </h2>
        <dl className="text-sm">
          {facts.map((row) => (
            <div key={row.label} className="grid gap-1 border-b py-3 last:border-b-0 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 break-words">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="text-sm">
        <Link
          href={localePath(locale, `/address/${address}`)}
          prefetch={false}
          className="font-semibold text-primary hover:underline"
        >
          {t("entity.token.viewAsAddress")}
        </Link>
      </p>
      <p className="text-xs text-muted-foreground">{k("note")}</p>
    </div>
  );
}
