import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { TOKEN_CREATOR_FEES, type TokenKind, factoryFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { type ChainOption, CreateFlow } from "@/modules/tools/token-creator/create-flow";
import type { CreateStrings } from "@/modules/tools/token-creator/strings";
import { pageAccess } from "@/server/page-guard";
import { factoryState } from "@/server/token-creator/factories";
import { tcChain, tcChainKeys, tcChainName, testnetsOn } from "@/server/token-creator/networks";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-creator.create");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * Create a token: three steps with a live preview and the fee read from the factory. The browser builds the exact
 * transaction to the configured factory, tests it with a read-only call, and only then asks the wallet to confirm.
 */
export default function CreateTokenPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <CreateContent />
      </Suspense>
    </div>
  );
}

async function CreateContent() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const access = await pageAccess();
  if (access !== "ok")
    return <Notice tone="warning">{t(access === "crawler" ? "entity.crawler" : "entity.rateLimited")}</Notice>;

  const chains: ChainOption[] = await Promise.all(
    // Mainnets, then the test networks when the server switched them on (TOKEN_CREATOR_TESTNETS=on).
    tcChainKeys().map(async (key) => {
      const chain = tcChain(key)!;
      const kind = async (k: TokenKind) => {
        const configured = factoryFor(key, k) !== null;
        // An unreadable factory shows "couldn't be read" and keeps the create button off; the page still works.
        const state = configured ? await factoryState(key, k).catch(() => null) : null;
        return { configured, fee: state?.fee ?? null, paused: state?.paused ?? false };
      };
      const [standard, tax] = await Promise.all([kind("standard"), kind("tax")]);
      const fees = TOKEN_CREATOR_FEES[key];
      return {
        key,
        name: tcChainName(t as (key: string) => string, key),
        symbol: chain.nativeSymbol,
        evmChainId: chain.evmChainId,
        kinds: { standard, tax },
        approved: { standard: fees?.standard ?? "", tax: fees?.tax ?? "" },
      };
    }),
  );

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("tools.token-creator.name"), href: toolPath(locale, "token-creator") },
          { label: t("tools.token-creator.create.title") },
        ]}
      />
      <header>
        <h1 className="text-3xl font-bold">{t("tools.token-creator.create.title")}</h1>
        <p className="mt-2 text-muted-foreground">{t("tools.token-creator.create.intro")}</p>
      </header>
      {testnetsOn() && <Notice tone="warning">{t("tools.token-creator.testnets.notice")}</Notice>}
      <CreateFlow
        chains={chains}
        strings={t.raw("tools.token-creator.create") as CreateStrings}
        locale={locale}
        links={{ pro: localePath(locale, "/pro"), doneBase: localePath(locale, "/token-creator/done") }}
      />
    </div>
  );
}
