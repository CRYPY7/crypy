import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BadgeCheck, BookOpen, CircleCheck, FileText, Gift, Lock, ShieldCheck } from "lucide-react";
import { UniversalSearch } from "@/components/search/universal-search";
import { getSearchStrings } from "@/components/search/search-strings";
import { ChainIcon } from "@/components/chain-icon";
import { GasWidget } from "@/components/home/gas-widget";
import { RecentList } from "@/components/recent/recent";
import { chains } from "@/config/chains";
import { ToolIcon } from "@/components/tool-icon";
import { ToolsGrid } from "@/components/tools/tools-grid";
import { buttonVariants } from "@/components/ui/button-variants";
import { UseMyWalletLink } from "@/wallets/connect-button";
import { isLocale } from "@/i18n/locales";
import { learnPath, localePath, toolPath } from "@/lib/routes";
import { JsonLd } from "@/components/seo/json-ld";
import { siteUrl } from "@/config/env";
import { getCategoryLabels, getToolViews, type ToolView } from "@/lib/tools-view";
import { pageAlternates } from "@/lib/metadata";
import { getGuides } from "@/content/learn";
import { TOKEN_CREATOR_AUDITS, TOKEN_CREATOR_FEES, tcToolStatus } from "@/config/token-creator";
import { PRODUCTS } from "@/lib/plans/plans";
import { rankPopular } from "@/lib/home/popular";
import { popularSummaries } from "@/server/outcomes/popular";
import { platformVerifiedOnBscScan } from "@/server/token-creator/explorer-badge";
import { cn } from "@/lib/utils";

const goalStyle: Record<string, string> = {
  security: "bg-critical/12 text-critical",
  wallet: "bg-primary/12 text-primary",
  network: "bg-low/12 text-low",
  monitoring: "bg-high/12 text-high",
  developer: "bg-primary/12 text-primary",
};

/** "What do you want to do?": six everyday tasks (owner request 2026-12-09: one balanced 3 × 2 grid). */
const TASKS = [
  "token-security",
  "approval-checker",
  "balance-scanner",
  "tx-checker",
  "site-checker",
  "portfolio",
] as const;

const LAUNCH = ["token-creator", "token-lock", "add-liquidity"] as const;

/** Example searches under the hero box (real, public things anyone may look up). */
const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await localeParam();
  if (!isLocale(locale)) return {};
  const t = await getTranslations("seo");
  return { title: { absolute: t("homeTitle") }, ...pageAlternates(locale) };
}

