import "server-only";
import { type PublicClient, getAddress, parseAbi, toFunctionSelector } from "viem";
import type { ChainConfig } from "@/config/chains";
import {
  MAX_OPERATIONS,
  type RawTimelockLog,
  TIMELOCK_EVENTS,
  type TimelockInfo,
  type TimelockKind,
  operationStatus,
  parseTimelockLogs,
} from "@/lib/timelock/types";
import { clientFor, getEvmClient, providersFor } from "./providers";
import { alchemyPlan } from "./alchemy-current";

/**
 * Timelock inspector (F-174). One multicall finds whether the contract is a timelock (OZ getMinDelay, or Compound's
 * delay + GRACE_PERIOD + admin); only then are its recent events read from free nodes (up to MAX_STEPS ranges of STEP
 * blocks, newest first; free nodes keep events of recent blocks only, about 10,000–20,000 blocks when checked on
 * 2026-12-07, and Alchemy's free plan allows 10 blocks a search) and each listed operation's state is read from the
 * contract in one multicall. The state is exact; operations scheduled before the searched blocks aren't listed.
 *
 * API-cost: low for most contracts (one multicall); for a timelock up to MAX_STEPS log reads per free node, a block
 * reads and one multicall. Level: Free, limited (window and MAX_OPERATIONS rows; cached 10 minutes by the caller).
 */
export const MAX_STEPS = 5;
const STEP = 10_000n;

const abi = parseAbi([
  "function getMinDelay() view returns (uint256)",
  "function delay() view returns (uint256)",
  "function GRACE_PERIOD() view returns (uint256)",
  "function admin() view returns (address)",
  "function getTimestamp(bytes32 id) view returns (uint256)",
  "function queuedTransactions(bytes32 hash) view returns (bool)",
]);

const MAX_DELAY = 10n ** 9n;

async function detect(
  client: PublicClient,
  address: `0x${string}`,
): Promise<{ kind: TimelockKind; minDelay: number; gracePeriod: number | null } | null> {
  const r = await client.multicall({
    allowFailure: true,
    contracts: (["getMinDelay", "delay", "GRACE_PERIOD", "admin"] as const).map((functionName) => ({
      address,
      abi,
      functionName,
    })) as never[],
  });
  const value = (i: number) => (r[i]?.status === "success" ? (r[i]!.result as unknown) : null);
  const minDelay = value(0);
  if (typeof minDelay === "bigint" && minDelay < MAX_DELAY)
    return { kind: "openzeppelin", minDelay: Number(minDelay), gracePeriod: null };
  const [delay, grace, admin] = [value(1), value(2), value(3)];
  if (
    typeof delay === "bigint" &&
    delay < MAX_DELAY &&
    typeof grace === "bigint" &&
    grace < MAX_DELAY &&
    typeof admin === "string"
  )
    return { kind: "compound", minDelay: Number(delay), gracePeriod: Number(grace) };
  return null;
}

export async function getEvmTimelock(chain: ChainConfig, address: string): Promise<TimelockInfo | null> {
  const target = getAddress(address.toLowerCase());
  const client = getEvmClient(chain);
  const found = await detect(client, target);
  if (!found) return null;
  const head = await client.getBlockNumber();
  const topics =
    found.kind === "openzeppelin"
      ? [TIMELOCK_EVENTS.callScheduled, TIMELOCK_EVENTS.callExecuted, TIMELOCK_EVENTS.cancelled]
      : [TIMELOCK_EVENTS.queueTransaction, TIMELOCK_EVENTS.executeTransaction, TIMELOCK_EVENTS.cancelTransaction];
  // Newest range first; free nodes keep events of recent blocks only, so the search stops at the first range none
  // of them serves (said on the page as "since").
  const ranges: [bigint, bigint][] = [];
  for (let i = 0n; i < BigInt(MAX_STEPS); i++) {
    const to = head - i * STEP;
    if (to < 0n) break;
    ranges.push([to - STEP + 1n < 0n ? 0n : to - STEP + 1n, to]);
  }
  // Free providers first; Alchemy last, and only on Pay As You Go (no block-range limit there; 10 blocks on its free
  // plan). Its calls are metered and stop at its daily budget like every other read.
  const providers = [
    ...providersFor(chain).filter((p) => p.kind !== "alchemy"),
    ...(alchemyPlan.wideLogs ? providersFor(chain).filter((p) => p.kind === "alchemy") : []),
  ];
  const pages = await Promise.all(
    ranges.map(async ([a, b]) => {
      for (const provider of providers) {
        try {
          return (await clientFor(chain, provider).request({
            method: "eth_getLogs",
            params: [
              { address: target, fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}`, topics: [topics] },
            ],
          } as never)) as RawTimelockLog[];
        } catch {
          // The next free node may keep more blocks or allow wider searches.
        }
      }
      return null;
    }),
  );
  const served = pages.findIndex((p) => p === null);
  const read = served === -1 ? pages : pages.slice(0, served);
  const partial = served !== -1;
  const from = read.length > 0 ? ranges[read.length - 1]![0] : head;
  const parsed = parseTimelockLogs(found.kind, (read as RawTimelockLog[][]).flat(), (s) => toFunctionSelector(s));
  const shown = parsed.scheduled.slice(0, MAX_OPERATIONS);
  const ids = [...new Set(shown.map((o) => o.id))];
  const [states, since] = await Promise.all([
    ids.length === 0
      ? Promise.resolve([])
      : client.multicall({
          allowFailure: true,
          contracts: ids.map((id) => ({
            address: target,
            abi,
            functionName: found.kind === "openzeppelin" ? "getTimestamp" : "queuedTransactions",
            args: [id as `0x${string}`],
          })) as never[],
        }),
    client
      .getBlock({ blockNumber: from })
      .then((b) => Number(b.timestamp))
      .catch(() => null),
  ]);
  const state = new Map(
    ids.map((id, i) => {
      const s = states[i] as { status: string; result?: unknown } | undefined;
      const v =
        s?.status === "success" && (typeof s.result === "bigint" || typeof s.result === "boolean") ? s.result : null;
      return [id, v] as const;
    }),
  );
  const now = Math.floor(Date.now() / 1000);
  return {
    chain: chain.key,
    address: target.toLowerCase(),
    kind: found.kind,
    minDelay: found.minDelay,
    gracePeriod: found.gracePeriod,
    operations: shown.map(({ delay: _delay, eta: _eta, ...op }) => {
      const full = { ...op, delay: _delay, eta: _eta };
      return { ...op, ...operationStatus(found.kind, full, state.get(op.id) ?? null, parsed, now, found.gracePeriod) };
    }),
    more: parsed.scheduled.length > MAX_OPERATIONS,
    recentBlocks: read.length === 0 ? 0 : Number(head - from + 1n),
    since,
    partial,
    checkedAt: Date.now(),
  };
}
