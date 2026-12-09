import { resultPageMeta } from "@/lib/metadata";
import { locale } from "next/root-params";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EntitySkeleton } from "@/components/entity/entity-parts";
import { TokenContent } from "@/components/entity/token-page";
import { getChain } from "@/config/chains";
import { cachedTokenLookup } from "@/server/services/lookups";
import { isTronAddress } from "@/lib/chains/tron-address";
import { cachedTronToken } from "@/server/services/tron";

type Props = PageProps<"/[locale]/token/[chain]/[address]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { chain: chainKey, address } = await params;
  const chain = getChain(chainKey);
  const t = await getTranslations();
  const lookup = chain ? await cachedTokenLookup(chain.key, address).catch(() => null) : null;
  const tron = chainKey === "tron" && isTronAddress(address) ? await cachedTronToken(address).catch(() => null) : null;
  const symbol = (lookup?.token ?? tron?.token)?.symbol || t("entity.token.unnamed");
  // Token pages become indexable for curated tokens in M5; until then none are indexed.
  return {
    title: t("entity.token.metaTitle", {
      symbol,
      chain: chain || tron ? t(`chains.${chain?.key ?? "tron"}`) : chainKey,
    }),
    ...resultPageMeta(await locale(), `/token/${chainKey}/${address}`),
    // F-237: the security card is the link's preview image on X and Telegram.
    ...(chain && /^0x[0-9a-fA-F]{40}$/.test(address)
      ? {
          openGraph: { images: [`/api/v1/token/${chain.key}/${address}/card`] },
          twitter: { card: "summary_large_image" as const, images: [`/api/v1/token/${chain.key}/${address}/card`] },
        }
      : {}),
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
