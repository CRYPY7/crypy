"use client";

import { ShieldAlert, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { RatedTransfer } from "@/lib/activity/evaluate";
import { type Suspicion, suspicionRank } from "@/lib/activity/suspicious";
import { shortenId } from "@/lib/format/amount";
import { cn } from "@/lib/utils";
import { fill } from "./approvals-shared";

/**
 * Suspicious transfer warnings (F-051) shared by the Activity tab and Portfolio activity: the row badge and
 * explanation, the summary card and the remembered "hide poisoning attempts" choice. Texts: entity.suspicious.
 */
export type SuspiciousStrings = Record<string, string>;

const HIDE_KEY = "crypy.hideSuspicious";

/**
 * The visitor's "hide poisoning attempts" choice, kept in this browser. Until they choose, `byDefault` applies: the
 * Address Activity tab hides them (one summary card says how many), Portfolio activity shows them.
 */
export function useHideSuspicious(byDefault = false): [boolean, (hide: boolean) => void] {
  const [hide, setHide] = useState(byDefault);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(HIDE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (localStorage)
      if (saved !== null) setHide(saved === "1");
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
  }, []);
  const update = (value: boolean) => {
    setHide(value);
    try {
      window.localStorage.setItem(HIDE_KEY, value ? "1" : "0");
    } catch {
      // Storage blocked.
    }
  };
  return [hide, update];
}

/** The strongest finding among a transaction's transfers. */
export function strongest<T extends Pick<RatedTransfer, "suspicion">>(list: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const t of list) if (suspicionRank(t.suspicion) > suspicionRank(best?.suspicion)) best = t;
  return best;
}

export function suspicionText(t: RatedTransfer, s: SuspiciousStrings): string {
  const found = t.suspicion as Suspicion;
  const other = t.direction === "in" ? t.from : t.to;
  // Long enough to show where the two differ (poisoners match the first and last few characters).
  const vars = {
    address: shortenId(other, 12, 10),
    imitates: found.imitates ? shortenId(found.imitates, 12, 10) : "",
    source: found.source ? s[`source_${found.source}`]! : "",
    copies: found.copies ?? "",
  };
  const parts = [fill(s[`explain_${found.kind}`]!, vars)];
  if (found.kind === "lookalike" && found.copies) parts.push(fill(s.fakeToo!, vars));
  parts.push(s.advice!);
  return parts.join(" ");
}

/** Badge: what was found, and that it is a heuristic. */
export function SuspicionBadge({ suspicion, s }: { suspicion: Suspicion; s: SuspiciousStrings }) {
  const serious = !suspicion.attempt;
  return (
    <span
      data-testid="suspicious-badge"
      data-kind={suspicion.kind}
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold",
        serious ? "bg-critical/14 text-critical" : "bg-high/14 text-high",
      )}
    >
      <TriangleAlert className="size-3" aria-hidden="true" />
      {s[`kind_${suspicion.kind}`]} · {s.heuristic}
    </span>
  );
}

/** Summary card above the list when anything suspicious is among the loaded transfers. */
export function SuspiciousCard({
  items,
  s,
  more,
  hidden = 0,
}: {
  items: readonly Pick<RatedTransfer, "suspicion">[];
  s: SuspiciousStrings;
  /** Older transfers exist that weren't loaded (and so weren't checked). */
  more: boolean;
  /** Poisoning attempts hidden from the list below (the list's own switch shows them). */
  hidden?: number;
}) {
  const found = items.filter((t) => t.suspicion);
  if (found.length === 0) return null;
  const count = (kind: Suspicion["kind"]) => found.filter((t) => t.suspicion!.kind === kind).length;
  const sent = count("sent-to-lookalike");
  return (
    <section
      role="alert"
      data-testid="suspicious-card"
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-sm",
        sent ? "border-critical/50 bg-critical/8" : "border-high/50 bg-high/8",
      )}
    >
      <ShieldAlert className={cn("mt-0.5 size-5 shrink-0", sent ? "text-critical" : "text-high")} aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <p className="font-semibold">
          {fill(s.cardTitle!, { count: found.length })}{" "}
          <span className="rounded-md bg-high/14 px-1.5 py-0.5 text-xs font-semibold text-high">{s.heuristic}</span>
        </p>
        {sent > 0 && <p className="font-semibold text-critical">{fill(s.cardSent!, { count: sent })}</p>}
        <p className="text-muted-foreground">
          {fill(s.cardBreakdown!, {
            lookalike: count("lookalike"),
            zero: count("zero-value"),
            dust: count("dust"),
            fake: count("fake-token"),
          })}
        </p>
        <p>{s.cardBody}</p>
        <p className="font-medium">{s.advice}</p>
        {hidden > 0 && (
          <p className="text-muted-foreground" data-testid="suspicious-hidden">
            {fill(s.cardHidden!, { count: hidden })}
          </p>
        )}
        {more && <p className="text-xs text-muted-foreground">{s.cardLoaded}</p>}
      </div>
    </section>
  );
}
