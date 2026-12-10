import { readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { sitemapPaths } from "./sitemap-urls";

/**
 * SEO guard (SEO_ROADMAP.md, Phase 1): every page in the sitemap must keep a search-ready title and description,
 * one H1, a canonical link to itself and valid structured data, so a later change can't quietly break search.
 */

// Search titles: long enough to say what the page is, short enough not to be cut in results (~60 characters).
const TITLE = { min: 15, max: 60 };
// Descriptions: Google shows about 150–160 characters. Legal pages may be shorter.
const DESCRIPTION = { min: 110, max: 160, legalMin: 70, cjkMin: 80 };

test.describe("search engine readiness", () => {
  // The same HTML is served to every screen size: one run is enough.
  test.skip(({ isMobile }) => isMobile, "checked once, on the desktop profile");

  test("every sitemap page has a good title, description, one H1, canonical link and valid structured data", async ({
    request,
  }) => {
    // Reads every page in the sitemap, one after another: 17 s alone, more while other tests run.
    test.setTimeout(120_000);
    const paths = await sitemapPaths(request);
    expect(paths.length).toBeGreaterThan(15);
    expect(paths, "personal pages stay out of the sitemap").not.toContain("/en/settings");

    const titles = new Map<string, string>();
    const problems: string[] = [];
    for (const path of paths) {
      const response = await request.get(path);
      if (response.status() !== 200) {
        problems.push(`${path}: status ${response.status()}`);
        continue;
      }
      const html = await response.text();
      const title = decode(html.match(/<title>(.*?)<\/title>/)?.[1] ?? "");
      const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "");
      const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
      const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
      const legal = path.includes("/legal/");

      if (width(title) < TITLE.min || width(title) > TITLE.max) problems.push(`${path}: title ${width(title)} chars`);
      // Chinese says more per character: 40+ characters (80 by width) is a full description there.
      const chinese = path.startsWith("/zh-CN/");
      const min = legal ? DESCRIPTION.legalMin : chinese ? DESCRIPTION.cjkMin : DESCRIPTION.min;
      if (width(description) < min || width(description) > DESCRIPTION.max)
        problems.push(`${path}: description ${width(description)} chars`);
      if (h1s !== 1) problems.push(`${path}: ${h1s} H1 headings`);
      if (!canonical || new URL(canonical, "http://x").pathname !== path)
        problems.push(`${path}: canonical ${canonical}`);
      if (/<meta name="robots" content="[^"]*noindex/.test(html)) problems.push(`${path}: noindex in the sitemap`);
      // Task 9: every indexed page names its language versions (x-default included) and gives a breadcrumb trail.
      const hreflangs = [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)"/g)].map((m) => m[1]);
      if (!hreflangs.includes("x-default") || !hreflangs.includes("en"))
        problems.push(`${path}: hreflang ${hreflangs.join(",") || "missing"}`);
      if (!/^\/[^/]+$/.test(path) && !html.includes('"@type":"BreadcrumbList"'))
        problems.push(`${path}: no BreadcrumbList`);
      for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        try {
          JSON.parse(json);
        } catch {
          problems.push(`${path}: structured data isn't valid JSON`);
        }
      }
      // Titles must be unique within a language (the same brand name may appear in two languages).
      const key = `${path.split("/")[1]} ${title}`;
      const previous = titles.get(key);
      if (previous) problems.push(`${path}: same title as ${previous}`);
      titles.set(key, path);
    }
    expect(problems).toEqual([]);
  });

  test("unknown tool addresses answer 404, and settings aren't indexed", async ({ request }) => {
    expect((await request.get("/en/tools/not-a-real-tool")).status()).toBe(404);
    // B-033: a stray backslash used to answer 500 on the server; now it goes once to the clean address.
    for (const path of ["/en/tools/token-security%5C", "/en/tools/token-security%5c", "/en/tools%5C/gas-tracker"]) {
      const answer = await request.get(path, { maxRedirects: 0 });
      expect(answer.status(), path).toBe(308);
      expect(new URL(answer.headers()["location"]!, "http://x").pathname, path).toBe(
        path.startsWith("/en/tools%5C") ? "/en/tools/gas-tracker" : "/en/tools/token-security",
      );
    }
    const settings = await (await request.get("/en/settings")).text();
    expect(settings).toMatch(/<meta name="robots" content="noindex, follow"/);
  });

  test("the sitemap is an index of files by page type and language, with real dates only", async ({ request }) => {
    const index = await request.get("/sitemap.xml");
    expect(index.headers()["content-type"]).toContain("xml");
    const text = await index.text();
    expect(text).toContain("<sitemapindex");
    const files = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
    for (const type of ["pages", "tools", "networks", "learn"]) expect(files).toContain(`/sitemaps/${type}-en.xml`);
    const learn = await (await request.get("/sitemaps/learn-en.xml")).text();
    expect(learn).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    expect(learn).toContain('hreflang="x-default"');
    const pages = await (await request.get("/sitemaps/pages-en.xml")).text();
    expect(pages, "no invented dates").not.toContain("<lastmod>");
    for (const path of ["/sitemaps/nothing-en.xml", "/sitemaps/pages-xx.xml", "/sitemaps/pages-en"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test("result pages point to themselves and stay out of search, with links followed", async ({ request }) => {
    // Crawlers get the page's metadata in <head> (normal visitors get it streamed).
    const headers = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" };
    const address = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    for (const path of [`/en/address/${address}`, `/en/address/${address}/approvals`]) {
      const html = await (await request.get(path, { headers })).text();
      expect(html, path).toMatch(/<meta name="robots" content="noindex, follow"/);
      const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
      expect(new URL(canonical!, "http://x").pathname, path).toBe(path);
    }
  });

  test("icons, manifest and the IndexNow key are served", async ({ request }) => {
    for (const path of ["/favicon.ico", "/apple-icon.png", "/manifest.webmanifest", "/icons/icon-512.png"]) {
      expect((await request.get(path)).status(), path).toBe(200);
    }
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable")).toBe(true);
    const home = await (await request.get("/en")).text();
    expect(home).toContain('rel="apple-touch-icon"');
    expect(home).toContain('rel="manifest"');
    const key = readdirSync("public").find((name) => /^[0-9a-f]{32}\.txt$/.test(name));
    expect(key, "IndexNow key file in public/").toBeTruthy();
    expect(await (await request.get(`/${key}`)).text()).toBe(key!.replace(".txt", ""));
  });
});

/** Display width as search results show it: Chinese characters take about two Latin characters' room. */
function width(text: string) {
  return text.length + (text.match(/[　-鿿＀-￯]/g)?.length ?? 0);
}

function decode(text: string) {
  return text
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}
