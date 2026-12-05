import "server-only";
import { getAddress } from "viem";
import { type ChainConfig, getChain } from "@/config/chains";
import { type PoolFlow, type Timeframe, TIMEFRAMES, buildCandles, readFlows, statsFor } from "@/lib/market/trades";
import { liquidityHistory } from "@/lib/market/liquidity-history";
import { noteAlchemyLimited, waitForAlchemy } from "@/server/chains/evm/alchemy-pace";
import { getOnchainPrices } from "@/server/chains/evm/prices";
import {
  BudgetExhaustedError,
  type Provider,
  alchemyProvider,
  alchemyUnits,
  budgetExhausted,
  getEvmClient,
  recordUsage,
} from "@/server/chains/evm/providers";
import { type FoundPool, findPools, poolUsd, readPools } from "@/server/chains/evm/security/pools";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import type { MarketAnswer, MarketPool } from "@/lib/market/answer";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";

/**
 * Token Market (M5.5 Stage 1). Pools come from the exchange registry (the same search as Token Security); trades come
 * from each pool's token movements in Alchemy's Transfers API (120 units a page of 1,000), because free nodes only
 * search a few hundred blocks of swap events at a time. A pool's history is read once (newest first, up to
 * INITIAL_PAGES pages in each direction or 7 days), kept in memory and topped up with only the new blocks, shared by
 * everyone looking at that pool. Nothing about visitors is stored.
 */
const INITIAL_PAGES = 3;
const PAGE_SIZE = 1_000;
const HISTORY_SECONDS = 7 * 86_400;
const REFRESH_MS = 15_000;
const POOLS_MS = 60_000;
const IDLE_MS = 10 * 60_000;
const MAX_POOLS_KEPT = 60;
const MAX_FLOWS = 12_000;
const MAX_POOLS_SHOWN = 8;
const TRADES_SHOWN = 100;
const LIQUIDITY_SHOWN = 20;
const PAGE_TIMEOUT_MS = 15_000;
const PAGE_WAIT_MS = 5_000;

export class MarketUnavailable extends Error {
  constructor(readonly reason: "no-provider" | "budget" | "error") {
    super(reason);
  }
}

interface PoolHistory {
  flows: PoolFlow[];
  newestBlock: number;
  cutoffBlock: number;
  complete: boolean;
  readAt: number;
  usedAt: number;
}

const memory = globalThis as unknown as {
  __crypyMarketHistory?: Map<string, PoolHistory>;
  __crypyMarketPools?: Map<string, { at: number; value: Promise<PoolsInfo> }>;
  __crypyMarketInflight?: Map<string, Promise<PoolHistory>>;
};
const histories = (memory.__crypyMarketHistory ??= new Map());
const poolCache = (memory.__crypyMarketPools ??= new Map());
const inflight = (memory.__crypyMarketInflight ??= new Map());

interface PoolsInfo {
  token: MarketAnswer["token"];
  pools: (MarketPool & { found: FoundPool; quoteReserve: bigint })[];
  nativeUsd: number | null;
}

function prune(now: number) {
  for (const [key, h] of histories) if (now - h.usedAt > IDLE_MS) histories.delete(key);
  while (histories.size > MAX_POOLS_KEPT) {
    const oldest = [...histories.entries()].sort((a, b) => a[1].usedAt - b[1].usedAt)[0];
    if (!oldest) break;
    histories.delete(oldest[0]);
  }
  for (const [key, p] of poolCache) if (now - p.at > POOLS_MS) poolCache.delete(key);
}

