import { ToolFavourite } from "@/components/recent/tool-favourite";
import "server-only";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { BookOpen, CircleAlert } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { cn } from "@/lib/utils";
import { ToolIcon } from "@/components/tool-icon";
import { getChain } from "@/config/chains";
import { siteUrl } from "@/config/env";
import { TOKEN_CREATOR_CHAINS, TOKEN_CREATOR_FEES, tcContractDeployed } from "@/config/token-creator";
import { relatedTools } from "@/config/related-tools";
import { getGuides } from "@/content/learn";
import { type ToolDefinition, getTool } from "@/config/tools";
import type { Locale } from "@/i18n/locales";
import { ogImage } from "@/lib/og";
import { pageAlternates } from "@/lib/metadata";
import { learnPath, localePath, toolPath } from "@/lib/routes";

/**
 * Shared tool page: header, the working tool (when live), how-to, features, FAQ and structured data.
 * Working tools have their own route (app/[locale]/tools/<id>/) so each page downloads only its own tool code.
 */
export async function toolMetadata(id: string, locale: Locale): Promise<Metadata> {
  const tool = getTool(id);
  if (!tool) return {};
  const t = await getTranslations(`tools.${tool.id}`);
  // Search titles and descriptions use the words people search for; the page itself keeps the short tool name.
  return {
    title: t.has("seoTitle") ? { absolute: t("seoTitle") } : t("name"),
    description: t.has("seoDescription") ? t("seoDescription") : t("description"),
    ...pageAlternates(locale, `/tools/${tool.id}`),
    // A tool open on test networks only stays out of search; it is indexed the moment it is live on a main network
    // (its status follows the deployments in config/token-creator.ts).
    ...(tool.status === "testnet" ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * Structured-data price of a tool: the Token Creator and Token Lock charge a fixed on-chain fee (the owner-approved
 * amounts in config/token-creator.ts), offered only on the main networks where its contract is deployed; every other
 * tool is free to use.
 */
function toolPrice(id: string): { isAccessibleForFree: true } | { isAccessibleForFree: false; offers?: object[] } {
  const kinds =
    id === "token-creator" ? (["standard", "tax"] as const) : id === "token-lock" ? (["lock"] as const) : [];
  if (kinds.length === 0) return { isAccessibleForFree: true };
  const contract = id === "token-lock" ? "lock" : "factory";
  const offers = TOKEN_CREATOR_CHAINS.flatMap((key) => {
    if (!tcContractDeployed(key, contract)) return [];
    const fees = TOKEN_CREATOR_FEES[key];
    const chain = getChain(key);
    if (!fees || !chain) return [];
    return kinds.map((kind) => ({
      "@type": "Offer",
      name: `${kind === "lock" ? "Lock" : kind === "tax" ? "Tax token" : "Standard token"} on ${chain.name}`,
      price: fees[kind],
      priceCurrency: chain.nativeSymbol,
    }));
  });
  return offers.length > 0 ? { isAccessibleForFree: false, offers } : { isAccessibleForFree: false };
}

/** Open Graph image for a tool. Latin font only for now: English text until reviewed non-Latin fonts ship (M9). */
export async function toolOgImage(id: string) {
  const tool = getTool(id);
  const t = await getTranslations({ locale: "en" });
  if (!tool) return ogImage({ eyebrow: "CRYPY", title: t("meta.title"), subtitle: t("meta.description") });
  return ogImage({
    eyebrow: t(`categories.${tool.category}`),
    title: t(`tools.${tool.id}.question`),
    subtitle: t(`tools.${tool.id}.description`),
  });
}

/** Tools that never send what you type anywhere (the timestamp converter reads block times from the chain). */
const BROWSER_ONLY: readonly string[] = ["unit-converter", "hex-converter", "address-formatter", "tx-decoder"];

export async function ToolPage({
  tool,
  locale,
  children,
  wide = false,
  extra,
}: {
  tool: ToolDefinition;
  locale: Locale;
  /** The working tool, for live tools. */
  children?: ReactNode;
  /** Wide tools (tables) use the full content width; reading text stays at a comfortable width. */
  wide?: boolean;
  /** Shown under the tool (or under the "not live yet" note), e.g. a fee table; for live and coming tools alike. */
  extra?: ReactNode;
}) {
  const t = await getTranslations();
  const features = t.raw(`tools.${tool.id}.features`) as string[];
  const howTo = t.has(`tools.${tool.id}.howTo`) ? (t.raw(`tools.${tool.id}.howTo`) as string[]) : [];
  // Longer background for tools whose page was thin (task 9): when to use it, what it supports, how it differs.
  const about = t.has(`tools.${tool.id}.about`)
    ? (t.raw(`tools.${tool.id}.about`) as { heading: string; paragraphs: string[] })
    : null;
  const faq = t.has(`tools.${tool.id}.faq`) ? (t.raw(`tools.${tool.id}.faq`) as { q: string; a: string }[]) : [];
  // Beta tools work but have a named part still missing (the tool itself says which).
  // "testnet" tools work too (on test networks only, with a note below); their working parts come as `extra`.
  const open = tool.status === "live" || tool.status === "beta" || tool.status === "testnet";
  const live = open && Boolean(children);
  // Guides that lead to this tool, and the next useful tools (SEO_ROADMAP.md, Phase 2).
  const guides = getGuides(locale).filter((guide) => guide.tool === tool.id || guide.alsoTools?.includes(tool.id));

  const url = (path: string) => new URL(localePath(locale, path), siteUrl).toString();
  return (
    <article className={cn("mx-auto px-4 py-10 sm:px-6", wide ? "max-w-7xl" : "max-w-3xl")}>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: t("meta.siteName"), item: url("") },
              { "@type": "ListItem", position: 2, name: t("toolPage.backToTools"), item: url("/tools") },
              { "@type": "ListItem", position: 3, name: t(`tools.${tool.id}.name`), item: url(`/tools/${tool.id}`) },
            ],
          },
          {
            "@context": "https://schema.org",
            "@type": "WebApplication",
            name: t(`tools.${tool.id}.name`),
            description: t(`tools.${tool.id}.description`),
            url: url(`/tools/${tool.id}`),
            applicationCategory: "FinanceApplication",
            operatingSystem: "Web",
            inLanguage: locale,
            ...toolPrice(tool.id),
          },
          ...(faq.length > 0
            ? [
                {
                  "@context": "https://schema.org",
                  "@type": "FAQPage",
                  mainEntity: faq.map((item) => ({
                    "@type": "Question",
                    name: item.q,
                    acceptedAnswer: { "@type": "Answer", text: item.a },
                  })),
                },
              ]
            : []),
        ]}
      />
      <Link
        prefetch={false}
        data-intent-prefetch=""
        href={localePath(locale, "/tools")}
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
          ←
        </span>{" "}
        {t("toolPage.backToTools")}
      </Link>

      <header className="mt-6 flex flex-wrap items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary">
          <ToolIcon name={tool.icon} className="size-7" />
        </span>
        <div>
          <p className="text-sm font-semibold tracking-wider text-muted-foreground uppercase">
            {t(`categories.${tool.category}`)}
          </p>
          {/* The heading uses the phrase people search for when it differs from the short tool name (task 9). */}
          <h1 className="text-3xl font-bold sm:text-4xl">
            {t.has(`tools.${tool.id}.h1`) ? t(`tools.${tool.id}.h1`) : t(`tools.${tool.id}.name`)}
          </h1>
          <p className="mt-2 text-lg text-muted-foreground">{t(`tools.${tool.id}.question`)}</p>
        </div>
        <ToolFavourite id={tool.id} add={t("toolPage.favouriteAdd")} remove={t("toolPage.favouriteRemove")} />
      </header>

      <p className="mt-6 max-w-3xl text-base">{t(`tools.${tool.id}.description`)}</p>
      {tool.status === "testnet" && (
        <div role="status" className="mt-6 flex gap-3 rounded-xl border border-high/40 bg-high/10 p-5">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-high" aria-hidden="true" />
          <div>
            <h2 className="font-sans text-base font-semibold">{t("toolPage.testnetTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("toolPage.testnetText")}</p>
          </div>
        </div>
      )}
      {live ? (
        <>
          {BROWSER_ONLY.includes(tool.id) && (
            <p className="mt-2 text-sm text-muted-foreground">{t("toolPage.runsLocally")}</p>
          )}
          <section className="mt-6" aria-label={t(`tools.${tool.id}.name`)}>
            {children}
          </section>
        </>
      ) : open ? null : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("common.youNeed")} <span className="text-foreground">{t(`tools.${tool.id}.input`)}</span>
          </p>
          {tool.requiresAccount && (
            <p className="mt-1 text-sm text-muted-foreground">{t("toolPage.requiresAccount")}</p>
          )}
          <div role="status" className="mt-8 flex gap-3 rounded-xl border border-border-strong bg-card p-5">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-high" aria-hidden="true" />
            <div>
              <h2 className="font-sans text-base font-semibold">{t("toolPage.notLiveTitle")}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t.has(`tools.${tool.id}.notLive`)
                  ? t(`tools.${tool.id}.notLive`)
                  : t("toolPage.notLiveText", { milestone: tool.milestone })}
              </p>
            </div>
          </div>
        </>
      )}
      {extra}

      {howTo.length > 0 && (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xl font-semibold">{t("toolPage.howToUse")}</h2>
          <ol className="mt-3 flex list-decimal flex-col gap-2 ps-5">
            {howTo.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      <section className="mt-10 max-w-3xl">
        <h2 className="text-xl font-semibold">{t("toolPage.whatYouGet")}</h2>
        <ul className="mt-3 flex list-disc flex-col gap-2 ps-5">
          {features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      </section>

      {about && (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xl font-semibold">{about.heading}</h2>
          <div className="mt-3 flex flex-col gap-3">
            {about.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </section>
      )}

      {faq.length > 0 && (
        <section className="mt-10 max-w-3xl">
          <h2 className="text-xl font-semibold">{t("toolPage.faq")}</h2>
          <div className="mt-3 flex flex-col gap-2">
            {faq.map((item) => (
              <details key={item.q} className="group rounded-xl border border-border bg-card px-4 py-3">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-3">
                    {item.q}
                    <span
                      aria-hidden="true"
                      className="text-muted-foreground transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-2 text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {guides.length > 0 && (
        <section className="mt-10 max-w-3xl" aria-labelledby="learn-more">
          <h2 id="learn-more" className="text-xl font-semibold">
            {t("learn.learnMore")}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {guides.map((guide) => (
              <li key={guide.slug}>
                <Link
                  prefetch={false}
                  data-intent-prefetch=""
                  href={learnPath(locale, guide.slug)}
                  className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 hover:border-border-strong"
                >
                  <BookOpen className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{guide.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("learn.readTime", { minutes: guide.minutes })}
                    </span>
                  </span>
                  <span aria-hidden="true" className="ms-auto text-muted-foreground rtl:-scale-x-100">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10 max-w-3xl" aria-labelledby="related-tools">
        <h2 id="related-tools" className="text-xl font-semibold">
          {t("learn.relatedTools")}
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {relatedTools[tool.id].map((id) => {
            const related = getTool(id);
            return (
              <li key={id}>
                <Link
                  prefetch={false}
                  data-intent-prefetch=""
                  href={toolPath(locale, id)}
                  className="flex h-full flex-col gap-2 rounded-xl border bg-card p-4 hover:border-border-strong"
                >
                  {related && <ToolIcon name={related.icon} className="size-5 text-primary" />}
                  <span className="font-semibold">{t(`tools.${id}.name`)}</span>
                  <span className="line-clamp-3 text-sm text-muted-foreground">{t(`tools.${id}.description`)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </article>
  );
}
