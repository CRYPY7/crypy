import { describe, expect, it, vi } from "vitest";

// The token checks come from the database: none saved here.
vi.mock("@/server/services/token-checks", () => ({ allSavedChecks: async () => [] }));

const { indexedLocales, newest, parseSitemapFileName, sitemapFileXml, sitemapIndexXml, sitemapPaths } =
  await import("@/server/seo/sitemap");

describe("sitemap index (task 9)", () => {
  it("lists only languages marked complete", () => {
    expect(indexedLocales()).toContain("en");
  });

  it("accepts only known types and indexed languages as file names", () => {
    expect(parseSitemapFileName("tools-en.xml")).toEqual({ type: "tools", locale: "en" });
    expect(parseSitemapFileName("tools-xx.xml")).toBeNull();
    expect(parseSitemapFileName("other-en.xml")).toBeNull();
    expect(parseSitemapFileName("tools-en")).toBeNull();
    expect(parseSitemapFileName("../tools-en.xml")).toBeNull();
  });

  it("dates entries only where a real date exists", async () => {
    expect((await sitemapPaths("pages")).every((p) => p.lastModified === undefined)).toBe(true);
    expect((await sitemapPaths("learn")).every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.lastModified ?? ""))).toBe(true);
    expect(
      newest([{ path: "/a" }, { path: "/b", lastModified: "2026-01-02" }, { path: "/c", lastModified: "2026-03-01" }]),
    ).toBe("2026-03-01");
    expect(newest([{ path: "/a" }])).toBeUndefined();
  });

  it("skips empty groups in the index and gives every URL its language versions", async () => {
    const index = await sitemapIndexXml();
    expect(index).toContain("/sitemaps/tools-en.xml");
    expect(index).not.toContain("/sitemaps/tokens-"); // no saved checks yet
    const tools = await sitemapFileXml("tools", "en");
    expect(tools).toContain('hreflang="x-default"');
    expect(tools).toContain("/en/tools/token-security</loc>");
  });
});
