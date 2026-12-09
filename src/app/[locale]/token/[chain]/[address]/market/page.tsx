import { resultPageMeta } from "@/lib/metadata";
import { locale } from "next/root-params";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EntitySkeleton } from "@/components/entity/entity-parts";
import { TokenContent } from "@/components/entity/token-page";
import { getChain } from "@/config/chains";
import { cachedTokenLookup } from "@/server/services/lookups";

type Props = PageProps<"/[locale]/token/[chain]/[address]/market">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chain: chainKey, address } = await params;
  const chain = getChain(chainKey);
  const t = await getTranslations();
  const lookup = chain ? await cachedTokenLookup(chain.key, address).catch(() => null) : null;
  const symbol = lookup?.token?.symbol || t("entity.token.unnamed");
  return {
    title: t("entity.tokenMarket.metaTitle", { symbol, chain: chain ? t(`chains.${chain.key}`) : chainKey }),
    ...resultPageMeta(await locale(), `/token/${chainKey}/${address}/market`),
  };
}

export default function TokenMarketPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <TokenContent params={params} tab="market" />
      </Suspense>
    </div>
  );
}
