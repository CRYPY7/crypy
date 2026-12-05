import { ArrowRight, Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
import type { ProUpsellStrings } from "./pro-upsell";

/** Fixed bar lengths (%) of the placeholder rows: the same on every page, never derived from real data. */
const ROWS = [88, 66, 52, 41, 33, 26, 21, 17];

/**
 * A Pro section a free plan doesn't show (owner decision 2026-12-05, approved design "CRYPY locked Pro sections"):
 * the section keeps its real title, and its body is a heavily blurred placeholder of shapes only (no text, no
 * numbers, no data) under a lock card that says what Pro adds. The placeholder is hidden from screen readers and is
 * the same everywhere, so it costs no reads and leaks nothing. Plain markup with no hooks, for server and client
 * components; texts come in as props.
 */
export function ProLocked({
  id,
  heading,
  strings,
  href,
  shape = "rows",
  rows = 6,
  className,
}: {
  /** Id of the heading (the section is labelled by it). */
  id: string;
  /** The section's own title, as the real section shows it. */
  heading: string;
  strings: ProUpsellStrings;
  href: string;
  shape?: "rows" | "chart";
  rows?: number;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      data-plan-gate=""
      data-testid="pro-locked"
      className={cn("rounded-2xl border bg-card p-4 sm:p-5", className)}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Lock className="size-[18px] text-primary" aria-hidden="true" />
        <h2 id={id} className="font-sans text-base font-semibold">
          {heading}
        </h2>
        <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] leading-4 font-bold tracking-wide text-primary-foreground uppercase">
          {strings.badge}
        </span>
      </div>
      <div className="relative min-h-60 overflow-hidden rounded-xl">
        <div aria-hidden="true" className="pointer-events-none flex select-none flex-col gap-1 opacity-60 blur-sm">
          {shape === "chart" ? (
            <svg viewBox="0 0 300 120" preserveAspectRatio="none" className="h-56 w-full text-primary">
              <path
                d="M0 96 L30 88 L60 92 L90 72 L120 76 L150 56 L180 62 L210 44 L240 50 L270 32 L300 36"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
              />
            </svg>
          ) : (
            ROWS.slice(0, rows).map((width, i) => (
              <span key={i} className="flex items-center gap-3 border-b py-2.5">
                <span className="size-5 shrink-0 rounded-full bg-muted-foreground/40" />
                <span className="h-3 w-1/4 shrink-0 rounded bg-muted-foreground/40" />
                <span className="h-2.5 flex-1">
                  <span className="block h-full rounded bg-primary" style={{ width: `${width}%` }} />
                </span>
                <span className="h-3 w-10 shrink-0 rounded bg-muted-foreground/40" />
              </span>
            ))
          )}
        </div>
        <div className="absolute inset-0 grid place-items-center bg-card/40 p-3">
          <div className="max-w-sm rounded-2xl border border-primary/40 bg-card p-4 text-center shadow-sm sm:p-5">
            <span
              aria-hidden="true"
              className="mx-auto mb-2 grid size-10 place-items-center rounded-xl bg-primary/15 text-primary"
            >
              <Lock className="size-5" />
            </span>
            <p className="font-semibold">{strings.title}</p>
            <p className="mt-1 mb-3 text-sm text-muted-foreground">{strings.text}</p>
            <a href={href} className={buttonVariants({ size: "md" })}>
              {strings.cta}
              <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

/** An export button a free plan can't use: the same place and label, a lock, a Pro badge, and a link to Pro. */
export function ProLockedLink({
  href,
  label,
  badge,
  className,
  testId,
}: {
  href: string;
  label: string;
  badge: string;
  className: string;
  testId?: string;
}) {
  return (
    <a href={href} className={className} data-testid={testId}>
      <Lock className="size-4" aria-hidden="true" />
      {label}
      <span className="rounded bg-primary/15 px-1.5 text-[11px] font-semibold text-primary">{badge}</span>
    </a>
  );
}
