import "server-only";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import type { CommonStrings } from "../shared/ui";
import { VestingCalculator, type VestingStrings } from "./widget";

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations("utilities");
  return (
    <VestingCalculator
      strings={t.raw("vestingCalculator") as VestingStrings}
      common={t.raw("common") as CommonStrings}
      locale={locale}
      lockHref={localePath(locale, "/tools/token-lock")}
    />
  );
}
