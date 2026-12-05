import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Coins } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { type Mint, shareOfSupply, summarizeMints } from "@/lib/security/mints";
import { cn } from "@/lib/utils";
import { cachedMints } from "@/server/services/lookups";

const K = "entity.tokenSecurity.mints";
const SHOWN = 10;

export interface MintPower {
  functions: string;
  usable: "yes" | "no" | "contract";
}

/**
 * Token page, Security tab (F-064): every mint found (Transfer from the zero address), which came after launch, the
 * last 30 days' total, and who can still mint (the owner-power check). Read on-chain; coverage said plainly.
 */
export async function MintsCard({
  chainKey,
  address,
  locale,
  supply,
  decimals,
  symbol,
  power,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
  supply: string;
  decimals: number;
  symbol: string;
  /** The owner-power check for minting; null when no mint function was found. */
  power: MintPower | null;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tokenSecurity.mints.title", values);
  const history = await cachedMints(chainKey, address).catch(() => undefined);
  if (history === null) return null;
  const pct = (amount: bigint) => {
    const share = shareOfSupply(amount, supply);
    return share === null
      ? "—"
      : new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: share < 0.01 ? 2 : 1 }).format(share);
  };
  const amount = (value: bigint | string) => formatAmount(String(value), decimals, locale, 2);
  const date = (seconds: number | null) =>
    seconds === null
      ? k("dateUnknown")
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(seconds * 1000));
  const summary = history ? summarizeMints(history, Math.floor(history.checkedAt / 1000)) : null;
  const afterLaunch = new Set(summary?.afterLaunch.map((m) => `${m.tx}:${m.to}:${m.amount}`) ?? []);
  const isLater = (m: Mint) => afterLaunch.has(`${m.tx}:${m.to}:${m.amount}`);
  const count = history?.mints.length ?? 0;
  const blocks = new Intl.NumberFormat(locale).format(history?.recentBlocks ?? 0);

  return (
    <section
      aria-labelledby="sec-mints"
      data-testid="token-mints"
      data-coverage={history?.coverage ?? "error"}
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <Coins className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-mints" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.verifiedTip")}
          className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
        >
          {t("entity.tokenSecurity.class.verified")}
        </span>
      </div>
      <p className="text-sm" data-testid="mint-power">
        {power ? k(`power.${power.usable}`, { functions: power.functions }) : k("power.none")}{" "}
        <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">
          {t("entity.tokenSecurity.class.heuristic")}
        </span>
      </p>
      {!history || !summary ? (
        <p className="mt-3 text-sm text-muted-foreground">{k("unavailable")}</p>
      ) : (
        <>
          {summary.recent.length > 0 && (
            <p
              role="note"
              data-testid="mints-recent"
              className="mt-3 rounded-xl border border-high/50 bg-high/8 px-3 py-2 text-sm font-medium"
            >
              {k("recent", { amount: amount(summary.recentTotal), symbol, share: pct(summary.recentTotal) })}
            </p>
          )}
          {count === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {history.coverage === "recent" ? k("noneRecent", { blocks }) : k("none")}
            </p>
          ) : (
            <>
              <p className="mt-3 text-sm">
                {summary.launchTime !== null
                  ? k("total", { count, date: date(summary.launchTime) })
                  : k("totalNoLaunch", { count })}{" "}
                {history.coverage === "full" &&
                  (summary.afterLaunch.length > 0
                    ? k("afterLaunch", {
                        count: summary.afterLaunch.length,
                        amount: amount(summary.afterLaunchTotal),
                        symbol,
                        share: pct(summary.afterLaunchTotal),
                      })
                    : k("noneAfterLaunch"))}
              </p>
              <ol className="mt-2 divide-y">
                {history.mints.slice(0, SHOWN).map((m) => (
                  <li
                    key={`${m.tx}-${m.to}-${m.amount}`}
                    data-testid="mint-row"
                    className="flex flex-col gap-0.5 py-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className={cn("font-semibold tabular-nums", isLater(m) && "text-high")}>
                        {amount(m.amount)} <bdi>{symbol}</bdi>
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">{pct(BigInt(m.amount))}</span>
                      {history.coverage === "full" && (
                        <span className="text-xs text-muted-foreground">{isLater(m) ? k("later") : k("launch")}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <Link
                        href={localePath(locale, `/address/${m.to}`)}
                        prefetch={false}
                        className="technical text-primary hover:underline"
                        dir="ltr"
                        title={m.to}
                      >
                        {shortenId(m.to)}
                      </Link>
                      <span className="tabular-nums">
                        {date(m.time)} · {k("block", { block: m.block })}
                      </span>
                      <Link
                        href={localePath(locale, `/tx/${m.tx}?chain=${history.chain}`)}
                        prefetch={false}
                        className="font-medium text-primary hover:underline"
                      >
                        {k("tx")}
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
              {count > SHOWN && <p className="text-xs text-muted-foreground">{k("shown", { shown: SHOWN, count })}</p>}
            </>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {k(`coverage.${history.coverage}`, { count, blocks })} {k("eventNote")}
          </p>
        </>
      )}
    </section>
  );
}
