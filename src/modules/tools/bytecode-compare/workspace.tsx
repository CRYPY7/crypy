import "server-only";
import { getTranslations } from "next-intl/server";
import { liveChains } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import type { CommonStrings } from "../shared/ui";
import { BytecodeCompare, type BytecodeStrings } from "./widget";

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations("utilities");
  const names = await getTranslations("chains");
  return (
    <BytecodeCompare
      chains={liveChains.map((c) => ({ key: c.key, name: names(c.key as "bsc") }))}
      strings={t.raw("bytecodeCompare") as BytecodeStrings}
      common={t.raw("common") as CommonStrings}
      locale={locale}
    />
  );
}
