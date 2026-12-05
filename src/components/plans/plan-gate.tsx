import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button-variants";
import { Notice } from "@/components/entity/entity-parts";
import { ProUpsell } from "./pro-upsell";
import { ProLocked } from "./pro-locked";
import { LIMITS, type Tier } from "@/lib/plans/plans";
import { localePath } from "@/lib/routes";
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

/** What Pro adds at this spot, with a button to the Pro page (see `ProUpsell`). */
export async function ProNote({
  locale,
  text,
  className,
  compact,
}: {
  locale: Locale;
  text: string;
  className?: string;
  compact?: boolean;
}) {
  const t = await getTranslations("plans.gate");
  return (
    <ProUpsell
      strings={{ title: t("proTitle"), text, cta: t("seePro"), badge: t("proTag") }}
      href={localePath(locale, "/pro")}
      compact={compact}
      className={className}
    />
  );
}

/** A whole section a free plan doesn't show: its title, a blurred placeholder and what Pro adds (see `ProLocked`). */
export async function ProLockedSection({
  locale,
  id,
  heading,
  text,
  shape,
  rows,
  className,
}: {
  locale: Locale;
  id: string;
  heading: string;
  text: string;
  shape?: "rows" | "chart";
  rows?: number;
  className?: string;
}) {
  const t = await getTranslations("plans.gate");
  return (
    <ProLocked
      id={id}
      heading={heading}
      strings={{ title: t("lockTitle"), text, cta: t("seePro"), badge: t("proTag") }}
      href={localePath(locale, "/pro")}
      shape={shape}
      rows={rows}
      className={className}
    />
  );
}
