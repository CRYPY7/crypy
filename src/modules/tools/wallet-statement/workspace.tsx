import "server-only";
import { getTranslations } from "next-intl/server";
import { getChain } from "@/config/chains";
import { payOptions } from "@/config/payments";
import type { Locale } from "@/i18n/locales";
import { numberFormat } from "@/lib/format/intl";
import { PRODUCTS } from "@/lib/plans/plans";
import { localePath } from "@/lib/routes";
import { STATEMENT_CHAINS } from "@/server/services/wallet-statement";
import type { WalletStatementStrings } from "@/lib/statement/strings";
import { type StatementChain, WalletStatementWidget } from "./widget";

export async function WalletStatementWorkspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  const usd = (cents: number) =>
    numberFormat(locale, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: cents % 100 ? 2 : 0,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  const chains = STATEMENT_CHAINS.flatMap((key): StatementChain[] => {
    const chain = getChain(key);
    if (!chain) return [];
    const stable = (coin: "usdt" | "usdc") => payOptions.find((o) => o.chain === key && o.coin === coin);
    return [
      {
        key,
        name: t(`chains.${key}`),
        symbol: chain.nativeSymbol,
        explorer: chain.explorer.url,
        tokens: (["usdt", "usdc"] as const).flatMap((coin) => {
          const option = stable(coin);
          if (!option?.token) return [];
          const { token: address, decimals } = option;
          return [{ symbol: coin.toUpperCase(), address, decimals, icon: `/coins/${coin}.svg` }];
        }),
      },
    ];
  }).reverse();
  return (
    <WalletStatementWidget
      s={t.raw("utilities.walletStatement") as WalletStatementStrings}
      common={{ copy: t("utilities.common.copy"), copied: t("utilities.common.copied") }}
      chains={chains}
      locale={locale}
      proHref={localePath(locale, "/pro")}
      prices={{ pro: usd(PRODUCTS["pro-month"].cents), single: usd(PRODUCTS.statement.cents) }}
    />
  );
}
