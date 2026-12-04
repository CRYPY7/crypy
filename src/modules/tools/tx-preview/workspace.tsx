import "server-only";
import { getTranslations } from "next-intl/server";
import { liveChains } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import type { CommonStrings } from "../shared/ui";
import { TxPreviewWidget, type TxPreviewStrings } from "./widget";

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations();
  return (
    <TxPreviewWidget
      strings={t.raw("utilities.txPreview") as TxPreviewStrings}
      common={t.raw("utilities.common") as CommonStrings}
      chains={liveChains
        .filter((c) => c.family === "evm" && c.capabilities.simulate)
        .map((c) => ({ key: c.key, name: t(`chains.${c.key}`), id: c.evmChainId }))}
      locale={locale}
    />
  );
}