async function poolsInfo(chain: ChainConfig, token: string): Promise<PoolsInfo> {
  const key = `${chain.key}:${token.toLowerCase()}`;
  const cached = poolCache.get(key);
  if (cached && Date.now() - cached.at < POOLS_MS) return cached.value;
  const value = (async (): Promise<PoolsInfo> => {
    const client = getEvmClient(chain);
    const found = await findPools(client, chain.key, token);
    const [details, readings, prices] = await Promise.all([
      evmTokenDetails(client, chain.key, [token, ...found.map((p) => p.quote.address)]),
      readPools(client, token, found),
      getOnchainPrices(client, chain, []).catch(() => null),
    ]);
    const own = details.get(token.toLowerCase());
    if (!own) throw new MarketUnavailable("error");
    const nativeUsd = prices?.native?.usd ?? null;
    const pools = readings
      .map((r) => ({
        address: r.pool.address,
        dex: r.pool.dex.name,
        fee: r.pool.fee,
        quote: {
          address: getAddress(r.pool.quote.address),
          symbol: details.get(r.pool.quote.address.toLowerCase())?.symbol ?? null,
          decimals: r.pool.quote.decimals,
          role: r.pool.quote.role,
        },
        liquidityUsd: poolUsd(r, nativeUsd),
        found: r.pool,
        quoteReserve: r.quoteReserve,
        empty: r.quoteReserve === 0n || r.tokenReserve === 0n,
      }))
      .filter((p) => !p.empty)
      .sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1))
      .slice(0, MAX_POOLS_SHOWN)
      .map((p) => ({ ...p, empty: undefined }));
    return {
      token: { address: getAddress(token), symbol: own.symbol ?? null, name: own.name ?? null, decimals: own.decimals },
      pools,
      nativeUsd,
    };
  })();
  poolCache.set(key, { at: Date.now(), value });
  value.catch(() => poolCache.delete(key));
  return value;
}

/** A transfer from Alchemy's answer (untrusted), or null when it isn't a well-formed movement of the two tokens. */
export function parsePoolTransfer(raw: unknown, pool: string, base: string, quote: string): PoolFlow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    uniqueId?: unknown;
    hash?: unknown;
    blockNum?: unknown;
    from?: unknown;
    to?: unknown;
    rawContract?: { address?: unknown; value?: unknown };
    metadata?: { blockTimestamp?: unknown };
  };
  const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");
  const [from, to, contract, hash] = [lower(r.from), lower(r.to), lower(r.rawContract?.address), lower(r.hash)];
  if (!/^0x[0-9a-f]{64}$/.test(hash) || !/^0x[0-9a-f]{40}$/.test(from) || !/^0x[0-9a-f]{40}$/.test(to)) return null;
  const asset = contract === base ? "base" : contract === quote ? "quote" : null;
  const incoming = to === pool;
  if (!asset || incoming === (from === pool)) return null;
  const value = r.rawContract?.value;
  const blockNum = r.blockNum;
  const time = typeof r.metadata?.blockTimestamp === "string" ? Date.parse(r.metadata.blockTimestamp) : NaN;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  if (typeof blockNum !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(blockNum) || Number.isNaN(time)) return null;
  const id = typeof r.uniqueId === "string" && r.uniqueId.length <= 120 ? r.uniqueId : `${hash}:${asset}:${from}:${to}`;
  return {
    id,
    hash,
    block: Number(BigInt(blockNum)),
    time: Math.floor(time / 1000),
    asset,
    incoming,
    party: incoming ? from : to,
    value: BigInt(value),
  };
}

async function transfersPage(
  provider: Provider,
  params: Record<string, unknown>,
): Promise<{ transfers: unknown[]; pageKey?: string }> {
  const method = "alchemy_getAssetTransfers";
  if (budgetExhausted(provider)) throw new BudgetExhaustedError(provider.name);
  await waitForAlchemy(alchemyUnits(method), PAGE_WAIT_MS);
  recordUsage(provider, method);
  const response = await limitedFetch(provider.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: [
        {
          category: ["erc20"],
          excludeZeroValue: true,
          withMetadata: true,
          maxCount: `0x${PAGE_SIZE.toString(16)}`,
          ...params,
        },
      ],
    }),
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 429) noteAlchemyLimited();
    discardBody(response);
    throw new Error(`Transfers provider responded ${response.status}`);
  }
  const json = (await response.json()) as { result?: { transfers?: unknown[]; pageKey?: string }; error?: unknown };
  if (json.error || !json.result) throw new Error("Transfers provider error");
  return { transfers: json.result.transfers ?? [], pageKey: json.result.pageKey || undefined };
}

