import type { APIRequestContext } from "@playwright/test";

/**
 * Every URL in the sitemap (task 9): /sitemap.xml is an index of one file per page type and language, so this reads
 * the index and each file. Returns the files' text joined, so `toContain("/en/status</loc>")` style checks still work.
 */
export async function sitemapText(request: APIRequestContext): Promise<string> {
  const index = await (await request.get("/sitemap.xml")).text();
  const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const parts = await Promise.all(files.map(async (file) => (await request.get(file)).text()));
  return parts.join("\n");
}

export async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const text = await sitemapText(request);
  return [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
}
