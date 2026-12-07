import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileQuestion, ShieldQuestion } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import {
  type ContactCandidate,
  MAX_CONTACT_CONTRACTS,
  NEW_CONTACT_DAYS,
  contactFindings,
} from "@/lib/activity/contact-contracts";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { cachedContactContracts } from "@/server/services/lookups";

/**
 * Activity tab (F-049 follow-up): contracts this wallet sent to whose code isn't published on Sourcify or that were
 * very new at the time. Streams in under the list check; heuristic labels only, and no finding is never "safe".
 */
export async function ContactContracts({ candidates, locale }: { candidates: ContactCandidate[]; locale: Locale }) {
  if (candidates.length === 0) return null;
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.risky.contracts.${key}` as "entity.risky.contracts.title", values);
  const chains = [...new Set(candidates.map((c) => c.chain))];
  const facts = (
    await Promise.all(
      chains.map((chain) =>
        cachedContactContracts(
          chain,
          candidates
            .filter((c) => c.chain === chain)
            .map((c) => c.address)
            .sort()
            .join(","),
        ).catch(() => null),
      ),
    )
  ).flatMap((f) => f ?? []);
  if (facts.length === 0) return null;
  const findings = contactFindings(candidates, facts);
  if (findings.length === 0)
    return (
      <p data-testid="contact-contracts-none" className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldQuestion className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{k("none", { count: facts.length, days: NEW_CONTACT_DAYS })}</span>
      </p>
    );
  return (
    <section
      aria-labelledby="contact-contracts-title"
      data-testid="contact-contracts"
      className="rounded-xl border border-medium/50 bg-medium/8 p-4 text-sm"
    >
      <div className="flex items-start gap-3">
        <FileQuestion className="mt-0.5 size-5 shrink-0 text-medium" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 id="contact-contracts-title" className="font-sans font-semibold">
            {k("title", { count: findings.length })}{" "}
            <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">
              {t("entity.risky.heuristic")}
            </span>
          </h2>
          <p className="text-muted-foreground">{k("intro")}</p>
          <ul className="flex flex-col divide-y divide-medium/20">
            {findings.map((f) => (
              <li key={`${f.chain}:${f.address}`} className="flex flex-col gap-0.5 py-2" data-testid="contact-contract">
                <span>
                  {k("sent", { count: f.count, chain: t(`chains.${f.chain}` as "chains.bsc") })}{" "}
                  <Link
                    href={localePath(locale, `/address/${f.address}`)}
                    prefetch={false}
                    className="technical font-medium text-primary hover:underline"
                  >
                    {shortenId(f.address, 12, 10)}
                  </Link>
                </span>
                <span className="text-xs text-muted-foreground">
                  {[f.unverified ? k("unverified") : null, f.newDays !== null ? k("new", { days: f.newDays }) : null]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  ·{" "}
                  <Link
                    href={localePath(locale, `/tx/${f.last.hash}?chain=${f.chain}`)}
                    prefetch={false}
                    className="text-primary hover:underline"
                  >
                    {t("entity.risky.last")}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {k("scope", { count: MAX_CONTACT_CONTRACTS, days: NEW_CONTACT_DAYS })}
          </p>
        </div>
      </div>
    </section>
  );
}
