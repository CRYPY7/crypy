import "server-only";
import { liveChains } from "@/config/chains";
import { lastClosedDays } from "@/lib/prices/days";
import { registry } from "@/server/chains/registry";
import { dayCloseBlocks } from "./daily-prices";

/**
 * Worker job (task 6 speed): keeps the shared `day_blocks` table filled for the last 366 days on every live network
 * that can read past days, so Portfolio history and P&L never search a day's last block while someone waits.
 *
 * API-cost: block headers only, on the free node rotation (about 15 header reads a day when the neighbouring days are
 * saved, 30–40 for the first). Backfill: at most DAYS_PER_ROUND new days per network every 10 minutes (a year fills
 * in about 2 hours); after that, one new day per network a day. No wallet data.
 */
export const DAY_BLOCKS_MS = 10 * 60_000;
const DAYS_BACK = 366;
const DAYS_PER_ROUND = 30;

export async function fillDayBlocks(now = Date.now()): Promise<{ filled: number; failed: string[] }> {
  const days = lastClosedDays(DAYS_BACK, now);
  let filled = 0;
  const failed: string[] = [];
  for (const chain of liveChains) {
    const adapter = registry.adapters.find((a) => a.family === chain.family);
    if (!adapter?.getDayCloseBlock || !adapter.getBalancesAtBlock) continue;
    try {
      const before = Date.now();
      const found = await dayCloseBlocks(chain.key, days, { now, max: DAYS_PER_ROUND });
      filled += Math.max(0, found.size - (days.length - DAYS_PER_ROUND));
      if (Date.now() - before > 5 * 60_000) break; // a slow round: the rest wait for the next one
    } catch {
      failed.push(chain.key);
    }
  }
  return { filled, failed };
}
