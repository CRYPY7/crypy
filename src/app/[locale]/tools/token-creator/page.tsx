import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { ToolPage, toolMetadata } from "@/components/tools/tool-page";
import { getTool } from "@/config/tools";
import { isLocale } from "@/i18n/locales";
import { TokenCreatorLanding } from "@/modules/tools/token-creator/landing";

const ID = "token-creator";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  return isLocale(locale) ? toolMetadata(ID, locale) : {};
}

/** The landing page. The create, result and "My tokens" pages live under /token-creator/ (noindex). */
export default async function Page() {
  const locale = await localeParam();
  const tool = getTool(ID);
  if (!tool || !isLocale(locale)) notFound();
  return <ToolPage tool={tool} locale={locale} extra={<TokenCreatorLanding tool={tool} locale={locale} />} />;
}
