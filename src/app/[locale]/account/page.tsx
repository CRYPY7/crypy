import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { PlanUsage, type PlanUsageStrings } from "@/components/account/plan-usage";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { getChain } from "@/config/chains";
import { payOptions } from "@/config/payments";
import { isLocale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";

/** "Plan and usage" for signed-in people (owner request 2026-12-03). Private: noindex, disallowed in robots.txt. */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("account");
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function AccountPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const strings = t.raw("account.usage") as PlanUsageStrings;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[{ label: t("nav.home"), href: localePath(locale) }, { label: t("account.title") }]}
      />
      <header className="mt-4 mb-8">
        <h1 className="text-3xl font-bold">{t("account.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("account.intro")}</p>
        <a
          href={localePath(locale, "/account/lists")}
          className="mt-3 inline-block font-semibold text-primary underline"
          data-testid="account-lists-link"
        >
          {t("scanLists.title")}
        </a>
      </header>
      <PlanUsage
        s={strings}
        locale={locale}
        options={payOptions.map((o) => ({
          chain: o.chain,
          coin: o.coin,
          symbol: o.symbol,
          chainName: t(`chains.${o.chain}`),
          explorer: getChain(o.chain)?.explorer.url ?? "",
        }))}
      />
    </div>
  );
}
