import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ToolPage, toolMetadata } from "@/components/tools/tool-page";
import { lockFor } from "@/config/token-creator";
import { getTool } from "@/config/tools";
import { type Locale, isLocale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { liquidityDexes } from "@/lib/token-creator/onchain";
import type { LiquidityChain } from "@/modules/tools/add-liquidity/panel";
import { AddLiquidityStandalone } from "@/modules/tools/add-liquidity/standalone";
import type {
  AddLiquidityStrings,
  LiquidityTabStrings,
  PoolsStrings,
  RemoveLiquidityStrings,
} from "@/modules/tools/add-liquidity/strings";
import { TestnetBar } from "@/modules/tools/token-creator/trust";
import { tcChain, tcChainKeys, tcChainName, testnetsOn } from "@/server/token-creator/networks";

const ID = "add-liquidity";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  return isLocale(locale) ? toolMetadata(ID, locale) : {};
}

/**
 * Liquidity (TC-3): Add, Remove and My pools. The panels add to and remove from a v2 pool through the exchange's own
 * router, from the person's wallet; My pools reads positions through /api/v1/liquidity/positions. It
 * opens with the Token Creator; until then it is offered only where the test networks are switched on, for trials.
 * The pages read pools in the browser through the wallet's network; only My pools asks CRYPY's server (multicalls).
 */
export default async function Page() {
  const locale = await localeParam();
  const tool = getTool(ID);
  if (!tool || !isLocale(locale)) notFound();
  const live = tool.status === "live" || tool.status === "beta";
  return (
    <ToolPage
      tool={tool}
      locale={locale}
      extra={
        <Suspense fallback={null}>
          <Panel locale={locale} live={live} />
        </Suspense>
      }
    />
  );
}

/**
 * The working panel. Rendered per request: whether the test networks are on is the server's setting
 * (TOKEN_CREATOR_TESTNETS), which a page built elsewhere (GitHub's build) can't know in advance.
 */
async function Panel({ locale, live }: { locale: Locale; live: boolean }) {
  await connection();
  const t = await getTranslations();
  const chains: LiquidityChain[] = tcChainKeys()
    .filter((key) => liquidityDexes(key).length > 0)
    // Main networks once the Token Creator is live there; test networks when the server switched them on.
    .filter((key) => live || tcChain(key)?.testnet)
    .map((key) => {
      const chain = tcChain(key)!;
      return {
        key,
        name: tcChainName(t as (key: string) => string, key),
        evmChainId: chain.evmChainId,
        nativeSymbol: chain.nativeSymbol,
        testnet: Boolean(chain.testnet),
        explorer: chain.explorer.url,
      };
    });
  if (chains.length === 0 || !(live || testnetsOn())) return null;
  const lockChain = chains.find((c) => lockFor(c.key));
  return (
    <div className="flex flex-col gap-4">
      <AddLiquidityStandalone
        chains={chains}
        strings={t.raw("tools.add-liquidity.panel") as AddLiquidityStrings}
        remove={t.raw("tools.add-liquidity.remove") as RemoveLiquidityStrings}
        pools={t.raw("tools.add-liquidity.pools") as PoolsStrings}
        tabs={t.raw("tools.add-liquidity.tabs") as LiquidityTabStrings}
        locale={locale}
        lockBase={lockChain ? localePath(locale, "/token-lock/new") : null}
        locksUrl={lockChain ? localePath(locale, "/token-lock/mine") : null}
        testnetBar={
          chains.some((c) => c.testnet) ? (
            <TestnetBar tag={t("tools.token-creator.testnets.tag")} text={t("tools.token-creator.testnets.notice")} />
          ) : null
        }
      />
    </div>
  );
}
