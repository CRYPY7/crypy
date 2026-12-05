import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { ToolPage, toolMetadata } from "@/components/tools/tool-page";
import { getTool } from "@/config/tools";
import { isLocale } from "@/i18n/locales";
import { TokenLockLanding } from "@/modules/tools/token-lock/landing";

const ID = "token-lock";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  return isLocale(locale) ? toolMetadata(ID, locale) : {};
}

/** The landing page. The lock form, lock pages and "My locks" live under /token-lock/ (noindex). */
export default async function Page() {
  const locale = await localeParam();
  const tool = getTool(ID);
  if (!tool || !isLocale(locale)) notFound();
  return <ToolPage tool={tool} locale={locale} extra={<TokenLockLanding tool={tool} locale={locale} />} />;
}
