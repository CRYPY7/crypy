import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import type { ScanListStrings } from "@/components/scan-lists/api";
import { ScanListDetail } from "@/components/scan-lists/list-detail";
import { listChains } from "@/components/scan-lists/page-data";
import { isLocale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";

type Props = { params: Promise<{ id: string }> };

/** One saved list (Bulk scan Pro, X-28). Private: noindex, disallowed in robots.txt (under /account). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("scanLists");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

async function Detail({ params }: Props) {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const { id } = await params;
  const t = await getTranslations();
  return (
    <ScanListDetail
      s={t.raw("scanLists") as ScanListStrings}
      locale={locale}
      id={id}
      chains={await listChains()}
      listsHref={localePath(locale, "/account/lists")}
      scannerHref={localePath(locale, "/tools/batch-balance")}
      addressPathPrefix={`${localePath(locale, "/address")}/`}
      proHref={localePath(locale, "/pro")}
    />
  );
}

export default async function SavedListPage(props: Props) {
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
          { label: t("scanLists.title"), href: localePath(locale, "/account/lists") },
        ]}
      />
      <div className="mt-4">
        <Suspense fallback={<p className="text-muted-foreground">{t("scanLists.loading")}</p>}>
          <Detail {...props} />
        </Suspense>
      </div>
    </div>
  );
}
