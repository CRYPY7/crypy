import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { TOKEN_CREATOR_CHAINS } from "@/config/token-creator";
import { getTool } from "@/config/tools";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { type ListedLock, MyLocks } from "@/modules/tools/token-lock/my-locks";
import type { LockMineStrings } from "@/modules/tools/token-lock/strings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-lock.mine");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** "My locks": the list is loaded in the browser for the connected wallet (the page itself makes no requests). */
export default async function MyLocksPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const live = getTool("token-lock")?.status !== "soon";
  const statuses = ["locked", "unlocking", "unlocked", "closed"] as const;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("tools.token-lock.name"), href: toolPath(locale, "token-lock") },
          { label: t("tools.token-lock.mine.title") },
        ]}
      />
      <header className="mt-4 mb-8">
        <h1 className="text-3xl font-bold">{t("tools.token-lock.mine.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("tools.token-lock.mine.intro")}</p>
      </header>
      <MyLocks
        strings={t.raw("tools.token-lock.mine") as LockMineStrings}
        statusNames={
          Object.fromEntries(statuses.map((k) => [k, t(`tools.token-lock.view.status.${k}`)])) as Record<
            ListedLock["status"],
            string
          >
        }
        chainNames={Object.fromEntries(TOKEN_CREATOR_CHAINS.map((key) => [key, t(`chains.${key}`)]))}
        locale={locale}
        links={{
          create: live ? localePath(locale, "/token-lock/new") : null,
          lockBase: localePath(locale, "/token-lock"),
        }}
      />
    </div>
  );
}
