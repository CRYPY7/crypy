import "server-only";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getChain } from "@/config/chains";
import { isClosed, isDay } from "@/lib/prices/days";
import { registry } from "@/server/chains/registry";
import { type Db, getDb } from "@/server/db/client";
import { dailyPrices as dailyPricesTable, dayBlocks } from "@/server/db/schema";

/**
 * Daily closing prices (Phase 3 foundation A): each token's USD price at the last block of each UTC day, by CRYPY's own
 * DEX-pool method read at that block, saved in CRYPY's database and shared by everyone, so a token and day are only
 * ever read once. No third-party price service (owner decision 2026-12-07: own archive reads only).
 *
 * Cost of one new day on a network: the day's last block (once per network and day, from block headers on the node
 * rotation) and two multicalls at that block on the old-state node, whatever the number of tokens. Each call reads
 * at most `maxReads` new days; the rest come back as `pending` so callers can say "still being worked out".
 */
export const NATIVE = "native";
/** New days read per call (each costs two old-state multicalls); the rest wait for the next call. */
export const MAX_DAY_READS = 14;
/** Price days read at once. */
export const PRICE_PARALLEL = 4;

export interface DailyPrice {
  /** USD per whole token; null = no reliable price that day (no pool deep enough). */
  usd: number | null;
  source: string | null;
}

export interface DailyPrices {
  /** day → token (lower-case address or "native") → price. Only days that were read are present. */
  prices: Map<string, Map<string, DailyPrice>>;
  /** Closed days not read yet (over this call's limit, or a read failed): ask again later. */
  pending: string[];
  /** False when no node here keeps old state: past prices can't be worked out on this network. */
  archive: boolean;
}

