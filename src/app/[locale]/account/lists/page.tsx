import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import type { ScanListStrings } from "@/components/scan-lists/api";
import { ScanListsManager } from "@/components/scan-lists/lists-manager";
import { listChains } from "@/components/scan-lists/page-data";
import { isLocale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";

/** Saved lists (Bulk scan Pro, X-28). Private: noindex, disallowed in robots.txt (under /account). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("scanLists");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function SavedListsPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("account.title"), href: localePath(locale, "/account") },
          { label: t("scanLists.title") },
        ]}
      />
      <header className="mt-4 mb-8">
        <h1 className="text-3xl font-bold">{t("scanLists.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("scanLists.intro")}</p>
      </header>
      <ScanListsManager
        s={t.raw("scanLists") as ScanListStrings}
        locale={locale}
        chains={await listChains()}
        scannerHref={localePath(locale, "/tools/batch-balance")}
        proHref={localePath(locale, "/pro")}
        listsHref={localePath(locale, "/account/lists")}
      />
    </div>
  );
}
