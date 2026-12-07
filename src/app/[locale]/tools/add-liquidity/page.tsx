import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ToolPage, toolMetadata } from "@/components/tools/tool-page";
import { lockFor } from "@/config/token-creator";
import { getTool } from "@/config/tools";
import { isLocale } from "@/i18n/locales";
import { localePath } from "@/lib/routes";
import { liquidityDexes } from "@/lib/token-creator/onchain";
import type { LiquidityChain } from "@/modules/tools/add-liquidity/panel";
import { AddLiquidityStandalone } from "@/modules/tools/add-liquidity/standalone";
import type { AddLiquidityStrings } from "@/modules/tools/add-liquidity/strings";
import { tcChain, tcChainKeys, tcChainName, testnetsOn } from "@/server/token-creator/networks";

const ID = "add-liquidity";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  return isLocale(locale) ? toolMetadata(ID, locale) : {};
}

/**
 * Add liquidity (TC-3): the panel adds to a v2 pool through the exchange's own router, from the person's wallet. It
 * opens with the Token Creator; until then it is offered only where the test networks are switched on, for trials.
 * Nothing on this page calls CRYPY's data providers: the pool is read in the browser through the wallet's network.
 */
export default async function Page() {
  const locale = await localeParam();
  const tool = getTool(ID);
  if (!tool || !isLocale(locale)) notFound();
  const t = await getTranslations();
  const live = tool.status === "live" || tool.status === "beta";
  const chains: LiquidityChain[] = tcChainKeys()
    .filter((key) => liquidityDexes(key).length > 0)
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
  const lockChain = chains.find((c) => lockFor(c.key));
  const panel =
    chains.length > 0 && (live || testnetsOn()) ? (
      <Suspense fallback={null}>
        <AddLiquidityStandalone
          chains={chains}
          strings={t.raw("tools.add-liquidity.panel") as AddLiquidityStrings}
          locale={locale}
          lockBase={lockChain ? localePath(locale, "/token-lock/new") : null}
        />
      </Suspense>
    ) : null;
  return <ToolPage tool={tool} locale={locale} extra={panel} />;
}