/** The pool's recent history, newest first, in both directions (into the pool and out of it). */
async function readHistory(provider: Provider, pool: string, base: string, quote: string): Promise<PoolHistory> {
  const now = Math.floor(Date.now() / 1000);
  const flows: PoolFlow[] = [];
  let cutoffBlock = -1;
  let complete = true;
  let newestBlock = 0;
  for (const side of ["toAddress", "fromAddress"] as const) {
    let pageKey: string | undefined;
    let pages = 0;
    let oldestBlock = Infinity;
    let oldestTime = Infinity;
    do {
      const page = await transfersPage(provider, {
        fromBlock: "0x0",
        toBlock: "latest",
        order: "desc",
        contractAddresses: [base, quote],
        [side]: pool,
        ...(pageKey ? { pageKey } : {}),
      });
      pages++;
      for (const raw of page.transfers) {
        const flow = parsePoolTransfer(raw, pool, base, quote);
        if (!flow) continue;
        flows.push(flow);
        oldestBlock = Math.min(oldestBlock, flow.block);
        oldestTime = Math.min(oldestTime, flow.time);
        newestBlock = Math.max(newestBlock, flow.block);
      }
      pageKey = page.pageKey;
    } while (pageKey && pages < INITIAL_PAGES && now - oldestTime < HISTORY_SECONDS);
    if (pageKey) {
      complete = false;
      if (oldestBlock !== Infinity) cutoffBlock = Math.max(cutoffBlock, oldestBlock);
    }
  }
  return { flows, newestBlock, cutoffBlock, complete, readAt: Date.now(), usedAt: Date.now() };
}

/** New blocks only. Returns null when more arrived than one page holds (the caller reads the history again). */
async function topUp(
  provider: Provider,
  history: PoolHistory,
  pool: string,
  base: string,
  quote: string,
): Promise<PoolHistory | null> {
  const fresh: PoolFlow[] = [];
  for (const side of ["toAddress", "fromAddress"] as const) {
    const page = await transfersPage(provider, {
      fromBlock: `0x${(history.newestBlock + 1).toString(16)}`,
      toBlock: "latest",
      order: "asc",
      contractAddresses: [base, quote],
      [side]: pool,
    });
    if (page.pageKey) return null;
    for (const raw of page.transfers) {
      const flow = parsePoolTransfer(raw, pool, base, quote);
      if (flow) fresh.push(flow);
    }
  }
  let flows = [...history.flows, ...fresh];
  let cutoffBlock = history.cutoffBlock;
  if (flows.length > MAX_FLOWS) {
    flows.sort((a, b) => b.block - a.block);
    const dropped = flows.slice(MAX_FLOWS);
    flows = flows.slice(0, MAX_FLOWS);
    cutoffBlock = Math.max(cutoffBlock, ...dropped.map((f) => f.block));
  }
  const newestBlock = Math.max(history.newestBlock, ...fresh.map((f) => f.block));
  return {
    flows,
    newestBlock,
    cutoffBlock,
    complete: history.complete && cutoffBlock === history.cutoffBlock,
    readAt: Date.now(),
    usedAt: Date.now(),
  };
}

/** The pool's history, read or topped up when older than REFRESH_MS; an older copy when a read fails. */
async function historyFor(provider: Provider, key: string, pool: string, base: string, quote: string) {
  const now = Date.now();
  prune(now);
  const kept = histories.get(key);
  if (kept) kept.usedAt = now;
  if (kept && now - kept.readAt < REFRESH_MS) return { history: kept, stale: false };
  let running = inflight.get(key);
  if (!running) {
    running = (async () => {
      const next = kept
        ? ((await topUp(provider, kept, pool, base, quote)) ?? (await readHistory(provider, pool, base, quote)))
        : await readHistory(provider, pool, base, quote);
      histories.set(key, next);
      return next;
    })();
    inflight.set(key, running);
    void running.finally(() => inflight.delete(key)).catch(() => {});
  }
  try {
    return { history: await running, stale: false };
  } catch (error) {
    if (kept) return { history: kept, stale: true };
    throw error instanceof BudgetExhaustedError ? new MarketUnavailable("budget") : new MarketUnavailable("error");
  }
}

