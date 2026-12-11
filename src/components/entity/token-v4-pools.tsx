import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Layers } from "lucide-react";
import { ProNote } from "@/components/plans/plan-gate";
import type { Locale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { formatPrice, formatUsd } from "@/lib/format/money";
import { localePath } from "@/lib/routes";
import { MAX_V4_POOLS, type V4PoolFact, type V4Pools, feePercent } from "@/lib/security/v4-pools";
import { cachedV4Pools } from "@/server/services/lookups";

const K = "entity.v4Pools";

/**
 * Token page, Market tab (Phase 3 step 7, F-105): the token's Uniswap v4 pools. Hook-free pools paired with a
 * stablecoin or the chain's coin show their price and tested depth; pools with hooks are labelled (custom code runs on
 * every trade) and never priced. Visitors see 3 pools, free accounts 5, Pro 10; pools with hooks come right after the priced ones,
 * so a free list still shows them.
 */
export async function V4PoolsCard({
  chainKey,
  address,
  locale,
  shown,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
  /** Pools the plan lists (`morePools` limit). */
  shown: number;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.v4Pools.title", values);
  const data: V4Pools | null | undefined = await cachedV4Pools(chainKey, address).catch(() => undefined);
  // No v4 on this chain: nothing to show.
  if (data === null) return null;
  const rows = data ? data.pools.slice(0, shown) : [];
  const hidden = data ? data.pools.length - rows.length : 0;
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 4 });

  const fee = (p: V4PoolFact) => {
    const value = feePercent(p.fee);
    return value === null ? k("feeDynamic") : k("fee", { fee: percent.format(value / 100) });
  };
  const status = (p: V4PoolFact) => {
    switch (p.status) {
      case "priced":
        return (
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-semibold tabular-nums">{formatPrice(p.priceUsd!, locale)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {k("depth", { usd: formatUsd(p.depthUsd ?? 0, locale) })}
            </span>
          </span>
        );
      case "hooks":
        return <span className="text-xs text-muted-foreground">{k("hooksNote")}</span>;
      case "thin":
        return <span className="text-xs text-muted-foreground">{k("thin")}</span>;
      case "untested":
        return <span className="text-xs text-muted-foreground">{k("untested")}</span>;
      default:
        return <span className="text-xs text-muted-foreground">{k("otherPair")}</span>;
    }
  };

  return (
    <section aria-labelledby="sec-v4-pools" data-testid="v4-pools" className="rounded-2xl border bg-card p-4 sm:p-5">
      <div className="mb-1 flex items-center gap-2">
        <Layers className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-v4-pools" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.verifiedTip")}
          className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
        >
          {t("entity.tokenSecurity.class.verified")}
        </span>
      </div>
      {!data ? (
        <p className="text-sm text-muted-foreground">{k("unavailable")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{data.recentSearched ? k("intro") : k("introStandard")}</p>
          {rows.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{k("none")}</p>
          ) : (
            <ol className="mt-2 divide-y">
              {rows.map((p) => (
                <li
                  key={p.id}
                  data-testid="v4-pool-row"
                  data-status={p.status}
                  className="flex flex-col gap-1 py-2.5 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-semibold">{k("pair", { symbol: p.paired.symbol })}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{fee(p)}</span>
                    {p.hooks && (
                      <span
                        data-testid="v4-pool-hooks"
                        title={k("hooksNote")}
                        className="rounded-full border border-high/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-high"
                      >
                        {k("hooks")}
                      </span>
                    )}
                  </div>
                  {status(p)}
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {p.paired.address && (
                      <Link
                        href={localePath(locale, `/token/${data.chain}/${p.paired.address}`)}
                        prefetch={false}
                        className="technical text-primary hover:underline"
                        dir="ltr"
                        title={p.paired.address}
                      >
                        {shortenId(p.paired.address)}
                      </Link>
                    )}
                    {p.hooks && (
                      <span className="flex flex-wrap items-center gap-x-1.5">
                        <span>{k("hooksContract")}</span>
                        <Link
                          href={localePath(locale, `/address/${p.hooks}`)}
                          prefetch={false}
                          className="technical text-primary hover:underline"
                          dir="ltr"
                          title={p.hooks}
                        >
                          {shortenId(p.hooks)}
                        </Link>
                      </span>
                    )}
                    <span className="technical" dir="ltr" title={p.id}>
                      {k("poolId", { id: shortenId(p.id) })}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{k("note")}</p>
          {hidden > 0 && (
            <ProNote locale={locale} text={k("pro", { count: hidden, pro: MAX_V4_POOLS })} compact className="mt-3" />
          )}
        </>
      )}
    </section>
  );
}
