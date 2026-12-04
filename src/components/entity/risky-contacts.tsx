import Link from "next/link";
import type { getTranslations } from "next-intl/server";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import type { RiskyContact } from "@/lib/activity/risky";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";

/**
 * Risky contacts card on the Activity tab (F-049): addresses in the loaded history that public drainer and scam lists
 * name. Server component, heuristic labels only; no match is never shown as "safe".
 */
export function RiskyContacts({
  contacts,
  checked,
  listLoaded,
  owner,
  locale,
  t,
}: {
  contacts: RiskyContact[];
  /** How many addresses were checked. */
  checked: number;
  /** ScamSniffer's list is in the server's memory (otherwise only CRYPY's own list was used). */
  listLoaded: boolean;
  owner: string;
  locale: Locale;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.risky.${key}` as "entity.risky.title", values);
  if (checked === 0) return null;
  if (contacts.length === 0)
    return (
      <p data-testid="risky-none" className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldQuestion className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {k("none", { count: checked })} {!listLoaded && k("notLoaded")}
        </span>
      </p>
    );
  const sent = contacts.some((c) => c.kind === "sent-to");
  return (
    <section
      aria-labelledby="risky-title"
      data-testid="risky-contacts"
      className="rounded-xl border border-critical/50 bg-critical/8 p-4 text-sm"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 id="risky-title" className="font-sans font-semibold">
            {k("title", { count: contacts.length })}{" "}
            <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">
              {k("heuristic")}
            </span>
          </h2>
          <p className="text-muted-foreground">{k("intro")}</p>
          <ul className="flex flex-col divide-y divide-critical/20">
            {contacts.slice(0, 20).map((c) => (
              <li key={`${c.kind}:${c.chain}:${c.address}`} className="flex flex-col gap-0.5 py-2">
                <span>
                  {k(`kind.${c.kind}`, {
                    count: c.count,
                    symbol: c.symbol ?? "",
                    chain: t(`chains.${c.chain}`),
                  })}{" "}
                  <Link
                    href={localePath(locale, `/address/${c.address}`)}
                    prefetch={false}
                    className="technical font-medium text-primary hover:underline"
                  >
                    {shortenId(c.address, 12, 10)}
                  </Link>
                </span>
                <span className="text-xs text-muted-foreground">
                  {c.sources.map((s) => k(`source.${s}`)).join(" · ")} ·{" "}
                  <Link
                    href={localePath(locale, `/tx/${c.last.hash}?chain=${c.chain}`)}
                    prefetch={false}
                    className="text-primary hover:underline"
                  >
                    {k("last")}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
          {contacts.length > 20 && (
            <p className="text-xs text-muted-foreground">{k("more", { count: contacts.length - 20 })}</p>
          )}
          <p className="font-medium">
            {k(sent ? "adviceSent" : "advice")}{" "}
            <Link
              href={localePath(locale, `/address/${owner}/approvals`)}
              prefetch={false}
              className="text-primary hover:underline"
            >
              {k("approvalsLink")}
            </Link>
          </p>
          <p className="text-xs text-muted-foreground">
            {k("scope")} {!listLoaded && k("notLoaded")}
          </p>
        </div>
      </div>
    </section>
  );
}
