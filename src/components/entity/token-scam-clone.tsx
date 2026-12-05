import "server-only";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Fingerprint } from "lucide-react";
import { scamTemplatesBuiltAt } from "@/config/scam-templates";
import type { Locale } from "@/i18n/locales";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { shortenId } from "@/lib/format/amount";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { cachedScamClone } from "@/server/services/lookups";
import { ProNote } from "@/components/plans/plan-gate";

const K = "entity.tokenSecurity.scamClone";
const PROVIDERS: Record<string, string> = { "honeypot.is": "Honeypot.is", goplus: "GoPlus" };

/**
 * Token page, Security tab (F-193): whether the token's code is the same as a template several honeypot tokens were
 * made from (fingerprint without metadata, addresses and immutables). Heuristic, with the evidence for the match.
 */
export async function ScamCloneCard({
  chainKey,
  address,
  locale,
  limit = Infinity,
}: {
  chainKey: string;
  address: string;
  locale: Locale;
  /** Owner decision 2026-12-05: look-alike tokens listed on this plan (the match warning itself always shows). */
  limit?: number;
}) {
  const t = await getTranslations();
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`${K}.${key}` as "entity.tokenSecurity.scamClone.title", values);
  const check = await cachedScamClone(chainKey, address).catch(() => undefined);
  if (check === null) return null;
  const match = check?.status === "match" ? check.template : null;
  const self = address.toLowerCase();

  return (
    <section
      aria-labelledby="sec-scam-clone"
      data-testid="token-scam-clone"
      data-status={check?.status ?? "error"}
      className={cn("rounded-2xl border bg-card p-4 sm:p-5", match && "border-critical/50")}
    >
      <div className="mb-3 flex items-center gap-2">
        <Fingerprint className={cn("size-[18px]", match ? "text-critical" : "text-primary")} aria-hidden="true" />
        <h2 id="sec-scam-clone" className="font-sans text-base font-semibold">
          {k("title")}
        </h2>
        <span
          title={t("entity.tokenSecurity.class.heuristicTip")}
          className="ms-auto shrink-0 rounded-full border border-high/40 px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-high"
        >
          {t("entity.tokenSecurity.class.heuristic")}
        </span>
      </div>
      {!check ? (
        <p className="text-sm text-muted-foreground">{k("unavailable")}</p>
      ) : check.status === "no-code" ? (
        <p className="text-sm text-muted-foreground">{k("noCode")}</p>
      ) : check.status === "small" ? (
        <p className="text-sm text-muted-foreground">{k("small")}</p>
      ) : match ? (
        <>
          <p className="text-sm font-semibold text-critical" role="alert">
            {k("match", { id: match.id, count: match.flaggedTokens })}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{k("matchMeans")}</p>
          <p className="mt-3 text-sm font-semibold">{k("evidence")}</p>
          <ul className="mt-1 flex flex-col gap-1.5 text-xs" data-testid="scam-clone-evidence">
            {match.evidence.slice(0, limit).map((e) => (
              <li key={`${e.chain}:${e.token}`} className="rounded-lg border bg-background px-2.5 py-1.5">
                <Link
                  href={localePath(locale, `/token/${e.chain}/${e.token}`)}
                  prefetch={false}
                  className="technical text-primary hover:underline"
                  dir="ltr"
                  title={e.token}
                >
                  {shortenId(e.token)}
                </Link>{" "}
                {e.symbol && <span className="font-medium">{sanitizeTokenText(e.symbol, 16)}</span>}{" "}
                <span className="text-muted-foreground">· {t(`chains.${e.chain}` as "chains.bsc")}</span>
                {e.token.toLowerCase() === self && <span className="ms-1 font-semibold">({k("thisToken")})</span>}
                <span className="block text-muted-foreground">
                  {e.checks
                    .map((c) =>
                      k(c.honeypot ? "checkFlagged" : "checkNotFlagged", {
                        provider: PROVIDERS[c.provider] ?? c.provider,
                        date: c.checkedAt,
                      }),
                    )
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {match.evidence.length > limit && (
            <ProNote
              locale={locale}
              compact
              className="mt-3"
              text={t("plans.gate.moreClones", { count: match.evidence.length - limit })}
            />
          )}
          <p className="mt-2 text-xs text-muted-foreground technical" dir="ltr">
            {match.fingerprint}
          </p>
        </>
      ) : (
        <p className="text-sm">{check.templates === 0 ? k("listEmpty") : k("noMatch", { count: check.templates })}</p>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{k("how", { date: scamTemplatesBuiltAt })}</p>
    </section>
  );
}
