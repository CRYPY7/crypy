import "server-only";
import { getChain } from "@/config/chains";
import {
  type ChainHistory,
  type HistoryPoint,
  type HistoryRange,
  MAX_HISTORY_TOKENS,
  dayFlow,
  historyDays,
  valueDay,
} from "@/lib/portfolio/history";
import { registry } from "@/server/chains/registry";
import type { MovedToken } from "@/lib/chains/types";
import { type SavedDay, mergeDay, missingForDay } from "@/lib/portfolio/wallet-days";
import { runHeavy } from "@/server/heavy/queue";
import { profiler } from "@/server/profile";
import { NATIVE, dailyPrices, dayCloseBlocks } from "./daily-prices";
import { readWalletDays, saveWalletDay } from "./wallet-days";

/**
 * Portfolio history (F-095) for one wallet on one network: balances read at the last block of each day (old-state
 * node, one multicall per day) for the tokens held now plus those moved during the period (Alchemy transfer index, one
 * page each way), valued at each day's closing prices (foundation A, shared). Balances are read, not replayed, so
 * they match the chain exactly; tokens without a reliable price that day are counted as "unpriced".
 *
 * Cost per wallet and network, the first time: 7 days ≈ 2 transfer pages (240 CU) + 7 multicalls (≈ 180 CU); 30 days
 * ≈ 240 + 780 CU; a year (53 weekly points) ≈ 240 + 1,400 CU. Prices and day blocks are shared and saved once.
 * Results are kept in memory for 15 minutes.
 *
 * Speed (task 6, measured on a 5-network wallet): most of the time went to finding each day's last block one day
 * after another (≈1.3 s a day) and reading prices one day after another. Now: day blocks come from the shared
 * `day_blocks` table (filled ahead by the worker, server/services/day-blocks-job.ts), missing ones are searched 6 at
 * a time from their neighbours; price days are read 4 at a time; and each wallet's balances at a closed day are saved
 * (`wallet_day_balances`, keyed by a hash of the address, never the address) so a day is read once. The page asks for
 * the newest days first, in parts, and draws them as they come.
 */
const CACHE_MS = 15 * 60_000;
const CACHE_MAX = 300;
/** Balance reads at once (each is one old-state multicall). */
const PARALLEL = 4;

export type HistoryAnswer =
  | ({
      status: "ok";
      range: HistoryRange;
      pending: boolean;
      /** Days in the whole range, and where this part starts counting from the newest (progressive reading). */
      totalDays: number;
      offset: number;
    } & ChainHistory)
  | { status: "no-archive" | "unsupported" };

/** A part of the range, counted from the newest day: the page asks for the newest days first and draws as they come. */
export interface HistoryWindow {
  offset: number;
  count: number;
}

/** Tokens moved during a range, per wallet (one transfer-index call serves every part of the range). */
const movedCache = new Map<
  string,
  { at: number; value: Promise<{ tokens: MovedToken[]; complete: boolean } | null> }
>();

const cache = new Map<string, { at: number; answer: HistoryAnswer }>();

function adapterFor(chainKey: string) {
  const chain = getChain(chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  return chain && adapter?.getBalancesAtBlock && adapter.getPricesAtBlock && adapter.getDayCloseBlock
    ? { chain, adapter }
    : null;
}

export async function walletHistory(
  chainKey: string,
  wallet: string,
  range: HistoryRange,
  held: { address: string; decimals: number }[],
  now = Date.now(),
  window: HistoryWindow | null = null,
): Promise<HistoryAnswer> {
  const found = adapterFor(chainKey);
  if (!found) return { status: "unsupported" };
  const owner = wallet.toLowerCase();
  const heldList = held
    .filter((t) => /^0x[0-9a-fA-F]{40}$/.test(t.address))
    .map((t) => ({ address: t.address.toLowerCase(), decimals: t.decimals }));
  // Decimals are part of the key: they come from the visitor, so one visitor's answer is never served for another's.
  const key = `${chainKey}:${owner}:${range}:${heldList
    .map((t) => `${t.address}/${t.decimals}`)
    .sort()
    .join(",")}:${window ? `${window.offset}+${window.count}` : "all"}`;
  const cached = cache.get(key);
  // Finished answers are kept; ones still waiting for prices are worked on again.
  if (cached && now - cached.at < CACHE_MS && !(cached.answer.status === "ok" && cached.answer.pending))
    return cached.answer;

  const answer = await runHeavy(() => read(found, chainKey, owner, range, heldList, now, window), "portfolio");
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: now, answer });
  return answer;
}

