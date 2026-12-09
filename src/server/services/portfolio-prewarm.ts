import "server-only";
import { desc, eq, and } from "drizzle-orm";
import { liveChains } from "@/config/chains";
import { planChains } from "@/lib/plans/plans";
import { parsePortfolio } from "@/lib/portfolio/storage";
import { NATIVE_KEY, decodeDay, mergeDay, missingForDay } from "@/lib/portfolio/wallet-days";
import { lastClosedDays } from "@/lib/prices/days";
import { registry } from "@/server/chains/registry";
import { getDb } from "@/server/db/client";
import { portfolios, users, walletDayBalances } from "@/server/db/schema";
import { alchemyMonthLine } from "@/server/health/budget-watch";
import { accessFor } from "@/server/plans/access";
import { dailyPrices, dayCloseBlocks } from "./daily-prices";
import { saveWalletDay, walletKey } from "./wallet-days";

/**
 * Worker job (task 6 speed): after each UTC day closes, reads yesterday's closing balances for the saved wallets of
 * signed-in accounts (the Portfolio's server copy, kept only when the person turned sync on), so their history opens
 * from saved days. Only wallet and network pairs whose history was opened before are continued, with the tokens
 * followed then; only the networks the account's plan may read.
 *
 * API-cost: per wallet and network a day, one old-state multicall (≈ 26 CU on Alchemy); yesterday's prices are shared
 * by everyone (2 multicalls per network a day, whatever the number of wallets). At most MAX_PER_ROUND pairs every 30
 * minutes, and nothing while this month's Alchemy spend is past 80% of the site's budget.
 */
export const PREWARM_MS = 30 * 60_000;
const MAX_PER_ROUND = 60;
const done = new Set<string>();

export async function prewarmPortfolios(now = Date.now()): Promise<{ read: number; skipped: string | null }> {
  const month = alchemyMonthLine();
  if (month && month.allowance > 0 && month.spent >= month.allowance * 0.8) return { read: 0, skipped: "budget" };
  const [yesterday] = lastClosedDays(1, now);
  if (!yesterday) return { read: 0, skipped: null };
  for (const key of done) if (!key.startsWith(yesterday)) done.delete(key);
  const db = await getDb();
  const rows = await db
    .select({ userId: portfolios.userId, data: portfolios.data })
    .from(portfolios)
    .innerJoin(users, eq(users.id, portfolios.userId));
  const capable = liveChains.filter((c) => c.family === "evm").map((c) => c.key);
  let read = 0;
  for (const row of rows) {
    if (read >= MAX_PER_ROUND) break;
    const access = await accessFor({ userId: row.userId, address: "" }, "worker", { db });
    const chains = planChains(access.limits, capable);
    const wallets = parsePortfolio(JSON.stringify(row.data)).wallets.map((w) => w.address.toLowerCase());
    for (const wallet of wallets)
      for (const chainKey of chains) {
        if (read >= MAX_PER_ROUND) break;
        const id = `${yesterday}:${chainKey}:${wallet}`;
        if (done.has(id)) continue;
        done.add(id);
        if (await prewarmOne(chainKey, wallet, yesterday)) read++;
      }
  }
  return { read, skipped: null };
}

/** One wallet on one network: yesterday's balances for the tokens its last saved day followed. */
async function prewarmOne(chainKey: string, wallet: string, day: string): Promise<boolean> {
  const chain = liveChains.find((c) => c.key === chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  if (!chain || !adapter?.getBalancesAtBlock) return false;
  const db = await getDb();
  const [last] = await db
    .select()
    .from(walletDayBalances)
    .where(and(eq(walletDayBalances.chain, chainKey), eq(walletDayBalances.walletKey, walletKey(wallet))))
    .orderBy(desc(walletDayBalances.day))
    .limit(1);
  const lastDay = last ? decodeDay(last) : null;
  // Never opened, or already done: nothing to continue.
  if (!last || !lastDay || last.day >= day) return false;
  const tokens = [...lastDay.checked].filter((t) => t !== NATIVE_KEY);
  const block = (await dayCloseBlocks(chainKey, [day])).get(day);
  if (block === undefined || block === null) return false;
  const need = missingForDay(undefined, tokens);
  const at = await adapter.getBalancesAtBlock(chain, wallet, need.tokens, block).catch(() => null);
  if (!at) return false;
  const value = mergeDay(undefined, { tokens: need.tokens, native: true }, at);
  await saveWalletDay(chainKey, wallet, day, value);
  const held = [...value.balances.keys()].filter((t) => t !== NATIVE_KEY);
  await dailyPrices(
    chainKey,
    held.map((t) => ({ address: t, decimals: null })),
    [day],
  ).catch(() => undefined);
  return true;
}
