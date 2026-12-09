import "server-only";
import Link from "next/link";
import type { ReactNode } from "react";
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
  const lastText = (last: number | null) => (last !== null ? date.format(new Date(last * 1000)) : "—");

  const peopleRows = (list: Counterparty[]) =>
    list.map((c) => (
      <tr key={`${c.chain}:${c.address}`} className="border-t">
        <td className="py-2 pe-3">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={localePath(locale, `/address/${c.address}`)}
              prefetch={false}
              className="technical font-medium text-primary hover:underline"
            >
              {shortenId(c.address, 6, 4)}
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
        </td>
        <td className="py-2 pe-3 text-muted-foreground">{t(`chains.${c.chain}`)}</td>
        <td className="py-2 pe-3 tabular-nums whitespace-nowrap">{k("txs", { sent: c.sent, received: c.received })}</td>
        <td className="py-2 text-end text-muted-foreground tabular-nums whitespace-nowrap">{lastText(c.last)}</td>
      </tr>
    ));
  const appRows = (list: AppUse[]) =>
    list.map((a) => (
      <tr key={`${a.chain}:${a.address}`} className="border-t">
        <td className="py-2 pe-3">
          <Link
            href={localePath(locale, `/address/${a.address}`)}
            prefetch={false}
            className="font-medium text-primary hover:underline"
          >
            {a.name}
          </Link>
        </td>
        <td className="py-2 pe-3 text-muted-foreground">{t(`chains.${a.chain}`)}</td>
        <td className="py-2 pe-3 tabular-nums">{a.transactions}</td>
        <td className="py-2 text-end text-muted-foreground tabular-nums whitespace-nowrap">{lastText(a.last)}</td>
      </tr>
    ));

  /** A compact table: the top rows, then the rest behind "Show all" (no script needed). */
  const table = (first: string, head: ReactNode[], more: ReactNode[], total: number, testId: string) => (
    <div className="overflow-x-auto" data-testid={testId}>
      <table className="w-full text-sm" style={{ tableLayout: "fixed", minWidth: "26rem" }}>
        <colgroup>
          <col style={{ width: "36%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "24%" }} />
          <col style={{ width: "20%" }} />
        </colgroup>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="pb-1 pe-3 text-start font-normal">{first}</th>
            <th className="pb-1 pe-3 text-start font-normal">{k("colChain")}</th>
            <th className="pb-1 pe-3 text-start font-normal">{k("colTxs")}</th>
            <th className="pb-1 text-end font-normal">{k("colLast")}</th>
          </tr>
        </thead>
        <tbody>{head}</tbody>
      </table>
      {more.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer py-2 text-xs font-medium text-primary">
            {k("showAll", { count: total })}
          </summary>
          <table className="w-full text-sm" style={{ tableLayout: "fixed", minWidth: "26rem" }}>
            <colgroup>
              <col style={{ width: "36%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "24%" }} />
              <col style={{ width: "20%" }} />
            </colgroup>
            <tbody>{more}</tbody>
          </table>
        </details>
      )}
    </div>
  );
  const personRows = peopleRows(shownPeople);
  const used = appRows(shownApps);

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
      <div className="mt-3 grid gap-6 lg:grid-cols-2">
        <div data-testid="counterparties-people">
          <h3 className="mb-1 font-semibold">{k("peopleTitle")}</h3>
          {personRows.length === 0 ? (
            <p className="text-muted-foreground">{k("nonePeople")}</p>
          ) : (
            table(
              k("colAddress"),
              personRows.slice(0, TOP),
              personRows.slice(TOP),
              personRows.length,
              "counterparties-people-table",
            )
          )}
        </div>
        <div data-testid="counterparties-apps">
          <h3 className="mb-1 font-semibold">{k("appsTitle")}</h3>
          {used.length === 0 ? (
            <p className="text-muted-foreground">{k("noneApps")}</p>
          ) : (
            table(k("colApp"), used.slice(0, TOP), used.slice(TOP), used.length, "counterparties-apps-table")
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{k("note")}</p>
      {more && <ProNote locale={locale} text={k("pro")} compact className="mt-3" />}
    </section>
  );
}

/** Rows shown before "Show all" (task: a compact Activity tab). */
const TOP = 5;
