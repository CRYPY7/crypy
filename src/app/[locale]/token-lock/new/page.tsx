import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Lock } from "lucide-react";
import { isAddress } from "viem";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { EntitySkeleton, Notice } from "@/components/entity/entity-parts";
import { TOKEN_CREATOR_FEES, type TcChainKey, lockFor } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { LockChips } from "@/modules/tools/token-lock/chips";
import { CreateLock, type LockChainOption } from "@/modules/tools/token-lock/create-lock";
import type { NetworkHelpStrings } from "@/modules/tools/token-creator/network-helper";
import { todayUtc } from "@/modules/tools/token-lock/format";
import type { LockChipStrings, LockCreateStrings } from "@/modules/tools/token-lock/strings";
import type { TrustStrings } from "@/modules/tools/token-creator/strings";
import { SecuritySection, TestnetBar, ToolHero, TrustStrip } from "@/modules/tools/token-creator/trust";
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
import { transparencyFacts } from "@/server/token-creator/transparency";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-lock.create");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * Lock tokens (approved design "Lock — create a lock"): four numbered sections and a sticky summary with the two wallet
 * steps. The browser builds the exact transactions to the configured lock contract (an approval for exactly the amount,
 * then createLock), tests them with read-only calls, and only then asks the wallet to confirm.
 */
type Props = PageProps<"/[locale]/token-lock/new">;

export default function CreateLockPage({ searchParams }: Props) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <CreateContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CreateContent({ searchParams }: Pick<Props, "searchParams">) {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const access = await pageAccess();
  if (access !== "ok")
    return <Notice tone="warning">{t(access === "crawler" ? "entity.crawler" : "entity.rateLimited")}</Notice>;

  const chains: LockChainOption[] = await Promise.all(
    // Mainnets, then the test networks when the server switched them on (TOKEN_CREATOR_TESTNETS=on).
    tcChainKeys().map(async (key) => {
      const chain = tcChain(key)!;
      const configured = lockFor(key) !== null;
      // An unreadable lock contract shows "couldn't be read" and keeps the lock button off; the page still works.
      const state = configured ? await factoryState(key, "lock").catch(() => null) : null;
      return {
        key,
        name: tcChainName(t as (key: string) => string, key),
        shortName: chain.testnet
          ? t(`tools.token-creator.testnets.short.${key}`)
          : tcChainName(t as (key: string) => string, key),
        icon: tcChainIcon(key),
        testnet: Boolean(chain.testnet),
        symbol: chain.nativeSymbol,
        evmChainId: chain.evmChainId,
        configured,
        fee: state?.fee ?? null,
        paused: state?.paused ?? false,
        approved: TOKEN_CREATOR_FEES[key]?.lock ?? "",
        testnetExplorer: chain.testnet ? chain.explorer.url : null,
      };
    }),
  );

  // A link may name the network and token to lock (the Token Creator result page does); anything else is ignored.
  const query = await searchParams;
  const qChain = typeof query.chain === "string" ? query.chain : "";
  const qToken = typeof query.token === "string" ? query.token : "";
  // An amount from a link is a plain decimal ("12.5"); it only fills the field, which is checked like typed input.
  const qAmount = typeof query.amount === "string" && /^\d{1,40}(\.\d{1,36})?$/.test(query.amount) ? query.amount : "";
  const prefill =
    chains.some((c) => c.key === qChain) && isAddress(qToken, { strict: false })
      ? { chain: qChain as TcChainKey, token: qToken, amount: qAmount }
      : null;

  const facts = await transparencyFacts(["lock", "timelock"]);
  const trust = t.raw("tools.token-creator.trust") as TrustStrings;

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
      <div className="flex flex-col gap-3">
        <ToolHero
          icon={<Lock className="size-6" />}
          title={t("tools.token-lock.create.title")}
          intro={t("tools.token-lock.create.intro")}
        />
        <LockChips strings={t.raw("tools.token-lock.chips") as LockChipStrings} />
      </div>
      <TrustStrip facts={facts} s={trust} variant="lock" />
      <CreateLock
        chains={chains}
        strings={t.raw("tools.token-lock.create") as LockCreateStrings}
        locale={locale}
        today={todayUtc()}
        prefill={prefill}
        networkHelp={t.raw("tools.token-creator.networkHelp") as NetworkHelpStrings}
        // Shown by the form only while a test network is picked.
        testnetBar={
          testnetsOn() ? (
            <TestnetBar tag={t("tools.token-creator.testnets.tag")} text={t("tools.token-creator.testnets.notice")} />
          ) : null
        }
        networkTitles={{
          mainnets: t("tools.token-creator.create.details.mainnets"),
          testnets: t("tools.token-creator.create.details.testnets"),
          testnetTag: t("tools.token-creator.create.details.testnetTag"),
          soonTag: t("tools.token-creator.create.details.soonTag"),
        }}
        help={{
          moreInfo: t.raw("tools.token-lock.create.help.moreInfo") as string,
          example: t("tools.token-creator.help.example"),
          learnMore: t("tools.token-creator.help.learnMore"),
          guide: localePath(locale, "/token-creator/guide"),
        }}
        links={{
          pro: localePath(locale, "/pro"),
          lockBase: localePath(locale, "/token-lock"),
          tokenBase: localePath(locale, "/token"),
          mine: localePath(locale, "/token-lock/mine"),
          vesting: localePath(locale, "/tools/vesting-calculator"),
        }}
      />
      <SecuritySection
        facts={facts}
        s={trust}
        variant="lock"
        chainNames={tcChainNames(t as (key: string) => string)}
        chainIcons={tcChainIcons()}
      />
    </div>
  );
}
