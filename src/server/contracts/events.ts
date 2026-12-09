import "server-only";
import { type AbiEvent, type Hex, decodeEventLog, getAddress, pad, toEventSelector } from "viem";
import type { ChainConfig } from "@/config/chains";
import { type AbiField, eventSignatureOf, toAbiValue } from "@/lib/contracts/abi";
import { getEvmClient, logsClient } from "@/server/chains/evm/providers";

/**
 * A contract's events, decoded with its verified ABI (Contract Reader, Events tab). Searched newest first in block
 * ranges that shrink when a node refuses one (busy contracts have thousands of events per range), through the
 * log-search clients (logsClient: free nodes first; Alchemy only on Pay As You Go, inside its budget).
 *
 * Free: the newest PAGE events of the last FREE_BLOCKS blocks. Pro: any range, an address filter (an indexed topic
 * equal to the address, in any position) and more pages; each request reads at most MAX_RANGES ranges and returns a
 * cursor to continue.
 */
export const FREE_BLOCKS = 5_000;
export const PAGE = 50;
const MAX_RANGES = 24;
const FIRST_STEP = 128n;
const MAX_STEP = 4_096n;
const MIN_STEP = 16n;
const MAX_TIMES = 25;

export interface EventRow {
  block: number;
  logIndex: number;
  tx: string;
  /** Unix seconds; null when the block's time wasn't read. */
  time: number | null;
  /** null: an event not in the ABI (only its topic is shown). */
  name: string | null;
  signature: string | null;
  topic0: string | null;
  fields: AbiField[];
}

export interface EventPage {
  rows: EventRow[];
  /** Searched blocks (inclusive). */
  from: number;
  to: number;
  /** Continue below this point (`block:logIndex`); null when the whole range was searched. */
  cursor: string | null;
  /** Ranges the nodes refused even at the smallest size: some events may be missing. */
  gaps: number;
}

export interface EventQuery {
  events: AbiEvent[];
  /** topic0 of one event, or null for all. */
  topic0: string | null;
  /** Pro: only events with this address as an indexed argument. */
  involving: string | null;
  from: bigint;
  to: bigint;
  /** From a previous page: skip events at or after this point. */
  cursor: { block: bigint; logIndex: number } | null;
}

interface RawLog {
  address?: string;
  topics?: string[];
  data?: string;
  blockNumber?: string;
  logIndex?: string;
  transactionHash?: string;
  blockTimestamp?: string;
}

/** One raw log → a decoded row. Exported for tests. */
export function decodeRow(log: RawLog, bySelector: Map<string, AbiEvent>): EventRow | null {
  const block = Number(log.blockNumber);
  const logIndex = Number(log.logIndex);
  const topics = Array.isArray(log.topics) ? log.topics.filter((t) => /^0x[0-9a-fA-F]{64}$/.test(t)) : [];
  if (!Number.isSafeInteger(block) || !Number.isSafeInteger(logIndex)) return null;
  if (typeof log.transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(log.transactionHash)) return null;
  const time = log.blockTimestamp ? Number(log.blockTimestamp) : null;
  const base = { block, logIndex, tx: log.transactionHash, time: Number.isSafeInteger(time) ? time : null };
  const event = topics[0] ? bySelector.get(topics[0].toLowerCase()) : undefined;
  if (event) {
    try {
      const decoded = decodeEventLog({
        abi: [event],
        data: (log.data ?? "0x") as Hex,
        topics: topics as [Hex, ...Hex[]],
        strict: true,
      });
      const args = decoded.args as Record<string, unknown> | unknown[];
      const fields = event.inputs.map((p, i) => ({
        name: p.name || `${p.type}_${i}`,
        type: p.type,
        value: toAbiValue(p, Array.isArray(args) ? args[i] : p.name ? args[p.name] : undefined),
      }));
      return { ...base, name: event.name, signature: eventSignatureOf(event), topic0: topics[0]!, fields };
    } catch {
      // Same selector, different indexed layout (or junk data): shown as unknown.
    }
  }
  return { ...base, name: null, signature: null, topic0: topics[0] ?? null, fields: [] };
}

