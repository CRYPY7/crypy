import { BadgeCheck, CircleHelp, ShieldAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared result pieces for checking tools: the verdict at the top of a result and the table of sources behind it.
 * Tones match the rest of the site (critical / medium / low / info). No tone means "safe": "low" is the best a check
 * can say ("known", "listed as real"), and the verdict text says what it does and doesn't mean.
 */
export type ResultTone = "critical" | "medium" | "low" | "info";

const toneBox: Record<ResultTone, string> = {
  low: "border-low/40 bg-low/14 text-low",
  medium: "border-medium/40 bg-medium/14 text-medium",
  critical: "border-critical/40 bg-critical/14 text-critical",
  info: "border-border bg-muted text-foreground",
};

const toneIcon = { critical: ShieldAlert, medium: TriangleAlert, low: BadgeCheck, info: CircleHelp } as const;

/** The verdict hero: an icon, a one-line title, what it means, and the one next step. */
export function ResultVerdict({
  tone,
  title,
  children,
  action,
  testId,
}: {
  tone: ResultTone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  testId?: string;
}) {
  const Icon = toneIcon[tone];
  return (
    <div
      role="status"
      data-testid={testId}
      data-tone={tone}
      className={cn("flex flex-col gap-4 rounded-2xl border p-4 sm:flex-row sm:items-start sm:p-5", toneBox[tone])}
    >
      <Icon className="size-8 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{title}</p>
        {children && <div className="mt-1 text-sm text-foreground">{children}</div>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

/** A small coloured status label (Listed, Not listed…). */
export function StatusChip({ tone, children }: { tone: ResultTone; children: ReactNode }) {
  return (
    <span
      className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", toneBox[tone])}
    >
      {children}
    </span>
  );
}

export interface SourceRow {
  key: string;
  source: ReactNode;
  status: { tone: ResultTone; text: string };
  /** Copy date, registration date or other detail; plain text. */
  detail?: string;
}

/** One row per source that was asked, with its answer and how fresh it is. */
export function SourcesTable({
  caption,
  head,
  rows,
  testId,
}: {
  caption: string;
  head: { source: string; status: string; detail: string };
  rows: SourceRow[];
  testId?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={testId}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="py-2 pe-3 text-start font-medium">
              {head.source}
            </th>
            <th scope="col" className="py-2 pe-3 text-start font-medium">
              {head.status}
            </th>
            <th scope="col" className="hidden py-2 text-start font-medium sm:table-cell">
              {head.detail}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-border last:border-b-0">
              <th scope="row" className="py-2.5 pe-3 text-start align-top font-medium">
                {row.source}
              </th>
              <td className="py-2.5 pe-3 align-top">
                <StatusChip tone={row.status.tone}>{row.status.text}</StatusChip>
                {/* Phones: the detail goes under the status instead of a third, very narrow column. */}
                {row.detail && <span className="mt-1 block text-xs text-muted-foreground sm:hidden">{row.detail}</span>}
              </td>
              <td className="hidden py-2.5 align-top text-muted-foreground sm:table-cell">{row.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
