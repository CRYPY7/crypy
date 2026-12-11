import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Waves } from "lucide-react";
import { ProNote } from "@/components/plans/plan-gate";
import type { Locale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { formatPrice, formatUsd } from "@/lib/format/money";
import { localePath } from "@/lib/routes";
import { type CurvePoolFact, type CurvePools, MAX_CURVE_POOLS } from "@/lib/security/curve-pools";
import { cachedCurvePools } from "@/server/services/lookups";

const K = "entity.curvePools";

/**
 * Token page, Market tab (Phase 3 step 8, F-105): the token's Curve pools against the chain's stablecoins, wrapped
 * coin or coin, from Curve's own registry, each with its price and tested depth. Shown only when Curve lists pools
 * for the token. Visitors see 3 pools, free accounts 5, Pro 10 (`morePools` limit).
 */
export async function CurvePoolsCard({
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
    t(`${K}.${key}` as "entity.curvePools.title", values);
  const data: CurvePools | null | undefined = await cachedCurvePools(chainKey, address).catch(() => undefined);
  // No Curve on this network, or no Curve pool for this token: nothing to show.
  if (data === null || (data && data.pools.length === 0)) return null;
  const rows = data ? data.pools.slice(0, shown) : [];
  const hidden = data ? data.pools.length - rows.length : 0;

  const status = (p: CurvePoolFact) =>
    p.status === "priced" ? (
      <span className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold tabular-nums">{formatPrice(p.priceUsd!, locale)}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {k("depth", { usd: formatUsd(p.depthUsd ?? 0, locale) })}
        </span>
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">{k(p.status === "no-trade" ? "noTrade" : p.status)}</span>
    );

  return (
    <section
      aria-labelledby="sec-curve-pools"
      data-testid="curve-pools"
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-1 flex items-center gap-2">
        <Waves className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-curve-pools" className="font-sans text-base font-semibold">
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
          <p className="text-sm text-muted-foreground">{k("intro")}</p>
          <ol className="mt-2 divide-y">
            {rows.map((p) => (
              <li
                key={`${p.pool}-${p.paired.address ?? "coin"}`}
                data-testid="curve-pool-row"
                data-status={p.status}
                className="flex flex-col gap-1 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{k("pair", { symbol: p.paired.symbol })}</span>
                  <bdi className="text-xs text-muted-foreground">{p.name || k("unnamed")}</bdi>
                </div>
                {status(p)}
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="flex flex-wrap items-center gap-x-1.5">
                    <span>{k("poolContract")}</span>
                    <Link
                      href={localePath(locale, `/address/${p.pool}`)}
                      prefetch={false}
                      className="technical text-primary hover:underline"
                      dir="ltr"
                      title={p.pool}
                    >
                      {shortenId(p.pool)}
                    </Link>
                  </span>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">{k("note")}</p>
          {hidden > 0 && (
            <ProNote
              locale={locale}
              text={k("pro", { count: hidden, pro: MAX_CURVE_POOLS })}
              compact
              className="mt-3"
            />
          )}
        </>
      )}
    </section>
  );
}