async function read(
  found: NonNullable<ReturnType<typeof adapterFor>>,
  chainKey: string,
  owner: string,
  range: HistoryRange,
  held: { address: string; decimals: number }[],
  now: number,
  window: HistoryWindow | null,
): Promise<HistoryAnswer> {
  const allDays = historyDays(range, now);
  const offset = window ? Math.max(0, Math.min(window.offset, allDays.length)) : 0;
  const days = window
    ? allDays.slice(Math.max(0, allDays.length - offset - window.count), allDays.length - offset)
    : allDays;
  const prof = profiler("history", { chain: chainKey, range });
  const blocks = new Map<string, bigint>();
  // The day before this part (for the first day's flow) and the range's first day (the transfer index is asked from
  // there, once for the whole range).
  const before = allDays[allDays.indexOf(days[0]!) - 1] ?? null;
  const dayBlocks = await dayCloseBlocks(chainKey, [allDays[0]!, ...(before ? [before] : []), ...days], { now });
  for (const [day, block] of dayBlocks) if (block !== null) blocks.set(day, block);
  prof.mark("dayBlocks");
  const first = dayBlocks.get(allDays.find((d) => dayBlocks.get(d)) ?? "") ?? undefined;
  // Tokens moved during the period (sold ones were held on earlier days); without the index, only today's tokens.
  const movedKey = `${chainKey}:${owner}:${range}`;
  let movedEntry = movedCache.get(movedKey);
  if (!movedEntry || now - movedEntry.at > CACHE_MS) {
    movedEntry = {
      at: now,
      value:
        first !== undefined && first !== null && found.adapter.getTokensMovedSince
          ? found.adapter.getTokensMovedSince(found.chain, owner, first).catch(() => null)
          : Promise.resolve(null),
    };
    if (movedCache.size >= CACHE_MAX) movedCache.delete(movedCache.keys().next().value!);
    movedCache.set(movedKey, movedEntry);
  }
  const moved = await movedEntry.value;
  prof.mark("movedTokens");
  const decimals = new Map<string, number | null>([[NATIVE, 18]]);
  for (const t of held) decimals.set(t.address, t.decimals);
  for (const t of moved?.tokens ?? []) if (!decimals.has(t.address)) decimals.set(t.address, t.decimals);
  const tokens = [...decimals.keys()].filter((t) => t !== NATIVE).slice(0, MAX_HISTORY_TOKENS);
  const partial = moved === null || !moved.complete || decimals.size - 1 > MAX_HISTORY_TOKENS;

  // Balances at each day's close: saved days are reused (past days never change); only the tokens a day hasn't been
  // read for are asked, a few days at a time.
  const balances = new Map<string, Map<string, bigint>>();
  let archive = true;
  const queue = [...(before ? [before] : []), ...days].filter((d) => blocks.has(d));
  const saved = await readWalletDays(chainKey, owner, queue).catch(() => new Map<string, SavedDay>());
  prof.mark("savedDays");
  const followed = new Set([NATIVE, ...tokens]);
  let read = 0;
  const worker = async () => {
    while (queue.length && archive) {
      const day = queue.shift()!;
      let value = saved.get(day);
      const need = missingForDay(value, tokens);
      if (need.tokens.length || need.native) {
        read++;
        const at = await found.adapter.getBalancesAtBlock!(found.chain, owner, need.tokens, blocks.get(day)!).catch(
          () => undefined,
        );
        if (at === null) {
          archive = false;
          return;
        }
        if (!at) {
          if (!value) continue;
        } else {
          value = mergeDay(value, { tokens: need.tokens, native: true }, at);
          await saveWalletDay(chainKey, owner, day, value).catch(() => undefined);
        }
      }
      if (value) balances.set(day, new Map([...value.balances].filter(([t]) => followed.has(t))));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  prof.mark("balances");
  if (!archive) return { status: "no-archive" };

  // Prices only for tokens actually held on some day (spam airdrops that left at once cost nothing).
  const heldSomeday = [
    ...new Set([...balances].filter(([day]) => day !== before).flatMap(([, m]) => [...m.keys()])),
  ].filter((t) => t !== NATIVE);
  // Saved prices are shared by everyone, so they never use decimals sent by a visitor: the price method reads each
  // token's decimals from the chain (release check 2026-12-07).
  const priced = await dailyPrices(
    chainKey,
    heldSomeday.map((t) => ({ address: t, decimals: null })),
    days,
    { maxReads: 60, now },
  );
  prof.mark("prices");
  prof.done({ days: days.length, tokens: tokens.length, dayReads: read, pendingPrices: priced.pending.length });
  if (!priced.archive) return { status: "no-archive" };

  const points: HistoryPoint[] = [];
  let parts: ChainHistory["parts"] = [];
  const decimalsOf = (t: string) => decimals.get(t) ?? null;
  let previous = before ? (balances.get(before) ?? null) : null;
  for (const day of days) {
    const map = balances.get(day);
    const flowUsd = map && previous ? dayFlow(previous, map, decimalsOf, priced.prices.get(day)) : null;
    previous = map ?? null;
    if (!map) {
      // Before the chain existed (no block), or the read failed: nothing held / unknown.
      // A day whose block search failed is unknown (asked again), not empty.
      points.push({ day, usd: blocks.has(day) || !dayBlocks.has(day) ? null : 0, unpriced: 0 });
      continue;
    }
    const value = valueDay(map, decimalsOf, priced.prices.get(day));
    points.push({ day, usd: value.usd, unpriced: value.unpriced, flowUsd });
    if (value.usd !== null) parts = value.parts.slice(0, 8);
  }
  return {
    status: "ok",
    range,
    totalDays: allDays.length,
    offset,
    chain: chainKey,
    points,
    parts,
    partial,
    pending: points.some((p) => p.usd === null),
  };
}

/** For tests. */
export function resetHistoryCache() {
  cache.clear();
  movedCache.clear();
}
