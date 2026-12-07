import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Users } from "lucide-react";
import { ProNote } from "@/components/plans/plan-gate";
import type { Locale } from "@/i18n/locales";
import { type AppUse, type Counterparty, FREE_COUNTERPARTIES } from "@/lib/activity/counterparties";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";

/**
 * Activity tab (F-013, F-012): who this wallet deals with most, and the known apps and contracts it uses, from the
 * transfers already loaded. Free plans see the top 3 of each from the newest transfers; Pro sees up to 20 from the
 * whole first page. Labels come from CRYPY's own lists and are heuristics, never verdicts.
 */
export async function Counterparties({
  people,
  apps,
  transfers,
  full,
  locale,
}: {
  people: Counterparty[];
  apps: AppUse[];
  /** How many transfers the lists come from. */
  transfers: number;
  /** Pro: the longer lists; otherwise the top 3 and a Pro note. */
  full: boolean;
  locale: Locale;
}) {
  if (people.length === 0 && apps.length === 0) return null;
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.counterparties.${key}` as "entity.counterparties.title", values);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const shownPeople = full ? people : people.slice(0, FREE_COUNTERPARTIES);
  const shownApps = full ? apps : apps.slice(0, FREE_COUNTERPARTIES);
  const more = !full && (people.length > FREE_COUNTERPARTIES || apps.length > FREE_COUNTERPARTIES);

  const labelText = (c: Counterparty) =>
    c.label?.kind === "exchange"
      ? k("label.exchange", { name: c.label.name })
      : c.label?.kind === "flagged"
        ? k("label.flagged")
        : null;

  return (
    <section
      aria-labelledby="counterparties-title"
      data-testid="counterparties"
      className="rounded-2xl border bg-card p-4 text-sm sm:p-5"
    >
      <div className="mb-1 flex items-center gap-2">
        <Users className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id="counterparties-title" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">{k("heuristic")}</span>
      </div>
      <p className="text-muted-foreground">{k("intro", { count: transfers })}</p>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-1 font-semibold">{k("peopleTitle")}</h3>
          {shownPeople.length === 0 ? (
            <p className="text-muted-foreground">{k("nonePeople")}</p>
          ) : (
            <ol className="flex flex-col divide-y" data-testid="counterparties-people">
              {shownPeople.map((c) => (
                <li key={`${c.chain}:${c.address}`} className="flex flex-col gap-0.5 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link
                      href={localePath(locale, `/address/${c.address}`)}
                      prefetch={false}
                      className="technical font-medium text-primary hover:underline"
                    >
                      {shortenId(c.address, 8, 6)}
                    </Link>
                    {labelText(c) && (
                      <span
                        className={
                          c.label?.kind === "flagged"
                            ? "rounded-md bg-critical/8 px-1.5 py-0.5 text-xs font-semibold text-critical"
                            : "rounded-full bg-muted px-2 py-0.5 text-xs"
                        }
                      >
                        {labelText(c)}
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {k("counts", { sent: c.sent, received: c.received, chain: t(`chains.${c.chain}`) })}
                    {c.last !== null && ` · ${k("last", { date: date.format(new Date(c.last * 1000)) })}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className="mb-1 font-semibold">{k("appsTitle")}</h3>
          {shownApps.length === 0 ? (
            <p className="text-muted-foreground">{k("noneApps")}</p>
          ) : (
            <ol className="flex flex-col divide-y" data-testid="counterparties-apps">
              {shownApps.map((a) => (
                <li key={`${a.chain}:${a.address}`} className="flex flex-col gap-0.5 py-2">
                  <Link
                    href={localePath(locale, `/address/${a.address}`)}
                    prefetch={false}
                    className="font-medium text-primary hover:underline"
                  >
                    {a.name}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {k("uses", { count: a.transactions, chain: t(`chains.${a.chain}`) })}
                    {a.last !== null && ` · ${k("last", { date: date.format(new Date(a.last * 1000)) })}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{k("note")}</p>
      {more && <ProNote locale={locale} text={k("pro")} compact className="mt-3" />}
    </section>
  );
}
