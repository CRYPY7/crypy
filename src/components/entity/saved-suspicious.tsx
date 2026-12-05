import "server-only";
import Link from "next/link";
import type { getTranslations } from "next-intl/server";
import { ShieldAlert } from "lucide-react";
import type { Locale } from "@/i18n/locales";
import { rateTransfers } from "@/lib/activity/evaluate";
import type { Suspicion } from "@/lib/activity/suspicious";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { readSaved } from "@/server/saved/store";
import type { SavedActivity } from "@/server/services/activity";

/**
 * Overview tab (F-051 follow-up): suspicious transfers in the wallet's saved Activity readings (any scanned network, at
 * most 7 days old). No chain reads; nothing saved or nothing found shows nothing (never a "safe" line). Heuristic, with
 * a link to the Activity tab where each one is explained.
 */
export async function SavedSuspiciousCard({
  owner,
  chains,
  hiddenTokens,
  locale,
  t,
}: {
  owner: string;
  chains: readonly string[];
  hiddenTokens: readonly string[];
  locale: Locale;
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const saved = await readSaved<SavedActivity>("activity", owner, chains).catch(() => new Map<string, never>());
  if (saved.size === 0) return null;
  const transfers = [...saved.values()].flatMap((s) => (Array.isArray(s.data?.transfers) ? s.data.transfers : []));
  const rated = rateTransfers(owner, transfers, new Set(hiddenTokens.map((a) => a.toLowerCase())));
  const found = rated.filter((r) => r.suspicion);
  if (found.length === 0) return null;
  const count = (kind: Suspicion["kind"]) => found.filter((r) => r.suspicion!.kind === kind).length;
  const sent = count("sent-to-lookalike");
  const oldest = [...saved.values()].map((s) => s.savedAt).sort()[0]!;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(
    new Date(oldest),
  );
  const k = (key: string, values?: Record<string, string | number>) =>
    t(`entity.suspicious.${key}` as "entity.suspicious.cardTitle", values);
  return (
    <section
      role="alert"
      data-testid="overview-suspicious"
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-sm",
        sent ? "border-critical/50 bg-critical/8" : "border-high/50 bg-high/8",
      )}
    >
      <ShieldAlert className={cn("mt-0.5 size-5 shrink-0", sent ? "text-critical" : "text-high")} aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <p className="font-semibold">
          {k("overviewTitle", { count: found.length })}{" "}
          <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">{k("heuristic")}</span>
        </p>
        {sent > 0 && <p className="font-semibold text-critical">{k("cardSent", { count: sent })}</p>}
        <p className="text-muted-foreground">
          {k("cardBreakdown", {
            lookalike: count("lookalike"),
            zero: count("zero-value"),
            dust: count("dust"),
            fake: count("fake-token"),
          })}
        </p>
        <p className="font-medium">{k("advice")}</p>
        <p className="text-xs text-muted-foreground">
          {k("overviewFrom", { date })}{" "}
          <Link
            href={localePath(locale, `/address/${owner}/activity`)}
            prefetch={false}
            className="font-medium text-primary hover:underline"
          >
            {k("overviewLink")}
          </Link>
        </p>
      </div>
    </section>
  );
}
