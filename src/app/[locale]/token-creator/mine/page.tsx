import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { TOKEN_CREATOR_CHAINS } from "@/config/token-creator";
import { getTool } from "@/config/tools";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { MyTokens } from "@/modules/tools/token-creator/my-tokens";
import type { MineStrings } from "@/modules/tools/token-creator/strings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-creator.mine");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** "My tokens": the list is loaded in the browser for the connected wallet (the page itself makes no requests). */
export default async function MyTokensPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const live = getTool("token-creator")?.status !== "soon";
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("tools.token-creator.name"), href: toolPath(locale, "token-creator") },
          { label: t("tools.token-creator.mine.title") },
        ]}
      />
      <header className="mt-4 mb-6">
        <h1 className="text-3xl font-bold">{t("tools.token-creator.mine.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("tools.token-creator.mine.intro")}</p>
      </header>
      <MyTokens
        strings={t.raw("tools.token-creator.mine") as MineStrings}
        chainNames={Object.fromEntries(TOKEN_CREATOR_CHAINS.map((key) => [key, t(`chains.${key}`)]))}
        locale={locale}
        links={{
          create: live ? localePath(locale, "/token-creator/new") : null,
          doneBase: localePath(locale, "/token-creator/done"),
        }}
      />
    </div>
  );
}