function adapterFor(chainKey: string) {
  const chain = getChain(chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  return chain && adapter?.getDayCloseBlock && adapter.getPricesAtBlock ? { chain, adapter } : null;
}

/** Reads in progress, so two people asking for the same day share one read. */
const inFlight = new Map<string, Promise<ReadOutcome>>();

type ReadOutcome = "ok" | "no-archive" | "failed";

export async function dailyPrices(
  chainKey: string,
  tokens: { address: string; decimals: number | null }[],
  days: string[],
  options: { db?: Db; maxReads?: number; now?: number } = {},
): Promise<DailyPrices> {
  const now = options.now ?? Date.now();
  const wanted = [...new Set(days)].filter((d) => isDay(d) && isClosed(d, now)).sort();
  const list = [
    ...new Map(
      tokens
        .filter((t) => /^0x[0-9a-fA-F]{40}$/.test(t.address))
        .map((t) => [t.address.toLowerCase(), { address: t.address.toLowerCase(), decimals: t.decimals }]),
    ).values(),
  ];
  const keys = [NATIVE, ...list.map((t) => t.address)];
  const found = adapterFor(chainKey);
  const result: DailyPrices = { prices: new Map(), pending: [], archive: true };
  if (!found || wanted.length === 0) return { ...result, archive: !!found };
  const db = options.db ?? (await getDb());

  const load = async () => {
    const rows = await db
      .select()
      .from(dailyPricesTable)
      .where(
        and(
          eq(dailyPricesTable.chain, chainKey),
          inArray(dailyPricesTable.day, wanted),
          inArray(dailyPricesTable.token, keys),
        ),
      );
    const byDay = new Map<string, Map<string, DailyPrice>>();
    for (const r of rows) {
      const day = byDay.get(r.day) ?? new Map<string, DailyPrice>();
      const usd = r.usd === null ? null : Number(r.usd);
      day.set(r.token, { usd: usd !== null && Number.isFinite(usd) && usd > 0 ? usd : null, source: r.source });
      byDay.set(r.day, day);
    }
    return byDay;
  };

  let saved = await load();
  // Newest days first: a short preview (the last 7 days) fills before a long history does.
  const missing = wanted.filter((d) => keys.some((k) => !saved.get(d)?.has(k))).reverse();
  const toRead = missing.slice(0, options.maxReads ?? MAX_DAY_READS);
  let archive = true;
  // A few days at once (each day is two old-state multicalls); the day blocks they need are found together first.
  if (toRead.length > 1) await dayCloseBlocks(chainKey, toRead, { db, now });
  const queue = [...toRead];
  const worker = async () => {
    while (queue.length && archive) {
      const day = queue.shift()!;
      const need = list.filter((t) => !saved.get(day)?.has(t.address));
      const key = `${chainKey}:${day}:${need.map((t) => t.address).join(",")}`;
      let job = inFlight.get(key);
      if (!job) {
        job = readDay(db, found, chainKey, day, need, !saved.get(day)?.has(NATIVE)).finally(() => inFlight.delete(key));
        inFlight.set(key, job);
      }
      const outcome = await job.catch((): ReadOutcome => "failed");
      // No node here keeps old state: nothing more can be read on this network now.
      if (outcome === "no-archive") archive = false;
    }
  };
  // The newest day alone first: a network without an old-state node stops after one try.
  const first = queue.splice(0, 1);
  const rest = queue.splice(0);
  queue.push(...first);
  await worker();
  queue.push(...rest);
  await Promise.all(Array.from({ length: PRICE_PARALLEL }, worker));
  saved = await load();
  for (const day of wanted) {
    const got = saved.get(day);
    if (got && keys.every((k) => got.has(k))) result.prices.set(day, got);
    else {
      if (got) result.prices.set(day, got);
      result.pending.push(day);
    }
  }
  return { ...result, archive };
}

/** Day-block searches at once per call (each is a few rounds of block-header reads on the free node rotation). */
export const DAY_BLOCK_PARALLEL = 6;
/** Searches in progress, shared by everyone asking for the same day (pages and the worker). */
const blockSearches = new Map<string, Promise<bigint | null>>();

function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The last blocks of many closed days at once: saved ones from one query, the rest searched a few at a time, newest
 * first, each search started from the saved blocks of the days around it (which brackets the time at once). Every
 * answer is saved and shared. Days before the chain existed come back as null.
 */
export async function dayCloseBlocks(
  chainKey: string,
  days: string[],
  options: { db?: Db; now?: number; max?: number } = {},
): Promise<Map<string, bigint | null>> {
  const now = options.now ?? Date.now();
  const out = new Map<string, bigint | null>();
  const found = adapterFor(chainKey);
  const wanted = [...new Set(days)].filter((d) => isDay(d) && isClosed(d, now)).sort();
  if (!found || wanted.length === 0) return out;
  const db = options.db ?? (await getDb());
  const rows = await db
    .select()
    .from(dayBlocks)
    .where(
      and(
        eq(dayBlocks.chain, chainKey),
        gte(dayBlocks.day, shiftDay(wanted[0]!, -8)),
        lte(dayBlocks.day, shiftDay(wanted.at(-1)!, 8)),
      ),
    );
  const known = new Map<string, bigint>(rows.map((r) => [r.day, r.block]));
  const queue = wanted
    .filter((d) => !known.has(d))
    .reverse()
    .slice(0, options.max ?? Number.POSITIVE_INFINITY);
  for (const d of wanted) if (known.has(d)) out.set(d, known.get(d)!);
  const near = (day: string) => {
    const hints: bigint[] = [];
    for (let k = 1; k <= 8; k++) {
      const before = known.get(shiftDay(day, -k));
      if (before !== undefined) {
        hints.push(before);
        break;
      }
    }
    for (let k = 1; k <= 8; k++) {
      const after = known.get(shiftDay(day, k));
      if (after !== undefined) {
        hints.push(after + 1n);
        break;
      }
    }
    return hints;
  };
  const worker = async () => {
    while (queue.length) {
      const day = queue.shift()!;
      const key = `${chainKey}:${day}`;
      let job = blockSearches.get(key);
      if (!job) {
        job = (async () => {
          const block = await found.adapter.getDayCloseBlock!(found.chain, day, near(day));
          if (block !== null) await db.insert(dayBlocks).values({ chain: chainKey, day, block }).onConflictDoNothing();
          return block;
        })().finally(() => blockSearches.delete(key));
        blockSearches.set(key, job);
      }
      const block = await job.catch(() => undefined);
      if (block === undefined) continue;
      out.set(day, block);
      if (block !== null) known.set(day, block);
    }
  };
  await Promise.all(Array.from({ length: DAY_BLOCK_PARALLEL }, worker));
  return out;
}

/** The last block of a closed UTC day on a network (saved once and shared); null before the chain existed. */
export async function dayCloseBlock(chainKey: string, day: string, db?: Db): Promise<bigint | null> {
  const found = adapterFor(chainKey);
  if (!found || !isDay(day) || !isClosed(day)) return null;
  return closeBlock(db ?? (await getDb()), found, chainKey, day);
}

async function closeBlock(
  db: Db,
  found: NonNullable<ReturnType<typeof adapterFor>>,
  chainKey: string,
  day: string,
): Promise<bigint | null> {
  const [saved] = await db
    .select()
    .from(dayBlocks)
    .where(and(eq(dayBlocks.chain, chainKey), eq(dayBlocks.day, day)));
  if (saved) return saved.block;
  const block = await found.adapter.getDayCloseBlock!(found.chain, day);
  if (block !== null) await db.insert(dayBlocks).values({ chain: chainKey, day, block }).onConflictDoNothing();
  return block;
}

/** Reads one day for the tokens still missing and saves every answer ("no price" included). */
async function readDay(
  db: Db,
  found: NonNullable<ReturnType<typeof adapterFor>>,
  chainKey: string,
  day: string,
  tokens: { address: string; decimals: number | null }[],
  withNative: boolean,
): Promise<ReadOutcome> {
  const block = await closeBlock(db, found, chainKey, day);
  if (block === null) {
    // Before the chain existed: nothing to price that day, saved as "no price".
    await save(db, chainKey, day, 0n, withNative, tokens, null);
    return "ok";
  }
  const prices = await found.adapter.getPricesAtBlock!(found.chain, tokens, block);
  if (!prices) return "no-archive";
  await save(db, chainKey, day, block, withNative, tokens, prices);
  return "ok";
}

async function save(
  db: Db,
  chainKey: string,
  day: string,
  block: bigint,
  withNative: boolean,
  tokens: { address: string }[],
  prices: {
    native: { usd: number; source: string } | null;
    tokens: Map<string, { usd: number; source: string }>;
  } | null,
) {
  const row = (token: string, price: { usd: number; source: string } | null | undefined) => ({
    chain: chainKey,
    token,
    day,
    usd: price && Number.isFinite(price.usd) && price.usd > 0 ? String(price.usd) : null,
    source: price?.source ?? null,
    block,
  });
  const rows = [
    ...(withNative ? [row(NATIVE, prices?.native)] : []),
    ...tokens.map((t) => row(t.address, prices?.tokens.get(t.address))),
  ];
  if (rows.length) await db.insert(dailyPricesTable).values(rows).onConflictDoNothing();
}
