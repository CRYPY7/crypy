import "server-only";
import { cacheLife } from "next/cache";
import { outcomesSince } from "./store";

/**
 * Tool request counts of the last 30 days for the homepage's "Popular tools" (counts only, refreshed hourly). An empty
 * list when the database can't be read: the fixed list is then shown.
 */
export async function popularSummaries(): Promise<{ tool: string; total: number }[]> {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 3600, expire: 86_400 });
  try {
    const rows = await outcomesSince(Date.now() - 30 * 86_400_000);
    return rows.map((r) => ({ tool: r.tool, total: r.total }));
  } catch {
    return [];
  }
}
