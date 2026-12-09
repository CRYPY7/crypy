import "server-only";
import { getChain } from "@/config/chains";
import {
  type ChainPnl,
  type Leg,
  MAX_PNL_TOKENS,
  NATIVE_TOKEN,
  PNL_PAGES,
  type PnlRange,
  computeRealized,
  pnlDays,
} from "@/lib/portfolio/realized";
import { registry } from "@/server/chains/registry";
import { runHeavy } from "@/server/heavy/queue";
import { profiler } from "@/server/profile";
import { dailyPrices, dayCloseBlocks } from "./daily-prices";

/**
 * Realized profit and loss (F-097) for one wallet on one network over a period: its transfers (Alchemy transfer
 * index), its balances when the period began (one old-state multicall), and each trade day's closing prices
 * (foundation A, shared and saved). The method is in lib/portfolio/realized.ts.
 *
 * Cost per wallet and network, the first time: transfer pages 2 × 120 CU (7 days) up to 6 × 120 CU (90 days), one
 * multicall (≈ 26 CU), and the day blocks and prices of new trade days (shared; at most 60 new days per call, the
 * rest "pending"). Answers are kept in memory for 15 minutes; wallet addresses are never saved.
 */
const CACHE_MS = 15 * 60_000;
const CACHE_MAX = 300;

export type PnlAnswer =
  | ({ status: "ok"; range: PnlRange; pending: boolean } & ChainPnl)
  | { status: "no-index" | "no-archive" | "unsupported" };

const cache = new Map<string, { at: number; answer: PnlAnswer }>();

function adapterFor(chainKey: string) {
  const chain = getChain(chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  return chain &&
    adapter?.getWalletTransfers &&
    adapter.getBalancesAtBlock &&
    adapter.getPricesAtBlock &&
    adapter.getDayCloseBlock
    ? { chain, adapter }
    : null;
}

export async function walletRealized(
  chainKey: string,
  wallet: string,
  range: PnlRange,
  ownWallets: string[],
  now = Date.now(),
): Promise<PnlAnswer> {
  const found = adapterFor(chainKey);
  if (!found) return { status: "unsupported" };
  const owner = wallet.toLowerCase();
  const own = [...new Set(ownWallets.map((w) => w.toLowerCase()).filter((w) => w !== owner))].sort();
  const key = `${chainKey}:${owner}:${range}:${own.join(",")}`;
  const cached = cache.get(key);
  if (cached && now - cached.at < CACHE_MS && !(cached.answer.status === "ok" && cached.answer.pending))
    return cached.answer;
  const answer = await runHeavy(() => read(found, chainKey, owner, range, new Set(own), now), "portfolio");
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: now, answer });
  return answer;
}

async function read(
  found: NonNullable<ReturnType<typeof adapterFor>>,
  chainKey: string,
  owner: string,
  range: PnlRange,
  own: Set<string>,
  now: number,
): Promise<PnlAnswer> {
  const { openDay, days } = pnlDays(range, now);
  const prof = profiler("pnl", { chain: chainKey, range });
  const dayBlocksFound = await dayCloseBlocks(chainKey, [openDay, ...days], { now });
  const closes: { day: string; block: bigint }[] = [];
  for (const day of [openDay, ...days]) {
    const block = dayBlocksFound.get(day);
    if (block !== undefined && block !== null) closes.push({ day, block });
  }
  prof.mark("dayBlocks");
  const last = closes.at(-1);
  if (!last) return { status: "ok", range, chain: chainKey, ...empty(), pending: false };
  const openBlock = closes[0]!.day === openDay ? closes[0]!.block : 0n;

  const moved = await found.adapter.getWalletTransfers!(
    found.chain,
    owner,
    openBlock + 1n,
    last.block,
    PNL_PAGES[range],
  );
  prof.mark("transfers");
  if (!moved) return { status: "no-index" };

  // The tokens followed: the most-moved ones, up to the limit (spam airdrops rarely make the cut).
  const counts = new Map<string, number>();
  for (const t of moved.transfers)
    if (t.asset.address)
      counts.set(t.asset.address.toLowerCase(), (counts.get(t.asset.address.toLowerCase()) ?? 0) + 1);
  const tokens = [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const followed = new Set(tokens.slice(0, MAX_PNL_TOKENS));
  const decimals = new Map<string, number | null>([[NATIVE_TOKEN, found.chain.nativeDecimals]]);
  const symbols = new Map<string, string>([[NATIVE_TOKEN, found.chain.nativeSymbol]]);
  const legs: Leg[] = [];
  for (const t of moved.transfers) {
    const token = t.asset.address ? t.asset.address.toLowerCase() : NATIVE_TOKEN;
    if (token !== NATIVE_TOKEN && !followed.has(token)) continue;
    if (t.amount === null || !/^\d+$/.test(t.amount)) continue;
    if (!decimals.has(token) || decimals.get(token) === null) decimals.set(token, t.asset.decimals);
    if (!symbols.has(token)) symbols.set(token, t.asset.symbol);
    legs.push({
      hash: t.hash,
      block: t.block,
      direction: t.direction,
      token,
      raw: BigInt(t.amount),
      decimals: t.asset.decimals,
      symbol: t.asset.symbol,
      counterparty: (t.direction === "out" ? t.to : t.from).toLowerCase(),
    });
  }

  // Holdings when the period began, for the tokens it traded.
  const traded = [...followed];
  const opening = new Map<string, { raw: bigint; decimals: number | null; symbol: string }>();
  if (openBlock > 0n && legs.length > 0) {
    const at = await found.adapter.getBalancesAtBlock!(found.chain, owner, traded, openBlock);
    if (at === null) return { status: "no-archive" };
    if (at.native !== null && at.native > 0n)
      opening.set(NATIVE_TOKEN, {
        raw: at.native,
        decimals: found.chain.nativeDecimals,
        symbol: found.chain.nativeSymbol,
      });
    for (const [token, raw] of at.tokens)
      if (followed.has(token))
        opening.set(token, { raw, decimals: decimals.get(token) ?? null, symbol: symbols.get(token) ?? "?" });
  }

  prof.mark("opening");
  // The day of each block, from the days' last blocks.
  const dayOf = (block: number) => closes.find((c) => BigInt(block) <= c.block)?.day ?? null;
  const priceDays = [...new Set([openDay, ...legs.map((l) => dayOf(l.block)).filter((d): d is string => d !== null)])];
  const priced = await dailyPrices(
    chainKey,
    traded.map((t) => ({ address: t, decimals: decimals.get(t) ?? null })),
    priceDays,
    { maxReads: 60, now },
  );
  prof.mark("prices");
  prof.done({ transfers: moved.transfers.length, legs: legs.length, priceDays: priceDays.length });
  if (!priced.archive) return { status: "no-archive" };

  const result = computeRealized({
    chain: chainKey,
    legs,
    dayOf,
    price: (day, token) => {
      const onDay = priced.prices.get(day);
      if (!onDay?.has(token)) return undefined;
      return onDay.get(token)!.usd;
    },
    openDay,
    opening,
    own,
    internalIncluded: moved.internalIncluded,
    partial: !moved.complete || tokens.length > MAX_PNL_TOKENS,
  });
  return { status: "ok", range, ...result };
}

function empty(): Omit<ChainPnl, "chain"> {
  return {
    rows: [],
    realized: 0,
    swaps: 0,
    possibleSales: { count: 0, usd: 0 },
    unpricedLegs: 0,
    partial: false,
    liquidityTxs: 0,
    mints: 0,
  };
}

/** For tests. */
export function resetRealizedCache() {
  cache.clear();
}
