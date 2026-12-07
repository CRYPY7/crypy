import "server-only";
import { getChain } from "@/config/chains";
import {
  type ChainHistory,
  type HistoryPoint,
  type HistoryRange,
  MAX_HISTORY_TOKENS,
  historyDays,
  valueDay,
} from "@/lib/portfolio/history";
import { registry } from "@/server/chains/registry";
import { runHeavy } from "@/server/heavy/queue";
import { NATIVE, dailyPrices, dayCloseBlock } from "./daily-prices";

/**
 * Portfolio history (F-095) for one wallet on one network: balances read at the last block of each day (old-state
 * node, one multicall per day) for the tokens held now plus those moved during the period (Alchemy transfer index, one
 * page each way), valued at each day's closing prices (foundation A, shared). Balances are read, not replayed, so
 * they match the chain exactly; tokens without a reliable price that day are counted as "unpriced".
 *
 * Cost per wallet and network, the first time: 7 days ≈ 2 transfer pages (240 CU) + 7 multicalls (≈ 180 CU); 30 days
 * ≈ 240 + 780 CU; a year (53 weekly points) ≈ 240 + 1,400 CU. Prices and day blocks are shared and saved once.
 * Results are kept in memory for 15 minutes; wallet addresses are never saved.
 */
const CACHE_MS = 15 * 60_000;
const CACHE_MAX = 300;
/** Balance reads at once (each is one old-state multicall). */
const PARALLEL = 4;

export type HistoryAnswer =
  ({ status: "ok"; range: HistoryRange; pending: boolean } & ChainHistory) | { status: "no-archive" | "unsupported" };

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
    .join(",")}`;
  const cached = cache.get(key);
  // Finished answers are kept; ones still waiting for prices are worked on again.
  if (cached && now - cached.at < CACHE_MS && !(cached.answer.status === "ok" && cached.answer.pending))
    return cached.answer;

  const answer = await runHeavy(() => read(found, chainKey, owner, range, heldList, now), "portfolio");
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
): Promise<HistoryAnswer> {
  const days = historyDays(range, now);
  const blocks = new Map<string, bigint>();
  for (const day of days) {
    const block = await dayCloseBlock(chainKey, day);
    if (block !== null) blocks.set(day, block);
  }
  const first = blocks.get(days.find((d) => blocks.has(d)) ?? "");
  // Tokens moved during the period (sold ones were held on earlier days); without the index, only today's tokens.
  const moved =
    first !== undefined && found.adapter.getTokensMovedSince
      ? await found.adapter.getTokensMovedSince(found.chain, owner, first).catch(() => null)
      : null;
  const decimals = new Map<string, number | null>([[NATIVE, 18]]);
  for (const t of held) decimals.set(t.address, t.decimals);
  for (const t of moved?.tokens ?? []) if (!decimals.has(t.address)) decimals.set(t.address, t.decimals);
  const tokens = [...decimals.keys()].filter((t) => t !== NATIVE).slice(0, MAX_HISTORY_TOKENS);
  const partial = moved === null || !moved.complete || decimals.size - 1 > MAX_HISTORY_TOKENS;

  // Balances at each day's close, a few days at a time.
  const balances = new Map<string, Map<string, bigint>>();
  let archive = true;
  const queue = days.filter((d) => blocks.has(d));
  const worker = async () => {
    while (queue.length && archive) {
      const day = queue.shift()!;
      const at = await found.adapter.getBalancesAtBlock!(found.chain, owner, tokens, blocks.get(day)!).catch(
        () => undefined,
      );
      if (at === null) {
        archive = false;
        return;
      }
      if (!at) continue;
      const map = new Map(at.tokens);
      if (at.native !== null && at.native > 0n) map.set(NATIVE, at.native);
      balances.set(day, map);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (!archive) return { status: "no-archive" };

  // Prices only for tokens actually held on some day (spam airdrops that left at once cost nothing).
  const heldSomeday = [...new Set([...balances.values()].flatMap((m) => [...m.keys()]))].filter((t) => t !== NATIVE);
  // Saved prices are shared by everyone, so they never use decimals sent by a visitor: the price method reads each
  // token's decimals from the chain (release check 2026-12-07).
  const priced = await dailyPrices(
    chainKey,
    heldSomeday.map((t) => ({ address: t, decimals: null })),
    days,
    { maxReads: 60, now },
  );
  if (!priced.archive) return { status: "no-archive" };

  const points: HistoryPoint[] = [];
  let parts: ChainHistory["parts"] = [];
  for (const day of days) {
    const map = balances.get(day);
    if (!map) {
      // Before the chain existed (no block), or the read failed: nothing held / unknown.
      points.push({ day, usd: blocks.has(day) ? null : 0, unpriced: 0 });
      continue;
    }
    const value = valueDay(map, (t) => decimals.get(t) ?? null, priced.prices.get(day));
    points.push({ day, usd: value.usd, unpriced: value.unpriced });
    if (value.usd !== null) parts = value.parts.slice(0, 8);
  }
  return {
    status: "ok",
    range,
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
}
