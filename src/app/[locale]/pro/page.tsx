import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ProCheckout, type CheckoutStrings } from "@/components/pro/checkout";
import { getChain } from "@/config/chains";
import { TREASURY_ADDRESS, payOptions } from "@/config/payments";
import { isLocale } from "@/i18n/locales";
import { LIMITS, type Limits, PRODUCTS, type Tier } from "@/lib/plans/plans";
import { pageAlternates } from "@/lib/metadata";
import { localePath } from "@/lib/routes";

/** CRYPY Pro and the free limits (X-26, owner decision 2026-12-03). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("pro");
  return { title: { absolute: t("seoTitle") }, description: t("seoDescription"), ...pageAlternates(locale, "/pro") };
}

const ROWS: (keyof Limits)[] = [
  "serverScanWallets",
  "serverScansPerDay",
  "browserScanWallets",
  "richExports",
  "freeBatchRevoke",
  "portfolioWallets",
  "watchItems",
  "activityExport",
  "activityOlderPages",
];

export default async function ProPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const number = new Intl.NumberFormat(locale);
  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
  const cell = (tier: Tier, row: keyof Limits) => {
    const v = LIMITS[tier][row];
    if (typeof v === "boolean")
      return v ? (
        <Check className="mx-auto size-4 text-low" aria-label={t("pro.yes")} />
      ) : (
        <Minus className="mx-auto size-4 text-muted-foreground" aria-label={t("pro.no")} />
      );
    if (v === Infinity) return t("pro.unlimited");
    if (row === "watchItems" && v === 0) return t("pro.needsAccount");
    return number.format(v);
  };
  const tiers: Tier[] = ["visitor", "free", "pro"];
  const chainNames = [...new Set(payOptions.map((o) => o.chain))].map((c) => t(`chains.${c}`)).join(", ");

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[{ label: t("nav.home"), href: localePath(locale) }, { label: t("pro.title") }]}
      />
      <header className="mt-4">
        <h1 className="text-3xl leading-tight font-bold sm:text-4xl">{t("pro.title")}</h1>
        <p className="mt-3 max-w-3xl text-muted-foreground sm:text-lg">{t("pro.intro")}</p>
      </header>

      <section aria-labelledby="prices" className="mt-8 grid gap-4 md:grid-cols-3">
        <h2 id="prices" className="sr-only">
          {t("pro.pricesTitle")}
        </h2>
        <div className="rounded-2xl border bg-card p-5">
          <h3 className="text-lg font-semibold">{t("pro.freeName")}</h3>
          <p className="mt-1 text-3xl font-bold">{usd(0)}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("pro.freeText")}</p>
        </div>
        <div className="rounded-2xl border-2 border-primary bg-card p-5">
          <h3 className="text-lg font-semibold">{t("pro.proName")}</h3>
          <p className="mt-1 text-3xl font-bold">
            {usd(PRODUCTS["pro-month"].cents)}
            <span className="text-base font-normal text-muted-foreground"> {t("pro.perMonth")}</span>
          </p>
          <p className="text-sm text-muted-foreground">{t("pro.orYear", { price: usd(PRODUCTS["pro-year"].cents) })}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("pro.proText")}</p>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <h3 className="text-lg font-semibold">{t("pro.payAsYouGo")}</h3>
          <ul className="mt-2 flex flex-col gap-1.5 text-sm">
            <li>
              {t("pro.creditsLine", {
                price: usd(PRODUCTS["scan-credits"].cents),
                wallets: number.format(PRODUCTS["scan-credits"].scanCredits!),
              })}
            </li>
            <li>
              {t("pro.revokeLine", { price: usd(PRODUCTS["batch-revoke"].cents) })}
              <span className="ms-2 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {t("pro.soon")}
              </span>
            </li>
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">{t("pro.payAsYouGoText")}</p>
        </div>
      </section>

      <section aria-labelledby="compare" className="mt-10">
        <h2 id="compare" className="text-xl font-semibold">
          {t("pro.compareTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("pro.alwaysFree")}</p>
        <div className="mt-4 overflow-x-auto rounded-2xl border" tabIndex={0} role="group" aria-labelledby="compare">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="p-3 text-start font-semibold">
                  {t("pro.feature")}
                </th>
                {tiers.map((tier) => (
                  <th key={tier} scope="col" className="p-3 text-center font-semibold">
                    {t(`pro.tiers.${tier}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {ROWS.map((row) => (
                <tr key={row}>
                  <th scope="row" className="p-3 text-start font-normal">
                    {t(`pro.rows.${row}`)}
                    {row === "freeBatchRevoke" && (
                      <span className="ms-2 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        {t("pro.soon")}
                      </span>
                    )}
                  </th>
                  {tiers.map((tier) => (
                    <td key={tier} className="p-3 text-center">
                      {cell(tier, row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="buy" className="mt-10">
        <h2 id="buy" className="text-xl font-semibold">
          {t("pro.buyTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("pro.buyIntro", { chains: chainNames })}</p>
        <div className="mt-4">
          <ProCheckout
            strings={t.raw("pro.checkout") as CheckoutStrings}
            locale={locale}
            treasury={TREASURY_ADDRESS}
            options={payOptions.map((o) => ({
              chain: o.chain,
              coin: o.coin,
              symbol: o.symbol,
              chainName: t(`chains.${o.chain}`),
              explorer: getChain(o.chain)?.explorer.url ?? "",
            }))}
            prices={{
              "pro-month": PRODUCTS["pro-month"].cents,
              "pro-year": PRODUCTS["pro-year"].cents,
              "scan-credits": PRODUCTS["scan-credits"].cents,
            }}
          />
        </div>
      </section>

      <section aria-labelledby="faq" className="mt-10">
        <h2 id="faq" className="text-xl font-semibold">
          {t("pro.faqTitle")}
        </h2>
        <dl className="mt-4 flex flex-col gap-4">
          {(t.raw("pro.faq") as { q: string; a: string }[]).map((item) => (
            <div key={item.q} className="rounded-2xl border bg-card p-4">
              <dt className="font-semibold">{item.q}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
