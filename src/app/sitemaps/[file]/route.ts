import { connection } from "next/server";
import { parseSitemapFileName, sitemapFileXml } from "@/server/seo/sitemap";

/** GET /sitemaps/<type>-<locale>.xml — one part of the sitemap (task 9); unknown names answer 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  await connection();
  const parsed = parseSitemapFileName((await params).file);
  if (!parsed) return new Response("Not found", { status: 404 });
  return new Response(await sitemapFileXml(parsed.type, parsed.locale), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
