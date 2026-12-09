import "server-only";
import { BlockNotFoundError, type PublicClient } from "viem";
import type { ChainConfig } from "@/config/chains";
import { clientFor, getEvmClient, providersFor } from "./providers";

/**
 * Block ↔ time on an EVM chain, read from real block headers (block times aren't regular, so nothing is assumed).
 * Date → block: the first block at or after the time. B-014: the reads go out in rounds of a few blocks at once
 * instead of one after another (one round ≈ one network round trip):
 * 1. the newest block;
 * 2. block 1 and blocks 10, 100, 1,000 … back from the newest, which bracket the time within a factor of ten and give
 *    the local block time;
 * 3. then, each round, the block the bracket's times point to plus blocks spread around it (±1, ±8, ±64 steps), until
 *    the bracket is two neighbouring blocks.
 * About 5 rounds and 30–40 header reads per chain. A future time gives an estimate from the recent average block
 * time, labelled so.
 */
export interface BlockAtTime {
  chain: string;
  block: number;
  /** Unix seconds of that block (or the requested time, for an estimate). */
  time: number;
  estimate: boolean;
}

const MAX_ROUNDS = 24;

/**
 * One block's time. Some free nodes answer "no such block" for old blocks they don't keep (Optimism before its 2023
 * upgrade, early Avalanche blocks on publicnode), which the node rotation takes as a real answer: those blocks are
 * asked of each node in turn.
 */
async function headerTime(chain: ChainConfig, client: PublicClient, n: number): Promise<number> {
  try {
    return Number((await client.getBlock({ blockNumber: BigInt(n) })).timestamp);
  } catch (error) {
    if (!(error instanceof BlockNotFoundError)) throw error;
    for (const provider of providersFor(chain)) {
      const block = await clientFor(chain, provider)
        .getBlock({ blockNumber: BigInt(n) })
        .catch(() => null);
      if (block) return Number(block.timestamp);
    }
    throw error;
  }
}

async function headers(
  chain: ChainConfig,
  client: PublicClient,
  cache: Map<number, number>,
  blocks: number[],
): Promise<void> {
  const wanted = [...new Set(blocks)].filter((n) => !cache.has(n));
  const times = await Promise.all(wanted.map((n) => headerTime(chain, client, n)));
  wanted.forEach((n, i) => cache.set(n, times[i]!));
}

/** The tightest bracket the known headers give: the last block before the time and the first at or after it. */
function bracket(cache: Map<number, number>, time: number): { lo: number; hi: number } {
  let lo = -Infinity;
  let hi = Infinity;
  for (const [n, t] of cache) {
    if (t < time && n > lo) lo = n;
    if (t >= time && n < hi) hi = n;
  }
  return { lo, hi };
}

export async function evmBlockAtTime(chain: ChainConfig, time: number, near: number[] = []): Promise<BlockAtTime> {
  const client = getEvmClient(chain);
  const cache = new Map<number, number>();
  const latest = await client.getBlock({ blockTag: "latest" });
  const newest = Number(latest.number);
  const newestTime = Number(latest.timestamp);
  cache.set(newest, newestTime);
  if (time > newestTime) {
    const back = Math.min(newest - 1, 10_000);
    await headers(chain, client, cache, [newest - back]);
    const avg = (newestTime - cache.get(newest - back)!) / back;
    return { chain: chain.key, block: newest + Math.ceil((time - newestTime) / avg), time, estimate: true };
  }
  // Known blocks near the time (e.g. the saved last blocks of the days around it) usually bracket it at once, which
  // skips the factor-of-ten round (Portfolio history: about 2 rounds a day instead of 5).
  const hints = near.filter((n) => Number.isInteger(n) && n > 1 && n < newest);
  if (hints.length) {
    await headers(chain, client, cache, hints);
    const { lo, hi } = bracket(cache, time);
    if (Number.isFinite(lo) && Number.isFinite(hi)) return search(chain, client, cache, time);
  }
  // Block 0 of some chains has timestamp 0; start from block 1.
  const decades: number[] = [1];
  for (let back = 10; back < newest - 1; back *= 10) decades.push(newest - back);
  await headers(chain, client, cache, decades);
  if (time <= cache.get(1)!) return { chain: chain.key, block: 1, time: cache.get(1)!, estimate: false };
  return search(chain, client, cache, time);
}

/** Narrows a bracket to two neighbouring blocks. Invariant: time(lo) < target <= time(hi). */
async function search(
  chain: ChainConfig,
  client: PublicClient,
  cache: Map<number, number>,
  time: number,
): Promise<BlockAtTime> {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { lo, hi } = bracket(cache, time);
    if (hi - lo <= 1) break;
    const loTime = cache.get(lo)!;
    const hiTime = cache.get(hi)!;
    const guess = lo + Math.round(((time - loTime) / Math.max(1, hiTime - loTime)) * (hi - lo));
    const step = Math.max(1, Math.round((hi - lo) / 256));
    const probes = [0, -1, 1, -8, 8, -64, 64].map((k) => guess + k * step).filter((n) => n > lo && n < hi);
    // Never stuck: when every probe falls outside, bisect.
    await headers(chain, client, cache, probes.length ? probes : [Math.floor((lo + hi) / 2)]);
  }
  const { hi } = bracket(cache, time);
  return { chain: chain.key, block: hi, time: cache.get(hi)!, estimate: false };
}

export async function evmBlockTime(
  chain: ChainConfig,
  block: number,
): Promise<{ chain: string; block: number; time: number } | null> {
  const client = getEvmClient(chain);
  const time = await headerTime(chain, client, block).catch(() => null);
  return time === null ? null : { chain: chain.key, block, time };
}
