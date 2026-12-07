import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeftRight } from "lucide-react";
import { ProNote } from "@/components/plans/plan-gate";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import {
  FREE_LARGE_TRANSFERS,
  LARGE_TRANSFER_PAGE,
  MAX_LARGE_TRANSFERS,
  type LargeTransfers,
  largeTransferPages,
  usdValue,
} from "@/lib/security/large-transfers";
import { shareOfSupply } from "@/lib/security/mints";
import { cachedLargeTransfers, cachedTokenQuotes } from "@/server/services/lookups";

const K = "entity.largeTransfers";

/**
 * Token page, Market tab (F-125): the largest of the token's newest transfers, as a share of supply and in US dollars
 * at today's price, with who sent and received them (labels from CRYPY's own lists; unknown wallets stay unknown).
 * Free plans: the 5 largest of the newest 1,000; Pro: the 20 largest of the newest 3,000.
 */
export async function LargeTransfersCard({
  chainKey,
  address,
  locale,
  supply,
  decimals,
  symbol,
  shown,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
  supply: string;
  decimals: number;
  symbol: string;
  /** Rows the plan shows (`largeTransfers` limit). */
  shown: number;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.largeTransfers.title", values);
  const pages = largeTransferPages(shown);
  const data: LargeTransfers | null | undefined = await cachedLargeTransfers(chainKey, address, pages).catch(
    () => undefined,
  );
  if (data === null) return null;
  const quotes = data ? await cachedTokenQuotes(chainKey, address.toLowerCase()).catch(() => null) : null;
  const price = quotes?.[address.toLowerCase()]?.usd ?? null;
  const number = new Intl.NumberFormat(locale);
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const pct = (amount: string) => {
    const share = shareOfSupply(BigInt(amount), supply);
    return share === null
      ? null
      : new Intl.NumberFormat(
          locale,
          share < 0.01
            ? { style: "percent", maximumSignificantDigits: 2 }
            : { style: "percent", maximumFractionDigits: 2 },
        ).format(share);
  };
  const date = (seconds: number | null) =>
    seconds === null
      ? k("dateUnknown")
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
          new Date(seconds * 1000),
        );
  const labels = t.raw("utilities.holderSnapshot.labels") as Record<string, string>;
  const rows = data ? data.transfers.slice(0, shown) : [];
  const more = shown <= FREE_LARGE_TRANSFERS;

  const party = (who: string, side: "from" | "to") => {
    const label = data?.labels[who];
    return (
      <span className="flex flex-wrap items-center gap-x-1.5">
        <span className="text-muted-foreground">{k(side)}</span>
        <Link
          href={localePath(locale, `/address/${who}`)}
          prefetch={false}
          className="technical text-primary hover:underline"
          dir="ltr"
          title={who}
        >
          {shortenId(who)}
        </Link>
        <span className="rounded-full bg-muted px-2 py-0.5" data-testid="large-transfer-label">
          {label ? [labels[label.label], label.name].filter(Boolean).join(": ") : k("unknown")}
        </span>
      </span>
    );
  };

  return (
    <section
      aria-labelledby="sec-large-transfers"
      data-testid="large-transfers"
      data-coverage={data?.coverage ?? "error"}
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-1 flex items-center gap-2">
        <ArrowLeftRight className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-large-transfers" className="font-sans text-base font-semibold">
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
          <p className="text-sm text-muted-foreground">
            {data.coverage === "recent"
              ? k("introRecent", { blocks: number.format(data.recentBlocks ?? 0), count: number.format(data.scanned) })
              : k("intro", { count: number.format(data.scanned) })}
          </p>
          {rows.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{k("none")}</p>
          ) : (
            <ol className="mt-2 divide-y">
              {rows.map((r) => {
                const share = pct(r.amount);
                const value = usdValue(r.amount, decimals, price);
                return (
                  <li
                    key={`${r.tx}-${r.from}-${r.to}-${r.amount}`}
                    data-testid="large-transfer-row"
                    className="flex flex-col gap-1 py-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-semibold tabular-nums">
                        {formatAmount(r.amount, decimals, locale, 2)} <bdi>{symbol}</bdi>
                      </span>
                      {share && (
                        <span className="text-xs text-muted-foreground tabular-nums">{k("share", { share })}</span>
                      )}
                      {value !== null && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {k("usd", { usd: usd.format(value) })}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 text-xs sm:flex-row sm:flex-wrap sm:gap-x-4">
                      {party(r.from, "from")}
                      {party(r.to, "to")}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span className="tabular-nums">{date(r.time)}</span>
                      <Link
                        href={localePath(locale, `/tx/${r.tx}?chain=${data.chain}`)}
                        prefetch={false}
                        className="font-medium text-primary hover:underline"
                      >
                        {k("tx")}
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {k("note")} {price !== null && k("priceNote")}
          </p>
          {more && (
            <ProNote
              locale={locale}
              text={k("pro", { pro: MAX_LARGE_TRANSFERS, proScanned: number.format(3 * LARGE_TRANSFER_PAGE) })}
              compact
              className="mt-3"
            />
          )}
        </>
      )}
    </section>
  );
}