function isTooWide(error: unknown): boolean {
  const text =
    String((error as { details?: string; message?: string })?.details ?? "") + String((error as Error)?.message ?? "");
  return /range|too many|limit|exceed|10000|timeout|timed out|response size|query returned more/i.test(text);
}

/** Newest-first search; see the file comment. */
export async function contractEvents(chain: ChainConfig, address: string, query: EventQuery): Promise<EventPage> {
  const client = logsClient(chain);
  const target = getAddress(address);
  const bySelector = new Map(query.events.map((e) => [toEventSelector(e).toLowerCase(), e]));
  const topicSets: (Hex | null)[][] = query.involving
    ? [1, 2, 3].map((position) => {
        const topics: (Hex | null)[] = [(query.topic0 as Hex) ?? null, null, null, null].slice(0, position + 1);
        topics[position] = pad(getAddress(query.involving!) as Hex).toLowerCase() as Hex;
        return topics;
      })
    : [query.topic0 ? [query.topic0 as Hex] : []];
  const rows: EventRow[] = [];
  let to = query.cursor ? query.cursor.block : query.to;
  let step = FIRST_STEP;
  let gaps = 0;
  let ranges = 0;
  let searchedDown = to + 1n;
  while (to >= query.from && ranges < MAX_RANGES && rows.length < PAGE) {
    const from = to - step + 1n > query.from ? to - step + 1n : query.from;
    ranges += 1;
    try {
      const found: RawLog[] = [];
      for (const topics of topicSets) {
        const logs = (await client.request({
          method: "eth_getLogs",
          params: [
            {
              address: target,
              fromBlock: `0x${from.toString(16)}`,
              toBlock: `0x${to.toString(16)}`,
              ...(topics.length > 0 ? { topics } : {}),
            },
          ],
        } as never)) as RawLog[];
        if (Array.isArray(logs)) found.push(...logs);
      }
      for (const log of found) {
        const row = decodeRow(log, bySelector);
        if (!row) continue;
        if (query.cursor && BigInt(row.block) === query.cursor.block && row.logIndex >= query.cursor.logIndex) continue;
        if (rows.some((r) => r.block === row.block && r.logIndex === row.logIndex)) continue;
        rows.push(row);
      }
      searchedDown = from;
      to = from - 1n;
      if (found.length === 0 && step < MAX_STEP) step *= 2n;
    } catch (error) {
      if (step > MIN_STEP && isTooWide(error)) {
        step /= 4n;
        if (step < MIN_STEP) step = MIN_STEP;
        continue;
      }
      if (step > MIN_STEP) throw error;
      gaps += 1;
      searchedDown = from;
      to = from - 1n;
    }
  }
  rows.sort((a, b) => b.block - a.block || b.logIndex - a.logIndex);
  const page = rows.slice(0, PAGE);
  const last = page[page.length - 1];
  const more = rows.length > PAGE || to >= query.from;
  const cursor = !more ? null : rows.length > PAGE && last ? `${last.block}:${last.logIndex}` : `${to + 1n}:0`;
  await addTimes(chain, page);
  return {
    rows: page,
    from: Number(searchedDown),
    to: Number(query.cursor ? query.cursor.block : query.to),
    cursor,
    gaps,
  };
}

/** Block times for rows the node didn't give one (at most MAX_TIMES distinct blocks). */
async function addTimes(chain: ChainConfig, rows: EventRow[]): Promise<void> {
  const blocks = [...new Set(rows.filter((r) => r.time === null).map((r) => r.block))].slice(0, MAX_TIMES);
  if (blocks.length === 0) return;
  const client = getEvmClient(chain);
  const times = new Map<number, number>();
  await Promise.all(
    blocks.map(async (block) => {
      const found = await client.getBlock({ blockNumber: BigInt(block) }).catch(() => null);
      if (found) times.set(block, Number(found.timestamp));
    }),
  );
  for (const row of rows) if (row.time === null) row.time = times.get(row.block) ?? null;
}
