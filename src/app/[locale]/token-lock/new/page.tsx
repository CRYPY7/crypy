import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { getChain } from "@/config/chains";
import { TOKEN_CREATOR_CHAINS, TOKEN_CREATOR_FEES, lockFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { LockChips } from "@/modules/tools/token-lock/chips";
import { CreateLock, type LockChainOption } from "@/modules/tools/token-lock/create-lock";
import { todayUtc } from "@/modules/tools/token-lock/format";
import type { LockChipStrings, LockCreateStrings } from "@/modules/tools/token-lock/strings";
import { pageAccess } from "@/server/page-guard";
import { factoryState } from "@/server/token-creator/factories";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-lock.create");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * Lock tokens (approved design "Lock — create a lock"): four numbered sections and a sticky summary with the two wallet
 * steps. The browser builds the exact transactions to the configured lock contract (an approval for exactly the amount,
 * then createLock), tests them with read-only calls, and only then asks the wallet to confirm.
 */
export default function CreateLockPage() {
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

  const chains: LockChainOption[] = await Promise.all(
    TOKEN_CREATOR_CHAINS.map(async (key) => {
      const chain = getChain(key)!;
      const configured = lockFor(key) !== null;
      // An unreadable lock contract shows "couldn't be read" and keeps the lock button off; the page still works.
      const state = configured ? await factoryState(key, "lock").catch(() => null) : null;
      return {
        key,
        name: t(`chains.${key}`),
        symbol: chain.nativeSymbol,
        evmChainId: chain.evmChainId,
        configured,
        fee: state?.fee ?? null,
        paused: state?.paused ?? false,
        approved: TOKEN_CREATOR_FEES[key]?.lock ?? "",
      };
    }),
  );

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: t("tools.token-lock.name"), href: toolPath(locale, "token-lock") },
          { label: t("tools.token-lock.create.title") },
        ]}
      />
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">{t("tools.token-lock.create.title")}</h1>
        <p className="text-muted-foreground">{t("tools.token-lock.create.intro")}</p>
        <LockChips strings={t.raw("tools.token-lock.chips") as LockChipStrings} />
      </header>
      <CreateLock
        chains={chains}
        strings={t.raw("tools.token-lock.create") as LockCreateStrings}
        locale={locale}
        today={todayUtc()}
        links={{
          pro: localePath(locale, "/pro"),
          lockBase: localePath(locale, "/token-lock"),
          tokenBase: localePath(locale, "/token"),
          mine: localePath(locale, "/token-lock/mine"),
        }}
      />
    </div>
  );
}
