import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Hourglass } from "lucide-react";
import { getChain } from "@/config/chains";
import type { Locale } from "@/i18n/locales";
import type { AddressLookup } from "@/lib/chains/types";
import { formatAmount, shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { SENSITIVE_SELECTORS, type TimelockInfo, type TimelockStatus } from "@/lib/timelock/types";
import { cn } from "@/lib/utils";
import { cachedTimelock } from "@/server/services/lookups";

const STATUS_TONE: Record<TimelockStatus, string> = {
  waiting: "bg-high/14 text-high",
  ready: "bg-high/14 text-high",
  executed: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
  unknown: "bg-muted text-muted-foreground",
};

/**
 * Address page (F-174): for each chain where the address is a timelock contract, its kind and delay and the
 * operations it scheduled in the blocks free nodes serve, each with its state read from the contract.
 */
export async function TimelockCards({
  address,
  lookups,
  locale,
}: {
  address: string;
  lookups: readonly AddressLookup[];
  locale: Locale;
}) {
  const contracts = lookups.filter((l) => l.kind === "contract");
  if (contracts.length === 0) return null;
  const found = (await Promise.all(contracts.map((l) => cachedTimelock(l.chain, address).catch(() => null)))).filter(
    (t): t is TimelockInfo => t !== null,
  );
  if (found.length === 0) return null;
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.timelock.${key}` as "entity.timelock.title", values);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const duration = (seconds: number) =>
    seconds < 2 * 86_400
      ? k("hours", { count: Math.round((seconds / 3_600) * 10) / 10 })
      : k("days", { count: Math.round((seconds / 86_400) * 10) / 10 });
  const link = (a: string, technical = true) => (
    <Link
      href={localePath(locale, `/${a.length === 66 ? "tx" : "address"}/${a}`)}
      prefetch={false}
      className={cn("text-primary hover:underline", technical && "technical")}
      dir="ltr"
      title={a}
    >
      {shortenId(a)}
    </Link>
  );
  return (
    <>
      {found.map((tl) => {
        const chain = getChain(tl.chain as "bsc");
        return (
          <section
            key={tl.chain}
            aria-labelledby={`timelock-${tl.chain}`}
            data-testid="timelock"
            className="rounded-2xl border bg-card p-4 sm:p-5"
          >
            <div className="mb-3 flex items-center gap-2">
              <Hourglass className="size-[18px] text-primary" aria-hidden="true" />
              <h2 id={`timelock-${tl.chain}`} className="font-sans text-base font-semibold">
                {k("title", { chain: t(`chains.${tl.chain}` as "chains.bsc") })}
              </h2>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border bg-background px-3 py-2.5 text-sm">
              <dt className="text-muted-foreground">{k("kind")}</dt>
              <dd className="text-end" data-testid="timelock-kind">
                {k(tl.kind === "openzeppelin" ? "kindOpenzeppelin" : "kindCompound")}
              </dd>
              <dt className="text-muted-foreground">{k("minDelay")}</dt>
              <dd className="text-end tabular-nums" data-testid="timelock-delay">
                {duration(tl.minDelay)}
              </dd>
              {tl.gracePeriod !== null && (
                <>
                  <dt className="text-muted-foreground">{k("gracePeriod")}</dt>
                  <dd className="text-end tabular-nums">{duration(tl.gracePeriod)}</dd>
                </>
              )}
            </dl>
            <div className="mt-3 text-sm" data-testid="timelock-operations">
              <p className="font-semibold">{k("opsTitle", { count: tl.operations.length })}</p>
              {tl.operations.length === 0 ? (
                <p className="text-xs text-muted-foreground">{k("opsNone")}</p>
              ) : (
                <ul className="mt-1 divide-y divide-border rounded-xl border">
                  {tl.operations.map((op) => {
                    const name = op.selector ? SENSITIVE_SELECTORS[op.selector] : undefined;
                    return (
                      <li key={`${op.id}-${op.index}`} className="flex flex-col gap-1 px-3 py-2 text-xs">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={cn("rounded-full px-2 py-0.5 font-medium", STATUS_TONE[op.status])}>
                            {k(`status.${op.status}`, { date: op.readyAt ? date.format(op.readyAt * 1000) : "" })}
                          </span>
                          {op.sensitive && name && (
                            <span className="rounded-full bg-high/14 px-2 py-0.5 text-high">{k("sensitive")}</span>
                          )}
                        </span>
                        <span>
                          {k("target")} {link(op.target)}
                          {" · "}
                          {op.signature || name || op.selector ? (
                            <code className="technical" dir="ltr">
                              {op.signature ?? name ?? op.selector}
                            </code>
                          ) : (
                            k("noCall")
                          )}
                          {op.value !== "0" &&
                            ` · ${k("value", { amount: formatAmount(op.value, chain?.nativeDecimals ?? 18, locale), coin: chain?.nativeSymbol ?? "" })}`}
                        </span>
                        <span className="text-muted-foreground">
                          {k("scheduledIn")} {link(op.scheduledTx)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {tl.more && (
                <p className="mt-1 text-xs text-muted-foreground">{k("more", { count: tl.operations.length })}</p>
              )}
              <p className="mt-2 text-xs text-muted-foreground" data-testid="timelock-coverage">
                {tl.recentBlocks > 0 && tl.since !== null
                  ? k("since", { blocks: tl.recentBlocks, date: date.format(tl.since * 1000) })
                  : k("sinceNone")}
              </p>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{k("how")}</p>
          </section>
        );
      })}
    </>
  );
}
