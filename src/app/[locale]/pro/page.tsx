import type { Metadata } from "next";
import {
  ArrowRight,
  Calculator,
  CalendarClock,
  Check,
  ChevronDown,
  Coins,
  FileSearch,
  KeyRound,
  Minus,
  PenLine,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Tag,
  Wallet,
} from "lucide-react";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ProCheckout, type CheckoutStrings } from "@/components/pro/checkout";
import { ChooseProductButton, PlanCards, type PlanCardStrings } from "@/components/pro/plan-cards";
import { buttonVariants } from "@/components/ui/button-variants";
import { getChain } from "@/config/chains";
import { TREASURY_ADDRESS, payOptions } from "@/config/payments";
import { isLocale } from "@/i18n/locales";
import { LIMITS, type Limits, PRODUCTS, type Tier } from "@/lib/plans/plans";
import { pageAlternates } from "@/lib/metadata";
import { localePath } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** CRYPY Pro and the free limits (X-26, owner decision 2026-12-03; page redesigned 2026-12-03). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("pro");
  return { title: { absolute: t("seoTitle") }, description: t("seoDescription"), ...pageAlternates(locale, "/pro") };
}

const GROUPS: { id: "checks" | "scanning" | "tracking" | "exports"; rows: (keyof Limits)[] }[] = [
  {
    id: "checks",
    rows: [
      "deepChecksPerDay",
      "extraChains",
      "tokenView",
      "marketView",
      "fullDetails",
      "activityRows",
      "topHolders",
      "largeTransfers",
      "morePools",
      "scamClones",
      "statementsPerDay",
      "statementDays",
      "statementRows",
      "approvalHistoriesPerDay",
      "fullApprovalHistory",
      "txPreviewsPerDay",
      "contractReadsPerDay",
      "pastReadsPerDay",
      "writeTestsPerDay",
      "fullContractEvents",
      "blockLookupsPerDay",
      "siteChecksPerDay",
      "safeTransactions",
    ],
  },
  {
    id: "scanning",
    rows: [
      "serverScanWallets",
      "serverScansPerDay",
      "browserScanWallets",
      "savedLists",
      "discoverWallets",
      "discoveriesPerDay",
      "pastScans",
      "snapshotsPerDay",
      "fullHolderLists",
    ],
  },
  {
    id: "tracking",
    rows: [
      "portfolioWallets",
      "portfolioHistoryDays",
      "realizedPnlDays",
      "watchItems",
      "watchEveryMinutes",
      "largeTransferAlerts",
      "tokenWatchItems",
    ],
  },
  { id: "exports", rows: ["richExports", "activityExport", "activityOlderPages", "freeBatchRevoke"] },
];
const TRUST_ICONS = [Coins, CalendarClock, Wallet, ShieldCheck];
const FREE_ICONS = [FileSearch, KeyRound, PenLine, Wallet, Calculator, Tag];
const tiers: Tier[] = ["visitor", "free", "pro"];

