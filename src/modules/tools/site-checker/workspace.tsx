import "server-only";
import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/locales";
import type { CommonStrings } from "../shared/ui";
import { SiteChecker, type SiteCheckerStrings } from "./widget";

export async function Workspace({ locale }: { locale: Locale }) {
  const t = await getTranslations("utilities");
  return (
    <SiteChecker
      strings={t.raw("siteChecker") as SiteCheckerStrings}
      common={t.raw("common") as CommonStrings}
      locale={locale}
    />
  );
}
