import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { BookOpen } from "lucide-react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { buttonVariants } from "@/components/ui/button-variants";
import { tcToolStatus } from "@/config/token-creator";
import { isLocale } from "@/i18n/locales";
import { pageAlternates } from "@/lib/metadata";
import { localePath, toolPath } from "@/lib/routes";
import type { GuideStrings } from "@/modules/tools/token-creator/strings";
import { ToolHero } from "@/modules/tools/token-creator/trust";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tools.token-creator.guide");
  // Kept out of search while the Token Creator is open on test networks only; indexed once it is live on a main network
  // (the same switch publishes the Learn guide "create-a-token").
  const live = tcToolStatus("factory") === "live";
  const locale = await localeParam();
  const alternates = isLocale(locale) ? pageAlternates(locale, "/token-creator/guide") : {};
  return {
    title: t("metaTitle"),
    description: t("intro"),
    ...alternates,
    // A language still in review stays out of search either way.
    robots: alternates.robots ?? { index: live, follow: true },
  };
}

/**
 * The Token Creator's beginner's guide: every choice of the create form and the steps after it, in plain words. Each
 * section has an id the "?" panels link to ("Learn more"). Static text only: no requests.
 */
export default async function TokenCreatorGuidePage() {
  const locale = await localeParam();
  if (!isLocale(locale)) notFound();
  const t = await getTranslations();
  const g = t.raw("tools.token-creator.guide") as GuideStrings;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Breadcrumbs
          label={t("nav.breadcrumb")}
          items={[
            { label: t("nav.home"), href: localePath(locale) },
            { label: t("tools.token-creator.name"), href: toolPath(locale, "token-creator") },
            { label: g.title },
          ]}
          path={localePath(locale, "/token-creator/guide")}
        />
        <ToolHero icon={<BookOpen className="size-6" />} title={g.title} intro={g.intro} />
        <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex flex-col gap-5">
            {g.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-border bg-card p-5 sm:p-6"
              >
                <h2 id={`${section.id}-title`} className="text-xl font-semibold">
                  {section.title}
                </h2>
                {section.text.map((paragraph) => (
                  <p key={paragraph} className="text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
            <section
              id="glossary"
              aria-labelledby="glossary-title"
              className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-border bg-card p-5 sm:p-6"
            >
              <h2 id="glossary-title" className="text-xl font-semibold">
                {g.glossaryTitle}
              </h2>
              <dl className="flex flex-col gap-3">
                {g.glossary.map((entry) => (
                  <div key={entry.term}>
                    <dt className="font-semibold">{entry.term}</dt>
                    <dd className="text-muted-foreground">{entry.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
          <div className="flex flex-col gap-4 lg:sticky lg:top-20">
            <nav aria-label={g.onThisPage} className="rounded-2xl border border-border bg-card p-5 text-sm">
              <h2 className="mb-3 font-semibold">{g.onThisPage}</h2>
              <ol className="flex flex-col gap-2">
                {[
                  ...g.sections.map((s) => ({ id: s.id, title: s.title })),
                  { id: "glossary", title: g.glossaryTitle },
                ].map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="text-primary hover:underline">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <Link
              href={localePath(locale, "/token-creator/new")}
              prefetch={false}
              className={buttonVariants({ size: "md" })}
            >
              {g.start}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
