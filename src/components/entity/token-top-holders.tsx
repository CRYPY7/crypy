import "server-only";
import { getTranslations } from "next-intl/server";
import { Users } from "lucide-react";
import { getChain } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import { localePath, toolPath } from "@/lib/routes";
import { TopHoldersClient, type TopHoldersStrings } from "./token-top-holders-client";

const K = "entity.tokenSecurity.topHolders";

/**
 * Token page, Security tab (F-065): the largest holders now, from CRYPY's own Holder Snapshot (the token's transfer
 * history on Alchemy, checked against the token). Started by a click; networks without that history say so.
 */
export async function TopHoldersCard({
  chainKey,
  address,
  locale,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
}) {
  const t = await getTranslations();
  const chain = getChain(chainKey);
  const available = !!chain && chain.family === "evm" && chain.status === "live" && !!chain.alchemyNetwork;
  const snapshot = t.raw("utilities.holderSnapshot") as {
    labels: TopHoldersStrings["labels"];
    types: TopHoldersStrings["types"];
    errors: TopHoldersStrings["errors"];
    whales: TopHoldersStrings["whales"];
  };
  const own = t.raw(K) as Omit<TopHoldersStrings, "labels" | "types" | "errors" | "whales"> & {
    title: string;
    unavailable: string;
  };

  return (
    <section
      aria-labelledby="sec-top-holders"
      data-testid="token-top-holders"
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <Users className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-top-holders" className="font-sans text-base font-semibold">
          {own.title}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.verifiedTip")}
          className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
        >
          {t("entity.tokenSecurity.class.verified")}
        </span>
      </div>
      {available ? (
        <TopHoldersClient
          s={{
            ...own,
            labels: snapshot.labels,
            types: snapshot.types,
            errors: snapshot.errors,
            whales: snapshot.whales,
          }}
          chain={chainKey}
          token={address}
          locale={locale}
          addressHref={localePath(locale, "/address/{address}")}
          fullHref={`${toolPath(locale, "holder-snapshot")}?chain=${chainKey}&token=${address}`}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{own.unavailable}</p>
      )}
    </section>
  );
}