/** Everything the Market tab shows for one token: its pools, and the chosen (else the deepest) pool's trades. */
export async function tokenMarket(
  chainKey: string,
  token: string,
  options: { pool?: string; timeframe: Timeframe },
): Promise<MarketAnswer | null> {
  const chain = getChain(chainKey);
  if (!chain || chain.family !== "evm") return null;
  const provider = alchemyProvider(chain);
  if (!provider) throw new MarketUnavailable("no-provider");
  const info = await poolsInfo(chain, token);
  const empty = {
    candles: [],
    trades: [],
    liquidity: [],
    stats: null,
    coverage: { from: null, complete: true, transfers: 0, stale: false, readAt: Date.now() },
  };
  if (info.pools.length === 0) {
    return {
      token: info.token,
      pools: [],
      pool: null,
      quoteUsd: null,
      timeframe: options.timeframe,
      ...empty,
      warnings: ["no-pools"],
    };
  }
  const chosen = info.pools.find((p) => p.address.toLowerCase() === options.pool?.toLowerCase()) ?? info.pools[0]!;
  const [pool, base, quote] = [chosen.address, info.token.address, chosen.quote.address].map((a) =>
    a.toLowerCase(),
  ) as [string, string, string];
  const { history, stale } = await historyFor(provider, `${chain.key}:${pool}`, pool, base, quote);
  const decimals = { base: info.token.decimals, quote: chosen.quote.decimals };
  const { trades, liquidity } = readFlows(history.flows, decimals, history.cutoffBlock);
  const now = Math.floor(Date.now() / 1000);
  const firstFlowTime = history.flows.length ? Math.min(...history.flows.map((f: PoolFlow) => f.time)) : null;
  const total = info.pools.reduce((sum, p) => sum + (p.liquidityUsd ?? 0), 0);
  const deepest = info.pools[0]!.liquidityUsd ?? 0;
  const oldest = trades.length ? Math.min(...trades.map((t) => t.time)) : null;
  const firstFlow = firstFlowTime;
  const warnings: MarketAnswer["warnings"] = [];
  if (total > 0 && total < 10_000) warnings.push("low-liquidity");
  if (history.complete && firstFlow !== null && now - firstFlow < 3 * 86_400) warnings.push("new-pool");
  if (info.pools.length > 1 && total > 0 && deepest / total > 0.95) warnings.push("one-pool");
  return {
    token: info.token,
    pools: info.pools.map((p) => ({
      address: p.address,
      dex: p.dex,
      fee: p.fee,
      quote: p.quote,
      liquidityUsd: p.liquidityUsd,
    })),
    pool: chosen.address,
    quoteUsd: chosen.quote.role === "stable" ? 1 : info.nativeUsd,
    timeframe: options.timeframe,
    candles: buildCandles(trades, TIMEFRAMES[options.timeframe], chosen.quote.decimals),
    trades: trades.slice(0, TRADES_SHOWN),
    liquidity: liquidity.slice(0, LIQUIDITY_SHOWN),
    liquidityHistory: liquidityHistory(liquidity, chosen.quoteReserve, now, {
      complete: history.complete,
      firstTime: firstFlowTime,
    }),
    stats: statsFor(trades, 86_400, now, chosen.quote.decimals, history.complete),
    coverage: {
      from: oldest,
      complete: history.complete,
      transfers: history.flows.length,
      stale,
      readAt: history.readAt,
    },
    warnings,
  };
}

/** Tests only. */
export function resetMarket() {
  histories.clear();
  poolCache.clear();
  inflight.clear();
}
