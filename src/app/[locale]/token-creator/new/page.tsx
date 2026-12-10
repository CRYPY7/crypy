import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Coins } from "lucide-react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { EntitySkeleton } from "@/components/entity/entity-parts";
import { TOKEN_CREATOR_AUDITS, TOKEN_CREATOR_FEES, type TokenKind, factoryFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { type ChainOption, CreateFlow } from "@/modules/tools/token-creator/create-flow";
import type { NetworkHelpStrings } from "@/modules/tools/token-creator/network-helper";
import type { CreateStrings, HelpTexts, ScannerChecks, TrustStrings } from "@/modules/tools/token-creator/strings";
import { SecuritySection, TestnetBar, ToolHero, TrustStrip } from "@/modules/tools/token-creator/trust";
import { PageAccessNotice } from "@/components/entity/page-access-notice";
import { pageAccess } from "@/server/page-guard";
import { factoryState } from "@/server/token-creator/factories";
import {
  tcChain,
  tcChainIcon,
  tcChainIcons,
  tcChainKeys,
  tcChainName,
  tcChainNames,
  testnetsOn,
} from "@/server/token-creator/networks";
import { templatePowers } from "@/server/token-creator/scanner-view";
import { transparencyFacts } from "@/server/token-creator/transparency";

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
  if (access !== "ok") return <PageAccessNotice access={access} />;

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
        shortName: chain.testnet
          ? t(`tools.token-creator.testnets.short.${key}`)
          : tcChainName(t as (key: string) => string, key),
        icon: tcChainIcon(key),
        testnet: chain.testnet,
        symbol: chain.nativeSymbol,
        evmChainId: chain.evmChainId,
        kinds: { standard, tax },
        approved: { standard: fees?.standard ?? "", tax: fees?.tax ?? "" },
      };
    }),
  );

  const facts = await transparencyFacts(["standard", "tax", "lock", "timelock"]);
  const trust = t.raw("tools.token-creator.trust") as TrustStrings;
  const audited = TOKEN_CREATOR_AUDITS.length > 0;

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
      <ToolHero
        icon={<Coins className="size-6" />}
        title={t("tools.token-creator.create.title")}
        intro={t(audited ? "tools.token-creator.create.introAudited" : "tools.token-creator.create.intro")}
      />
      <TrustStrip facts={facts} s={trust} variant="create" />
      <CreateFlow
        chains={chains}
        strings={t.raw("tools.token-creator.create") as CreateStrings}
        locale={locale}
        links={{
          pro: localePath(locale, "/pro"),
          doneBase: localePath(locale, "/token-creator/done"),
          guide: localePath(locale, "/token-creator/guide"),
        }}
        help={t.raw("tools.token-creator.help") as HelpTexts}
        scanner={{ checks: t.raw("entity.tokenSecurity.checks") as ScannerChecks, powers: templatePowers() }}
        audited={audited}
        trustLine={trust.compact}
        sourceVerified={facts.sourcifyLink !== null}
        networkHelp={t.raw("tools.token-creator.networkHelp") as NetworkHelpStrings}
        // Shown by the form only while a test network is picked.
        testnetBar={
          testnetsOn() ? (
            <TestnetBar tag={t("tools.token-creator.testnets.tag")} text={t("tools.token-creator.testnets.notice")} />
          ) : null
        }
      />
      <SecuritySection
        facts={facts}
        s={trust}
        variant="create"
        chainNames={tcChainNames(t as (key: string) => string)}
        chainIcons={tcChainIcons()}
      />
    </div>
  );
}
