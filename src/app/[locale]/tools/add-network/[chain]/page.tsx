import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { siteUrl } from "@/config/env";
import { isLocale } from "@/i18n/locales";
import { CHAINLIST_SOURCE } from "@/lib/chainlist/build";
import { pageAlternates } from "@/lib/metadata";
import { localePath, toolPath } from "@/lib/routes";
import { ChainDetails } from "@/modules/tools/add-network/chain-details";
import { ChainMark, shownChain } from "@/modules/tools/add-network/shared";
import { addNetworkStrings, supportedNetworks } from "@/modules/tools/add-network/workspace";
import { chainListDate, popularBySlug, popularChains } from "@/server/chainlist/list";

/** Add Network pages for the 50 popular networks (task 7): /tools/add-network/bnb-chain, … */
export function generateStaticParams() {
  return popularChains.map((chain) => ({ chain: chain.slug }));
}

async function resolve(slug: string) {
  const entry = popularBySlug(slug);
  if (!entry) return null;
  const supported = await supportedNetworks();
  return { chain: shownChain(entry, new Map(supported.map((n) => [n.id, n]))), supported };
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/tools/add-network/[chain]">): Promise<Metadata> {
  const [{ chain: slug }, locale] = await Promise.all([params, localeParam()]);
  const found = await resolve(slug);
  if (!isLocale(locale) || !found) return {};
  const t = await getTranslations();
  const values = { name: found.chain.name, id: found.chain.id, symbol: found.chain.currency.symbol };
  const title = t("utilities.addNetwork.page.seoTitle", values);
  return {
    // Long network names: the shorter title, so search results don't cut it off.
    title: { absolute: title.length > 60 ? t("utilities.addNetwork.page.seoTitleShort", values) : title },
    description: t("utilities.addNetwork.page.seoDescription", values),
    ...pageAlternates(locale, `/tools/add-network/${slug}`),
  };
}