export default async function HomePage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();

  const t = await getTranslations();
  const [tools, categories, searchStrings] = await Promise.all([
    getToolViews(locale),
    getCategoryLabels(),
    getSearchStrings(),
  ]);
  const byId = new Map(tools.map((tool) => [tool.id, tool]));
  const tasks = TASKS.map((id) => byId.get(id)).filter((tool): tool is ToolView => !!tool);
  const launch = LAUNCH.map((id) => byId.get(id)).filter((tool): tool is ToolView => !!tool);
  const guides = getGuides(locale).slice(0, 3);
  const faq = t.raw("home.faq.items") as { q: string; a: string }[];
  const fees = TOKEN_CREATOR_FEES.bsc;
  const factoryLive = tcToolStatus("factory") === "live";
  const count = new Intl.NumberFormat(locale);
  const usd = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: 2 }).format(cents / 100);

  const trust = [
    { icon: Lock, title: t("home.trust.seedTitle"), text: t("home.trust.seedText") },
    { icon: ShieldCheck, title: t("home.trust.connectTitle"), text: t("home.trust.connectText") },
    { icon: FileText, title: t("home.trust.sourceTitle"), text: t("home.trust.sourceText") },
    { icon: Gift, title: t("home.trust.freeTitle"), text: t("home.trust.freeText") },
  ];
  const chips = [
    { label: "vitalik.eth", href: localePath(locale, "/search?q=vitalik.eth"), technical: true },
    { label: t("home.chips.usdt"), href: localePath(locale, `/token/bsc/${USDT_BSC}`) },
    { label: t("home.chips.approvals"), href: toolPath(locale, "approval-checker") },
    { label: t("home.chips.site"), href: toolPath(locale, "site-checker") },
  ];

  const home = new URL(`/${locale}`, siteUrl).toString();
  const h2 = "text-2xl font-semibold sm:text-3xl";
  const section = "mx-auto max-w-7xl px-4 py-10 sm:px-6";
  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: t("meta.siteName"),
            url: home,
            inLanguage: locale,
            description: t("meta.description"),
            potentialAction: {
              "@type": "SearchAction",
              target: { "@type": "EntryPoint", urlTemplate: `${home}/search?q={search_term_string}` },
              "query-input": "required name=search_term_string",
            },
          },
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: t("meta.siteName"),
            url: siteUrl.toString(),
            logo: new URL("/icons/icon-512.png", siteUrl).toString(),
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            inLanguage: locale,
            mainEntity: faq.map((item) => ({
              "@type": "Question",
              name: item.q,
              acceptedAnswer: { "@type": "Answer", text: item.a },
            })),
          },
        ]}
      />
      <section data-page="home" className="mx-auto max-w-4xl px-4 pt-14 pb-8 text-center sm:px-6 md:pt-20">
        <p className="mb-4 text-xs font-semibold tracking-widest text-primary uppercase sm:text-sm">
          {t("home.eyebrow")}
        </p>
        <h1 className="text-balance text-4xl leading-tight font-bold tracking-tight sm:text-5xl">{t("home.title")}</h1>
        <p className="mx-auto mt-5 max-w-2xl text-pretty text-base text-muted-foreground sm:text-lg">
          {t("home.subtitle")}
        </p>

        <UniversalSearch
          strings={searchStrings}
          locale={locale}
          className="mx-auto mt-9 max-w-3xl text-start"
          formLabel={t("search.label")}
        />

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
          <span>{t("home.chips.label")}</span>
          {chips.map((chip) => (
            <Link
              prefetch={false}
              data-intent-prefetch=""
              key={chip.href}
              href={chip.href}
              className={cn(
                "rounded-full bg-muted px-2.5 text-foreground hover:text-primary",
                chip.technical && "technical",
              )}
            >
              {chip.label}
            </Link>
          ))}
          <UseMyWalletLink label={t("wallet.useMyWallet")} locale={locale} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
          <span>{t("home.worksOn")}</span>
          {chains.map((chain) => (
            <span key={chain.key} className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <ChainIcon chain={chain.key} size={18} />
              {t(`chains.${chain.key}`)}
            </span>
          ))}
        </div>
        <RecentList title={t("nav.recent")} clear={t("nav.clearRecent")} locale={locale} />
      </section>

      <section aria-label={t("home.trust.label")} className="mx-auto max-w-7xl px-4 pb-4 sm:px-6">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {trust.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3 rounded-xl border p-4">
              <Icon className="mt-0.5 size-5 shrink-0 text-low" aria-hidden="true" />
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="block text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="goals-title" className={section}>
        <h2 id="goals-title" className={h2}>
          {t("home.goals.title")}
        </h2>
        <p className="mt-1 mb-5 text-muted-foreground">{t("home.goals.subtitle")}</p>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="home-tasks">
          {tasks.map((tool) => (
            <li key={tool.id}>
              <Link
                prefetch={false}
                data-intent-prefetch=""
                href={tool.href}
                className="flex h-full gap-4 rounded-2xl border border-border-strong bg-card p-5 transition-colors hover:border-primary/60"
              >
                <span
                  className={`grid size-12 shrink-0 place-items-center rounded-xl ${goalStyle[tool.category] ?? "bg-muted"}`}
                >
                  <ToolIcon name={tool.icon} className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-heading text-lg leading-snug font-semibold">{tool.question}</span>
                  <span className="text-sm text-muted-foreground">{tool.description}</span>
                  <span className="mt-auto pt-1 text-sm font-semibold text-primary">
                    {tool.cta}{" "}
                    <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
                      →
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {launch.length === 3 && (
        <section aria-labelledby="launch-title" className={section}>
          <div className="rounded-2xl border bg-card p-5 sm:p-6" data-testid="home-launch">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <h2 id="launch-title" className={h2}>
                  {t("home.launch.title")}
                </h2>
                <p className="mt-2 text-muted-foreground">{t("home.launch.text")}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                {factoryLive && (
                  <Suspense fallback={<VerifiedBadge text={t("home.launch.verified")} />}>
                    <ExplorerVerifiedBadge sourcify={t("home.launch.verified")} both={t("home.launch.verifiedBoth")} />
                  </Suspense>
                )}
                {TOKEN_CREATOR_AUDITS.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-low/10 px-2.5 py-0.5 font-medium text-low">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    {t("home.launch.audited")}
                  </span>
                )}
              </div>
            </div>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {launch.map((tool, index) => (
                <li key={tool.id}>
                  <Link
                    prefetch={false}
                    data-intent-prefetch=""
                    href={tool.href}
                    className="flex h-full flex-col gap-2 rounded-xl border bg-background p-4 transition-colors hover:border-primary/60"
                  >
                    <span className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 font-semibold text-primary">
                        {index + 1}
                      </span>
                      <span className="font-heading text-lg font-semibold">{tool.name}</span>
                      {tool.status !== "live" && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {tool.statusLabel}
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-muted-foreground">{tool.description}</span>
                  </Link>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
              {fees && (
                <p className="text-muted-foreground">
                  {t("home.launch.fees", { create: fees.standard, lock: fees.lock })}
                </p>
              )}
              <Link
                prefetch={false}
                data-intent-prefetch=""
                href={learnPath(locale, factoryLive ? "create-a-token" : "liquidity-lock")}
                className="inline-flex items-center gap-1.5 font-semibold text-primary"
              >
                <BookOpen className="size-4" aria-hidden="true" />
                {t(factoryLive ? "home.launch.learn" : "home.launch.learnLock")}
              </Link>
            </div>
          </div>
        </section>
      )}

      <section aria-labelledby="popular-title" className={section}>
        <h2 id="popular-title" className={cn(h2, "mb-5")}>
          {t("home.popular.title")}
        </h2>
        <Suspense fallback={<PopularTiles tools={rankPopular([], new Set(byId.keys())).map((id) => byId.get(id)!)} />}>
          <Popular tools={tools} />
        </Suspense>
        {/* Space kept for the gas line, which loads after the page. */}
        <div className="mt-6 flex min-h-[9.625rem] items-start justify-center sm:min-h-[6.125rem] lg:min-h-[4.375rem]">
          <GasWidget
            locale={locale}
            href={localePath(locale, "/tools/gas-tracker")}
            labels={{
              title: t("home.gas.title"),
              send: t.raw("home.gas.send") as string,
              open: t("home.gas.open"),
              gwei: t.raw("home.gas.gwei") as string,
            }}
          />
        </div>
      </section>

      <section aria-labelledby="all-tools-title" className={section}>
        <h2 id="all-tools-title" className={cn(h2, "mb-4")}>
          {t("home.allTools.title", { count: tools.length })}
        </h2>
        <ToolsGrid
          tools={tools}
          categories={categories}
          initial={12}
          strings={{
            all: t("categories.all"),
            filterLabel: t("home.allTools.filterLabel"),
            youNeed: t("common.youNeed"),
            open: t("common.open"),
            showAll: t("home.allTools.showAll", { count: tools.length }),
            showLess: t("home.allTools.showLess"),
          }}
        />
        {/* Task 9: every tool, by category, as plain links (the cards above show 12 until expanded). Balanced
            columns (as many 15rem columns as fit: 3 on desktop, 2 on tablet, 1 on phone), one tool per line. Inline
            column styles keep the shared CSS within its budget. */}
        <nav
          aria-label={t("home.allTools.byCategory")}
          data-testid="tools-by-category"
          className="mt-8 text-sm"
          style={{ columnWidth: "15rem", columnGap: "2rem" }}
        >
          {categories.map((category) => {
            const inCategory = tools.filter((tool) => tool.category === category.id && tool.status !== "soon");
            if (inCategory.length === 0) return null;
            return (
              <div key={category.id} className="pb-6" style={{ breakInside: "avoid" }}>
                <h3 className="font-sans text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {category.label} · {count.format(inCategory.length)}
                </h3>
                <ul className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
                  {inCategory.map((tool) => (
                    <li key={tool.id}>
                      <Link prefetch={false} href={tool.href} className="hover:text-foreground">
                        {tool.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
      </section>

      <section aria-labelledby="plans-title" className={section}>
        <h2 id="plans-title" className={h2}>
          {t("home.plans.title")}
        </h2>
        <p className="mt-1 mb-5 text-muted-foreground">{t("home.plans.text")}</p>
        <div className="grid gap-4 md:grid-cols-2" data-testid="home-plans">
          {(["free", "pro"] as const).map((tier) => (
            <div
              key={tier}
              className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-5", tier === "pro" && "border-primary")}
            >
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-heading text-xl font-semibold">{t(`pro.${tier}Name`)}</span>
                <span className="text-sm text-muted-foreground">
                  {tier === "free"
                    ? t("home.plans.freePrice")
                    : t("pro.yearlyEquivalent", { price: usd(PRODUCTS["pro-year"].cents / 12) })}
                </span>
              </p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {(t.raw(`pro.${tier}Features`) as string[]).slice(0, 4).map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <Link
          prefetch={false}
          data-intent-prefetch=""
          href={localePath(locale, "/pro")}
          className={cn(buttonVariants({ variant: "outline", size: "md" }), "mt-4")}
        >
          {t("pro.compareCta")}
        </Link>
      </section>

      <section aria-labelledby="learn-title" className={section}>
        <h2 id="learn-title" className={h2}>
          {t("home.faq.title")}
        </h2>
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="mb-3 font-semibold">{t("home.faq.guides")}</h3>
            <ul className="flex flex-col gap-3">
              {guides.map((guide) => (
                <li key={guide.slug}>
                  <Link
                    prefetch={false}
                    data-intent-prefetch=""
                    href={learnPath(locale, guide.slug)}
                    className="flex items-start gap-3 rounded-xl border bg-card p-4 transition-colors hover:border-primary/60"
                  >
                    <BookOpen className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">{guide.title}</span>
                      <span className="text-sm text-muted-foreground">{guide.summary}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              prefetch={false}
              data-intent-prefetch=""
              href={learnPath(locale)}
              className="mt-3 inline-block text-sm font-semibold text-primary"
            >
              {t("home.faq.allGuides")}{" "}
              <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
                →
              </span>
            </Link>
          </div>
          <div>
            <h3 className="mb-3 font-semibold">{t("home.faq.questions")}</h3>
            <div className="divide-y rounded-xl border bg-card" data-testid="home-faq">
              {faq.map((item) => (
                <details key={item.q} className="group px-4 py-3">
                  <summary className="cursor-pointer font-medium">{item.q}</summary>
                  <p className="mt-2 text-sm text-muted-foreground">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

/** Popular tools by visitor use (last 30 days, refreshed hourly), filled up with a fixed list. */
async function Popular({ tools }: { tools: ToolView[] }) {
  const byId = new Map(tools.map((tool) => [tool.id, tool]));
  const ids = rankPopular(await popularSummaries(), new Set(byId.keys()));
  return <PopularTiles tools={ids.map((id) => byId.get(id)!)} />;
}

function PopularTiles({ tools }: { tools: ToolView[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="home-popular">
      {tools.map((tool) => (
        <li key={tool.id}>
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={tool.href}
            className="flex h-full items-center gap-3 rounded-xl border bg-card p-3 text-sm font-medium transition-colors hover:border-primary/60"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ToolIcon name={tool.icon} className="size-5" />
            </span>
            <span className="min-w-0 flex-1">{tool.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Verified on Sourcify and BscScan" only when a cached BscScan check confirms all four contracts. */
async function ExplorerVerifiedBadge({ sourcify, both }: { sourcify: string; both: string }) {
  return <VerifiedBadge text={(await platformVerifiedOnBscScan()) ? both : sourcify} />;
}

function VerifiedBadge({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-low/10 px-2.5 py-0.5 font-medium text-low">
      <BadgeCheck className="size-4" aria-hidden="true" />
      {text}
    </span>
  );
}