export default async function ProPage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const number = new Intl.NumberFormat(locale);
  const usd = (cents: number, digits = 0) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(cents / 100);

  const month = PRODUCTS["pro-month"].cents;
  const year = PRODUCTS["pro-year"].cents;
  const percent = Math.round((1 - year / (month * 12)) * 100);
  const perMonth = usd(year / 12, 2);
  const credits = number.format(PRODUCTS["scan-credits"].scanCredits!);

  const cell = (tier: Tier, row: keyof Limits) => {
    const v = LIMITS[tier][row];
    if (typeof v === "boolean")
      return v ? (
        <Check className="mx-auto size-5 text-low" aria-label={t("pro.yes")} />
      ) : (
        <Minus className="mx-auto size-4 text-muted-foreground/60" aria-label={t("pro.no")} />
      );
    if (typeof v === "string") return t(`pro.values.${row}.${v}`);
    if (row === "extraChains")
      return v === Infinity ? t("pro.values.extraChains.all") : t("pro.values.extraChains.some", { count: v });
    if (row === "watchEveryMinutes")
      return LIMITS[tier].watchItems === 0 ? (
        <Minus className="mx-auto size-4 text-muted-foreground/60" aria-label={t("pro.no")} />
      ) : (
        t(tier === "pro" ? "pro.values.alertsAsap" : "pro.values.alertsHourly")
      );
    if (row === "activityRows")
      return v === Infinity ? t("pro.values.fullHistory") : t("pro.values.lastRows", { count: v });
    if (row === "deepChecksPerDay" && tier === "pro") return t("pro.unlimited");
    if (v === Infinity) return t("pro.unlimited");
    if (row === "watchItems" && v === 0) return <span className="text-muted-foreground">{t("pro.needsAccount")}</span>;
    if (v === 0) return <Minus className="mx-auto size-4 text-muted-foreground/60" aria-label={t("pro.no")} />;
    return number.format(v);
  };
  const cardStrings: PlanCardStrings = {
    billing: t("pro.billing"),
    monthly: t("pro.monthly"),
    yearly: t("pro.yearly"),
    save: t("pro.save", { percent }),
    freeName: t("pro.freeName"),
    freePrice: usd(0),
    freePeriod: t("pro.freePeriod"),
    freeText: t("pro.freeText"),
    freeFeatures: t.raw("pro.freeFeatures") as string[],
    freeCta: t("pro.freeCta"),
    proName: t("pro.proName"),
    proBadge: t("pro.proBadge"),
    proMonthPrice: usd(month),
    proYearPrice: usd(year),
    perMonth: t("pro.perMonth"),
    perYear: t("pro.perYear"),
    yearlyEquivalent: t("pro.yearlyEquivalent", { price: perMonth }),
    monthlyNote: t("pro.monthlyNote"),
    proText: t("pro.proText"),
    proFeatures: t.raw("pro.proFeatures") as string[],
    proBatchFeature: t("pro.proBatchFeature"),
    proCta: t("pro.proCta"),
  };
  const checkoutStrings = { ...(t.raw("pro.checkout") as CheckoutStrings) };
  checkoutStrings.productNotes = {
    "pro-month": t("pro.checkout.productNotes.pro-month"),
    "pro-year": t("pro.checkout.productNotes.pro-year", { perMonth, percent }),
    "scan-credits": t("pro.checkout.productNotes.scan-credits", { wallets: credits }),
    statement: t("pro.checkout.productNotes.statement"),
  };
  // The three things sold without a plan, kept apart from the Pro plan (owner request 2026-12-10).
  const outline = buttonVariants({ variant: "outline", size: "md" });
  const oneTime = [
    {
      id: "statement",
      Icon: ScrollText,
      price: usd(PRODUCTS.statement.cents, 2),
      values: undefined,
      proValues: { perDay: LIMITS.pro.statementsPerDay },
      action: (
        <ChooseProductButton product="statement" className={outline}>
          {t("pro.oneTime.statement.cta")}
        </ChooseProductButton>
      ),
    },
    {
      id: "credits",
      Icon: Coins,
      price: usd(PRODUCTS["scan-credits"].cents),
      values: { wallets: credits },
      proValues: { wallets: number.format(LIMITS.pro.serverScanWallets) },
      action: (
        <ChooseProductButton product="scan-credits" className={outline}>
          {t("pro.oneTime.credits.cta")}
        </ChooseProductButton>
      ),
    },
    {
      id: "revoke",
      Icon: KeyRound,
      price: usd(PRODUCTS["batch-revoke"].cents),
      values: undefined,
      proValues: undefined,
      action: (
        <a href={localePath(locale, "/tools/approval-checker")} className={outline}>
          {t("pro.oneTime.revoke.cta")}
        </a>
      ),
    },
  ] as const;
  const chainNames = [...new Set(payOptions.map((o) => o.chain))].map((c) => t(`chains.${c}`)).join(", ");
  const section = "mt-20 scroll-mt-20";
  const heading = "text-center text-2xl font-bold sm:text-3xl";
  const lead = "mx-auto mt-3 max-w-2xl text-center text-muted-foreground";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[{ label: t("nav.home"), href: localePath(locale) }, { label: t("pro.title") }]}
        path={localePath(locale, "/pro")}
      />

      <header className="relative mt-6 overflow-hidden rounded-3xl border bg-card px-6 py-12 text-center sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-primary)_0%,transparent_60%)] opacity-15"
        />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
            <Sparkles className="size-4" aria-hidden="true" />
            {t("pro.title")}
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl leading-tight font-bold sm:text-5xl">{t("pro.heroTitle")}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground sm:text-lg">{t("pro.intro")}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ChooseProductButton product="pro-year" className={buttonVariants({ size: "xl" })}>
              {t("pro.heroCta")}
              <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
            </ChooseProductButton>
            <a href="#one-time" className={buttonVariants({ variant: "outline", size: "xl" })}>
              {t("pro.oneTimeTitle")}
            </a>
          </div>
          <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {(t.raw("pro.trust") as string[]).map((line, i) => {
              const Icon = TRUST_ICONS[i] ?? ShieldCheck;
              return (
                <li key={line} className="flex items-center gap-2">
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  {line}
                </li>
              );
            })}
          </ul>
        </div>
      </header>

      <section aria-labelledby="pricing" className={section}>
        <h2 id="pricing" className={heading}>
          {t("pro.pricingTitle")}
        </h2>
        <p className={lead}>{t("pro.pricingText")}</p>
        <div className="mt-8">
          <PlanCards s={cardStrings} freeHref={localePath(locale, "/tools")} />
        </div>
        <p className="mt-5 text-center text-sm">
          <a href="#compare" className="font-medium text-primary underline underline-offset-4">
            {t("pro.compareCta")}
          </a>
        </p>
      </section>

      <section id="one-time" aria-labelledby="one-time-title" className={section}>
        <h2 id="one-time-title" className={heading}>
          {t("pro.oneTimeTitle")}
        </h2>
        <p className={lead}>{t("pro.oneTimeText")}</p>
        <ul className="mx-auto mt-8 grid max-w-4xl gap-4 md:grid-cols-3">
          {oneTime.map(({ id, Icon, price, values, proValues, action }) => (
            <li key={id} className="flex flex-col rounded-2xl border bg-card p-5" data-testid={`one-time-${id}`}>
              <h3 className="flex items-center gap-2 font-semibold">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                {t(`pro.oneTime.${id}.title`)}
              </h3>
              <p className="mt-3 flex flex-wrap items-baseline gap-1.5">
                <span className="text-2xl font-bold">{price}</span>
                <span className="text-sm text-muted-foreground">{t(`pro.oneTime.${id}.unit`, values)}</span>
              </p>
              <p className="mt-2 flex-1 text-sm text-muted-foreground">{t(`pro.oneTime.${id}.text`)}</p>
              <p className="mt-3 flex items-start gap-2 text-sm">
                <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                {t(`pro.oneTime.${id}.pro`, proValues)}
              </p>
              <div className="mt-4 flex flex-col">{action}</div>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-5 max-w-2xl text-center text-sm text-muted-foreground">
          {t("pro.oneTimeOften", { price: usd(month) })}
        </p>
      </section>

      <section id="buy" aria-labelledby="buy-title" className={section}>
        <h2 id="buy-title" className={heading}>
          {t("pro.buyTitle")}
        </h2>
        <p className={lead}>{t("pro.buyIntro", { chains: chainNames })}</p>
        <div className="mt-8">
          <ProCheckout
            strings={checkoutStrings}
            locale={locale}
            treasury={TREASURY_ADDRESS}
            options={payOptions.map((o) => ({
              chain: o.chain,
              coin: o.coin,
              symbol: o.symbol,
              chainName: t(`chains.${o.chain}`),
              explorer: getChain(o.chain)?.explorer.url ?? "",
            }))}
            prices={{
              "pro-month": month,
              "pro-year": year,
              "scan-credits": PRODUCTS["scan-credits"].cents,
              statement: PRODUCTS.statement.cents,
            }}
          />
        </div>
      </section>

      <section aria-labelledby="always-free" className={section}>
        <h2 id="always-free" className={heading}>
          {t("pro.alwaysFreeTitle")}
        </h2>
        <p className={lead}>{t("pro.alwaysFreeText")}</p>
        <ul className="mx-auto mt-8 grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(t.raw("pro.alwaysFreeItems") as string[]).map((item, i) => {
            const Icon = FREE_ICONS[i] ?? ShieldCheck;
            return (
              <li key={item} className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm font-medium">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-low/10 text-low">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                {item}
              </li>
            );
          })}
        </ul>
      </section>

      <section id="compare" aria-labelledby="compare-title" className={section}>
        <h2 id="compare-title" className={heading}>
          {t("pro.compareTitle")}
        </h2>
        <p className={lead}>{t("pro.compareText")}</p>
        <div
          className="mx-auto mt-8 max-w-4xl overflow-x-auto rounded-2xl border bg-card"
          tabIndex={0}
          role="group"
          aria-labelledby="compare-title"
        >
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className="p-2 text-start font-semibold sm:p-4">
                  {t("pro.feature")}
                </th>
                {tiers.map((tier) => (
                  <th
                    key={tier}
                    scope="col"
                    className={cn(
                      "w-16 p-2 text-center font-semibold sm:w-32 sm:p-4",
                      tier === "pro" && "bg-primary/10 text-primary",
                    )}
                  >
                    {t(`pro.tiers.${tier}`)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {t(`pro.tierNotes.${tier}`, { price: usd(month) })}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {GROUPS.map((group) => (
              <tbody key={group.id} className="divide-y border-b last:border-b-0">
                <tr className="bg-muted/40">
                  <th
                    scope="colgroup"
                    colSpan={4}
                    className="px-2 py-2 text-start text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-4"
                  >
                    {t(`pro.groups.${group.id}`)}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row}>
                    <th scope="row" className="px-2 py-3 text-start font-normal sm:px-4">
                      {t(`pro.rows.${row}`)}
                    </th>
                    {tiers.map((tier) => (
                      <td
                        key={tier}
                        className={cn("px-2 py-3 text-center sm:px-4", tier === "pro" && "bg-primary/5 font-semibold")}
                      >
                        {cell(tier, row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>

      <section aria-labelledby="faq" className={section}>
        <h2 id="faq" className={heading}>
          {t("pro.faqTitle")}
        </h2>
        <div className="mx-auto mt-8 flex max-w-3xl flex-col gap-3">
          {(t.raw("pro.faq") as { q: string; a: string }[]).map((item) => (
            <details key={item.q} className="group rounded-2xl border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 font-semibold [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="px-5 pb-5 text-sm text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-20 rounded-3xl border bg-card px-6 py-12 text-center">
        <h2 className="text-2xl font-bold sm:text-3xl">{t("pro.finalTitle")}</h2>
        <p className={lead}>{t("pro.finalText")}</p>
        <ChooseProductButton product="pro-year" className={cn(buttonVariants({ size: "xl" }), "mt-6")}>
          {t("pro.finalCta")}
          <ArrowRight aria-hidden="true" className="rtl:rotate-180" />
        </ChooseProductButton>
      </section>
    </div>
  );
}
