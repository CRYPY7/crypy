import "server-only";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import type { MarketView } from "@/lib/plans/plans";
import { TokenMarket, type TokenMarketStrings } from "./token-market";

/** Market tab (M5.5 Stage 1): strings from the server; data, chart and refreshes in the browser. */
export async function TokenMarketSection({
  chainKey,
  address,
  locale,
  view = "full",
}: {
  chainKey: string;
  address: string;
  locale: Locale;
  view?: MarketView;
}) {
  const t = await getTranslations();
  return (
    <TokenMarket
      s={t.raw("entity.tokenMarket") as TokenMarketStrings}
      chain={chainKey}
      chainName={t(`chains.${chainKey}`)}
      address={address}
      locale={locale}
      securityHref={localePath(locale, `/token/${chainKey}/${address}`)}
      addressHref={localePath(locale, "/address/")}
      txHref={localePath(locale, "/tx/")}
      view={view}
      pro={{
        title: t("plans.gate.lockTitle"),
        heading: t("plans.gate.lockMarketHeading"),
        badge: t("plans.gate.proTag"),
        text: t(view === "price" ? "plans.gate.marketPrice" : "plans.gate.marketLiquidity"),
        link: t("plans.gate.seePro"),
        href: localePath(locale, "/pro"),
      }}
    />
  );
}
