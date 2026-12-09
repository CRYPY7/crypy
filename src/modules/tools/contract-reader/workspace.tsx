import "server-only";
import { getTranslations } from "next-intl/server";
import { liveChains } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import { ContractReader, type ContractReaderStrings } from "./widget";

/** Example: USDC on Ethereum, a verified proxy (shows the implementation's functions). */
const EXAMPLE = { chain: "ethereum", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" };

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  return (
    <ContractReader
      strings={t.raw("utilities.contractReader") as ContractReaderStrings}
      chains={liveChains.map((c) => ({
        key: c.key,
        name: t(`chains.${c.key}`),
        id: c.evmChainId,
        explorer: c.explorer,
        native: { symbol: c.nativeSymbol, decimals: c.nativeDecimals },
      }))}
      locale={locale}
      example={EXAMPLE}
    />
  );
}
