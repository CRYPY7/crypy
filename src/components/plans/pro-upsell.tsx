import { ArrowRight, Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

export interface ProUpsellStrings {
  /** "Unlock more with CRYPY Pro". */
  title: string;
  /** What Pro adds at this spot. */
  text: string;
  /** "See Pro". */
  cta: string;
  /** "Pro" badge. */
  badge: string;
}

/**
 * The "Pro adds …" box (owner request 2026-12-05: visible and professional wherever a plan limit shows). Plain markup
 * with no hooks, so server and client components both use it; texts come in as props. `compact` for spots inside a
 * card (look-alike tokens list).
 */
export function ProUpsell({
  strings,
  href,
  compact = false,
  className,
}: {
  strings: ProUpsellStrings;
  href: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <aside
      data-plan-gate=""
      aria-label={strings.title}
      className={cn(
        "relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-primary/40 bg-primary/5 sm:flex-row sm:items-center",
        compact ? "p-3 sm:gap-3" : "p-4 sm:gap-4 sm:p-5",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid shrink-0 place-items-center rounded-xl bg-primary/15 text-primary",
          compact ? "size-8" : "size-10",
        )}
      >
        <Sparkles className={compact ? "size-4" : "size-5"} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("flex flex-wrap items-center gap-2 font-semibold", compact ? "text-sm" : "text-base")}>
          {strings.title}
          <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] leading-4 font-bold tracking-wide text-primary-foreground uppercase">
            {strings.badge}
          </span>
        </p>
        <p className={cn("mt-0.5 text-muted-foreground", compact ? "text-xs" : "text-sm")}>{strings.text}</p>
      </div>
      <a href={href} className={buttonVariants({ size: compact ? "lg" : "md" })}>
        {strings.cta}
        <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
      </a>
    </aside>
  );
}