export default async function AddNetworkChainPage({ params }: PageProps<"/[locale]/tools/add-network/[chain]">) {
  const [{ chain: slug }, locale] = await Promise.all([params, localeParam()]);
  const found = await resolve(slug);
  if (!isLocale(locale) || !found) notFound();
  const { chain, supported } = found;
  const t = await getTranslations();
  const strings = await addNetworkStrings();
  const values = { name: chain.name, id: chain.id, symbol: chain.currency.symbol };
  const toolName = t("tools.add-network.name");
  const url = (path: string) => new URL(localePath(locale, path), siteUrl).toString();
  const keys = new Map(supported.map((n) => [n.id, n.key]));
  const names = new Map(supported.map((n) => [n.id, n.name]));
  const others = popularChains.filter((c) => c.id !== chain.id).slice(0, 12);
  const steps = t.raw("utilities.addNetwork.page.steps") as string[];
  // Task 9: real per-network content from the network list (settings to type by hand, an FAQ), so each page answers
  // "<network> RPC URL / chain ID" searches with this network's own data.
  const rpc = chain.rpcs[0];
  const explorer = chain.explorers[0]?.url;
  const faqValues = {
    ...values,
    hex: `0x${chain.id.toString(16)}`,
    currency: chain.currency.name,
    rpc: rpc ?? "—",
    explorer: explorer ?? "—",
  };
  const faq = (["chainId", "rpc", "fee", "explorer"] as const).map((key) => ({
    q: t(`utilities.addNetwork.page.faq.${key}Q`, faqValues),
    a: t(`utilities.addNetwork.page.faq.${key}A`, faqValues),
  }));
  const manual: [string, string, boolean][] = [
    [t("utilities.addNetwork.page.manual.name"), chain.name, false],
    [t("utilities.addNetwork.page.manual.rpc"), rpc ?? "—", true],
    [t("utilities.addNetwork.page.manual.chainId"), String(chain.id), true],
    [t("utilities.addNetwork.page.manual.symbol"), chain.currency.symbol, true],
    [t("utilities.addNetwork.page.manual.explorer"), explorer ?? "—", true],
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: t("meta.siteName"), item: url("") },
              { "@type": "ListItem", position: 2, name: toolName, item: url("/tools/add-network") },
              { "@type": "ListItem", position: 3, name: chain.name, item: url(`/tools/add-network/${slug}`) },
            ],
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((item) => ({
              "@type": "Question",
              name: item.q,
              acceptedAnswer: { "@type": "Answer", text: item.a },
            })),
          },
        ]}
      />
      <Breadcrumbs
        label={t("nav.breadcrumb")}
        items={[
          { label: t("nav.home"), href: localePath(locale) },
          { label: toolName, href: toolPath(locale, "add-network") },
          { label: chain.name },
        ]}
      />
      <header className="mt-4 flex items-center gap-4">
        <ChainMark chain={chain} keyOf={(id) => keys.get(id)} />
        <div>
          <h1 className="text-3xl leading-tight font-bold sm:text-4xl">
            {t("utilities.addNetwork.page.title", values)}
          </h1>
          <p className="mt-1 text-muted-foreground">{t("utilities.addNetwork.page.intro", values)}</p>
        </div>
      </header>

      <section className="mt-6 rounded-2xl border bg-card p-4 sm:p-6" aria-labelledby="network-details">
        <h2 id="network-details" className="sr-only">
          {chain.name}
        </h2>
        <ChainDetails chain={chain} {...strings} />
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="how-add" className="flex flex-col gap-3">
          <h2 id="how-add" className="text-2xl font-bold">
            {t("utilities.addNetwork.page.howTitle", values)}
          </h2>
          <ol className="flex list-decimal flex-col gap-2 ps-5">
            {steps.map((step) => (
              <li key={step} className="leading-relaxed">
                {step.replace(/\{name\}/g, chain.name)}
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">{strings.s.safety}</p>
          <h2 id="manual" className="mt-6 text-2xl font-bold">
            {t("utilities.addNetwork.page.manual.title", values)}
          </h2>
          <p>{t("utilities.addNetwork.page.manual.intro", values)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border bg-card p-4 text-sm">
            {manual.map(([label, value, technical]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className={technical ? "technical min-w-0 break-all" : "min-w-0"}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            {t(chain.l2 ? "utilities.addNetwork.page.aboutL2" : "utilities.addNetwork.page.aboutL1", faqValues)}
          </p>
          <h2 className="mt-6 text-2xl font-bold">{t("utilities.addNetwork.page.fakeTitle", values)}</h2>
          <p>{t("utilities.addNetwork.page.fake", values)}</p>
          <h2 className="mt-6 text-2xl font-bold">{t("toolPage.faq")}</h2>
          <div className="flex flex-col gap-2">
            {faq.map((item) => (
              <details key={item.q} className="rounded-xl border bg-card px-4 py-3">
                <summary className="cursor-pointer font-medium">{item.q}</summary>
                <p className="mt-2 text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("utilities.addNetwork.credit", { date: chainListDate })}{" "}
            <a
              href={CHAINLIST_SOURCE.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2"
            >
              {CHAINLIST_SOURCE.name}
            </a>
          </p>
        </section>
        <section aria-labelledby="other-networks" className="flex flex-col gap-2">
          <h2 id="other-networks" className="mb-1 font-sans text-base font-semibold">
            {t("utilities.addNetwork.page.others")}
          </h2>
          <ul className="flex flex-col gap-2">
            {others.map((other) => (
              <li key={other.id}>
                <Link
                  prefetch={false}
                  data-intent-prefetch=""
                  href={localePath(locale, `/tools/add-network/${other.slug}`)}
                  className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 hover:border-border-strong"
                >
                  <ChainMark chain={other} keyOf={(id) => keys.get(id)} />
                  <span className="font-medium">{names.get(other.id) ?? other.name}</span>
                  <span aria-hidden="true" className="ms-auto text-muted-foreground rtl:-scale-x-100">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            prefetch={false}
            data-intent-prefetch=""
            href={toolPath(locale, "add-network")}
            className="mt-2 rounded-xl border px-4 py-3 text-center font-semibold hover:border-border-strong"
          >
            {t("utilities.addNetwork.page.allNetworks")}
          </Link>
        </section>
      </div>
    </div>
  );
}
