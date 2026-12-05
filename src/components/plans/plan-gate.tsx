import Link from "next/link";
import { Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button-variants";
import { Notice } from "@/components/entity/entity-parts";
import { LIMITS, type Tier } from "@/lib/plans/plans";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { Locale } from "@/i18n/locales";

/**
 * Plan limits on pages (owner decision 2026-12-05). Server components: the texts come from `plans.gate`.
 * `DailyLimitNotice`: today's deep checks are used up. `ProNote`: one line saying what Pro adds at this spot.
 */
export async function DailyLimitNotice({
  locale,
  tier,
  perDay,
  hours,
}: {
  locale: Locale;
  tier: Tier;
  perDay: number;
  /** Hours until the allowance starts again (00:00 UTC). */
  hours: number;
}) {
  const t = await getTranslations("plans.gate");
  return (
    <Notice tone="warning" title={t("dailyTitle", { count: perDay })}>
      <p>{t("dailyText", { hours })}</p>
      <p className="mt-1">
        {tier === "visitor" ? t("dailyVisitor", { free: LIMITS.free.deepChecksPerDay }) : t("dailyFree")}
      </p>
      <span className="mt-3 flex flex-wrap gap-2">
        <Link href={localePath(locale, "/pro")} prefetch={false} className={buttonVariants({ size: "md" })}>
          {t("seePro")}
        </Link>
        {tier === "visitor" && (
          <Link
            href={localePath(locale, "/account")}
            prefetch={false}
            className={buttonVariants({ size: "md", variant: "outline" })}
          >
            {t("signIn")}
          </Link>
        )}
      </span>
    </Notice>
  );
}

/** A short "Pro adds …" line with a link to the Pro page. */
export async function ProNote({ locale, text, className }: { locale: Locale; text: string; className?: string }) {
  const t = await getTranslations("plans.gate");
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground",
        className,
      )}
      data-plan-gate=""
    >
      <Sparkles aria-hidden="true" className="size-4 shrink-0 text-primary" />
      <span>{text}</span>
      <Link
        href={localePath(locale, "/pro")}
        prefetch={false}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {t("seePro")}
      </Link>
    </p>
  );
}
