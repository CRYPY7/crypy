import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EntitySkeleton } from "@/components/entity/entity-parts";
import { TokenContent } from "@/components/entity/token-page";
import { getChain } from "@/config/chains";
import { cachedTokenLookup } from "@/server/services/lookups";

type Props = PageProps<"/[locale]/token/[chain]/[address]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chain: chainKey, address } = await params;
  const chain = getChain(chainKey);
  const t = await getTranslations();
  const lookup = chain ? await cachedTokenLookup(chain.key, address).catch(() => null) : null;
  const symbol = lookup?.token?.symbol || t("entity.token.unnamed");
  // Token pages become indexable for curated tokens in M5; until then none are indexed.
  return {
    title: t("entity.token.metaTitle", { symbol, chain: chain ? t(`chains.${chain.key}`) : chainKey }),
    robots: { index: false, follow: false },
  };
}

export default function TokenPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<EntitySkeleton />}>
        <TokenContent params={params} tab="security" />
      </Suspense>
    </div>
  );
}
