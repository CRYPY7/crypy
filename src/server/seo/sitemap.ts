import "server-only";
import { liveChains } from "@/config/chains";
import { siteUrl } from "@/config/env";
import { chainSlugs, findCuratedToken } from "@/config/seo-pages";
import { tcToolStatus } from "@/config/token-creator";
import { tools } from "@/config/tools";
import { guideMetas } from "@/content/learn";
import { type Locale, selectableLocales } from "@/i18n/locales";
import { chainListDate, popularChains } from "@/server/chainlist/list";
import { allSavedChecks } from "@/server/services/token-checks";

/**
 * The sitemap (task 9): an index at /sitemap.xml pointing to one file per page type and language
 * (/sitemaps/<type>-<locale>.xml), so Search Console shows which group is indexed. Only languages marked complete
 * (src/i18n/locales.ts) are listed; a language switched to complete appears here and in hreflang by itself.
 *
 * lastmod is given only where a real date exists (a guide's "updated" date, a token check's date, the network list's
 * date): an invented date would teach search engines to ignore it.
 */
export const SITEMAP_TYPES = ["pages", "tools", "networks", "learn", "tokens"] as const;
export type SitemapType = (typeof SITEMAP_TYPES)[number];

export interface SitemapPath {
  path: string;
  lastModified?: string;
}

export function indexedLocales(): Locale[] {
  return selectableLocales.filter((config) => config.status === "complete").map((config) => config.code);
}

export async function sitemapPaths(type: SitemapType): Promise<SitemapPath[]> {
  switch (type) {
    case "pages":
      return [
        "",
        "/tools",
        "/learn",
        "/tokens",
        "/pro",
        "/status",
        "/hardware-wallets",
        "/legal/privacy",
        "/legal/terms",
        "/legal/risk",
        // The Token Creator's beginner guide, once the tool is live on a main network (noindex before).
        ...(tcToolStatus("factory") === "live" ? ["/token-creator/guide"] : []),
      ].map((path) => ({ path }));
    case "tools":
      // Tools open on test networks only are noindex (toolMetadata) until they are live on a main network.
      return tools.filter((tool) => tool.status !== "testnet").map((tool) => ({ path: `/tools/${tool.id}` }));
    case "networks":
      return [
        // Add Network's pages for the 50 popular networks (task 7), dated by the network list they come from.
        ...popularChains.map((chain) => ({
          path: `/tools/add-network/${chain.slug}`,
          lastModified: chainListDate,
        })),
        ...liveChains
          .filter((chain) => chain.capabilities.fees)
          .map((chain) => ({ path: `/gas/${chainSlugs[chain.key]}` })),
      ];
    case "learn":
      // Guides carry their real "updated" date, so search engines know when to read them again.
      return guideMetas.map((guide) => ({ path: `/learn/${guide.slug}`, lastModified: guide.updated }));
    case "tokens": {
      // Token check pages: only curated popular tokens, once their first daily check is saved (indexing policy).
      const saved = await allSavedChecks().catch(() => []);
      return saved
        .filter((check) => findCuratedToken(check.chain, check.slug))
        .map((check) => ({
          path: `/tokens/${chainSlugs[check.chain]}/${check.slug}`,
          lastModified: check.checkedAt.toISOString(),
        }));
    }
  }
}

const xml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const abs = (path: string) => new URL(path, siteUrl).toString();

/** The newest date among the entries, or undefined when none has one. */
export function newest(paths: readonly SitemapPath[]): string | undefined {
  return paths
    .map((p) => p.lastModified)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);
}

export function sitemapFileName(type: SitemapType, locale: Locale): string {
  return `${type}-${locale}.xml`;
}

export function parseSitemapFileName(name: string): { type: SitemapType; locale: Locale } | null {
  const match = /^([a-z]+)-([A-Za-z-]+)\.xml$/.exec(name);
  if (!match) return null;
  const type = SITEMAP_TYPES.find((t) => t === match[1]);
  const locale = indexedLocales().find((l) => l === match[2]);
  return type && locale ? { type, locale } : null;
}

export async function sitemapIndexXml(): Promise<string> {
  const entries: string[] = [];
  for (const type of SITEMAP_TYPES) {
    const paths = await sitemapPaths(type);
    if (paths.length === 0) continue;
    const lastmod = newest(paths);
    for (const locale of indexedLocales()) {
      entries.push(
        `<sitemap><loc>${xml(abs(`/sitemaps/${sitemapFileName(type, locale)}`))}</loc>${
          lastmod ? `<lastmod>${xml(lastmod)}</lastmod>` : ""
        }</sitemap>`,
      );
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</sitemapindex>\n`;
}

export async function sitemapFileXml(type: SitemapType, locale: Locale): Promise<string> {
  const locales = indexedLocales();
  const urls = (await sitemapPaths(type)).map(({ path, lastModified }) => {
    const alternates = [
      ...locales.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${xml(abs(`/${l}${path}`))}"/>`),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${xml(abs(`/en${path}`))}"/>`,
    ].join("");
    return `<url><loc>${xml(abs(`/${locale}${path}`))}</loc>${alternates}${
      lastModified ? `<lastmod>${xml(lastModified)}</lastmod>` : ""
    }</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}
