import "server-only";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { v2Exchanges, wrappedCoin } from "@/lib/pools/v2-exchanges";
import { POOL_LOOKUP_CHAINS } from "@/server/pool-lookup/service";
import { PoolLookup, type PoolLookupStrings } from "./widget";

/** Example: USDT on BNB Chain, against WBNB (pools on PancakeSwap v2). */
const EXAMPLE = { chain: "bsc", a: "0x55d398326f99059fF775485246999027B3197955" };

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  return (
    <PoolLookup
      strings={t.raw("utilities.poolLookup") as PoolLookupStrings}
      chains={POOL_LOOKUP_CHAINS.map((key) => ({
        key,
        name: t(`chains.${key}`),
        wrapped: wrappedCoin(key)?.symbol ?? "",
        exchanges: v2Exchanges(key).map((e) => e.name),
      }))}
      locale={locale}
      example={EXAMPLE}
    />
  );
}
