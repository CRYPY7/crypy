import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, History } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { type ControlChange, type ControlKind, changeLabel, recentChanges } from "@/lib/security/control-history";
import { cn } from "@/lib/utils";
import { cachedControlHistory } from "@/server/services/lookups";

type T = Awaited<ReturnType<typeof getTranslations>>;
const K = "entity.tokenSecurity.history";
const KINDS: ControlKind[] = ["owner", "implementation", "admin"];

function labelKey(c: ControlChange): string {
  const label = changeLabel(c);
  if (label !== "created") return label;
  return { owner: "createdOwner", implementation: "createdImplementation", admin: "createdAdmin" }[c.kind];
}

function AddressLink({ address, locale }: { address: string; locale: Locale }) {
  return (
    <Link
      href={localePath(locale, `/address/${address}`)}
      prefetch={false}
      className="technical text-primary hover:underline"
      dir="ltr"
      title={address}
    >
      {shortenId(address)}
    </Link>
  );
}

/**
 * Token page, Security tab (F-063): the contract's current owner, implementation and proxy admin, and each change
 * found, newest first, read on-chain (lib/security/control-history.ts). Says plainly how far back it could read.
 */
export async function ControlHistoryCard({
  chainKey,
  address,
  locale,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
}) {
  const t: T = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tokenSecurity.history.title", values);
  const history = await cachedControlHistory(chainKey, address).catch(() => undefined);
  if (history === null) return null;
  const date = (seconds: number | null) =>
    seconds === null
      ? k("dateUnknown")
      : new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(seconds * 1000));
  const recent = history ? recentChanges(history, Math.floor(history.checkedAt / 1000)) : [];
  const blocks = new Intl.NumberFormat(locale).format(history?.recentBlocks ?? 0);

  return (
    <section
      aria-labelledby="sec-history"
      data-testid="control-history"
      data-coverage={history?.coverage ?? "error"}
      className="rounded-2xl border bg-card p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center gap-2">
        <History className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="sec-history" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.verifiedTip")}
          className="ms-auto shrink-0 rounded-full border border-low/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-low"
        >
          {t("entity.tokenSecurity.class.verified")}
        </span>
      </div>
      {!history ? (
        <p className="text-sm text-muted-foreground">{k("unavailable")}</p>
      ) : (
        <>
          {history.coverage !== "none" && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl border bg-background px-3 py-2.5 text-sm">
              {KINDS.filter((kind) => history.current[kind] !== null).map((kind) => (
                <div key={kind} className="contents">
                  <dt className="text-muted-foreground">{k(`current.${kind}`)}</dt>
                  <dd className="text-end text-xs">
                    <AddressLink address={history.current[kind]!} locale={locale} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {recent.length > 0 && (
            <p
              role="note"
              data-testid="control-history-recent"
              className="mt-3 rounded-xl border border-high/50 bg-high/8 px-3 py-2 text-sm font-medium"
            >
              {k("recent", { count: recent.length })}{" "}
              <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">
                {t("entity.tokenSecurity.class.heuristic")}
              </span>
            </p>
          )}
          {history.changes.length > 0 ? (
            <ol className="mt-2 divide-y">
              {history.changes.map((c) => (
                <li
                  key={`${c.kind}-${c.block}`}
                  data-testid="control-change"
                  className="flex flex-col gap-1 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span
                      className={cn(
                        "font-semibold",
                        (changeLabel(c) === "transferred" || changeLabel(c) === "upgraded") && "text-high",
                      )}
                    >
                      {k(`label.${labelKey(c)}`)}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {date(c.time)} · {k("block", { block: c.block })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {c.from !== null && <AddressLink address={c.from} locale={locale} />}
                    {c.fromUnknown && <span className="text-muted-foreground">{k("earlierUnknown")}</span>}
                    {(c.from !== null || c.fromUnknown) && (
                      <ArrowRight className="size-3.5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                    )}
                    {c.to !== null && <AddressLink address={c.to} locale={locale} />}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {c.tx ? (
                      <>
                        <Link
                          href={localePath(locale, `/tx/${c.tx}?chain=${history.chain}`)}
                          prefetch={false}
                          className="font-medium text-primary hover:underline"
                        >
                          {k("tx")}
                        </Link>{" "}
                        · <span className="technical">{k("event", { event: c.event ?? "" })}</span>
                      </>
                    ) : (
                      k("noEvent")
                    )}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            history.coverage === "recent" && (
              <p className="mt-3 text-sm text-muted-foreground">{k("emptyRecent", { blocks })}</p>
            )
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            {k(`coverage.${history.coverage}`, { blocks })}
            {history.coverage === "full" || history.coverage === "partial" ? ` ${k("missed")}` : ""}
          </p>
        </>
      )}
    </section>
  );
}
