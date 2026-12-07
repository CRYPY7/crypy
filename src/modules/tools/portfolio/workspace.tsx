import "server-only";
import { getTranslations } from "next-intl/server";
import { liveChains } from "@/config/chains";
import { FREE_CHAINS } from "@/lib/plans/plans";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import type { PortfolioActivityStrings } from "./activity";
import type { PortfolioHistoryStrings } from "./history";
import type { RealizedStrings } from "./realized";
import type { BuyImportStrings } from "../shared/buy-file";
import { PortfolioTracker, type PortfolioStrings } from "./widget";

/** Server wrapper: translated strings and chain names. The portfolio itself lives in the visitor's browser. */
export async function PortfolioWorkspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const strings = t.raw("utilities.portfolio") as PortfolioStrings;
  const chainNames = Object.fromEntries(liveChains.map((c) => [c.key, t(`chains.${c.key}`)]));
  return (
    <PortfolioTracker
      strings={strings}
      locale={locale}
      chainNames={chainNames}
      extraNetworks={liveChains
        .filter((c) => c.capabilities.tokenBalances && !FREE_CHAINS.includes(c.key))
        .map((c) => c.key)}
      addressPrefix={`${localePath(locale, "/address")}/`}
      tokenPrefix={`${localePath(locale, "/token")}/`}
      txPrefix={`${localePath(locale, "/tx")}/`}
      activityStrings={t.raw("utilities.portfolioActivity") as PortfolioActivityStrings}
      historyStrings={t.raw("utilities.portfolioHistory") as PortfolioHistoryStrings}
      buyStrings={t.raw("utilities.buyImport") as BuyImportStrings}
      realizedStrings={t.raw("utilities.realizedPnl") as RealizedStrings}
      suspiciousStrings={t.raw("entity.suspicious") as Record<string, string>}
    />
  );
}
