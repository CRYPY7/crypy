import { connection } from "next/server";
import { sitemapIndexXml } from "@/server/seo/sitemap";

/** GET /sitemap.xml — the sitemap index: one file per page type and indexed language (task 9). */
export async function GET() {
  await connection();
  return new Response(await sitemapIndexXml(), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
