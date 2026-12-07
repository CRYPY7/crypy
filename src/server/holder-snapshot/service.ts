import "server-only";
import { randomBytes } from "node:crypto";
import { type PublicClient, erc20Abi, getAddress } from "viem";
import { type ChainConfig, getChain } from "@/config/chains";
import { exchangeWallet } from "@/config/exchange-wallets";
import { burnAddresses, knownContract } from "@/config/known-contracts";
import { accountTypes } from "@/lib/batch-scan/read";
import { type HolderCharts, HolderGrowth, dayOf, distribution } from "@/lib/holder-snapshot/charts";
import {
  type HolderLabel,
  type HolderRow,
  type RawTransfer,
  type SnapshotSummary,
  rankHolders,
  shareOf,
  summarize,
} from "@/lib/holder-snapshot/replay";
import { noteAlchemyLimited, waitForAlchemy } from "@/server/chains/evm/alchemy-pace";
import {
  BudgetExhaustedError,
  type Provider,
  alchemyProvider,
  alchemyUnits,
  archiveClient,
  budgetExhausted,
  getEvmClient,
  recordUsage,
} from "@/server/chains/evm/providers";
import { lockerAt } from "@/server/chains/evm/security/lockers";
import { findPools } from "@/server/chains/evm/security/pools";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { classifySnapshot } from "@/lib/outcomes/classify";
import { recordOutcome } from "@/server/outcomes/record";
import { redactKeys } from "@/server/redact";

/**
 * Holder snapshot jobs (Revenue Phase A, owner decision 2026-12-04).
 *
 * A snapshot replays the token's whole Transfer history up to one block from Alchemy's Transfers API (free nodes can't
 * search that far back): 1,000 transfers a page, 120 units each. Jobs run as visitor work (a person started them and
 * they are capped per person per day), not `runInBackground`: the background share of the daily allowance is used up
 * by the server's own jobs, which refused every snapshot ("budget") on 2026-12-04. The largest holders' balances are then read from the token itself at the same
 * block (balanceOf); where they differ from the history (rebasing or reflection tokens) the token's own figure wins
 * and the row says so. Holder types (wallet / contract) and labels (burn address, liquidity pool, lock contract, the
 * token itself, known contracts) are added for the largest holders.
 *
 * Jobs and results live in this process's memory: a finished snapshot of a token at a block is shared by everyone who
 * asks for the same one within an hour (the data is public). Nothing about who asked is stored.
 */
const MAX_PAGES = 150;
const PAGE_SIZE = 1_000;
const PAGE_TIMEOUT_MS = 20_000;
const PAGE_WAIT_MS = 30_000;
/** Largest holders checked against balanceOf, typed and labelled. */
const VERIFY_MAX = 5_000;
const TYPE_MAX = 1_000;
const VERIFY_CHUNK = 500;
const TYPE_CHUNK = 200;
const MAX_RUNNING = 2;
const MAX_QUEUED = 10;
const KEEP_MS = 60 * 60_000;
const MAX_JOBS = 200;

export type SnapshotStatus = "queued" | "running" | "done" | "failed";
export type SnapshotError = "too-many" | "budget" | "unavailable" | "not-token" | "error";

export interface SnapshotToken {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
}

export interface SnapshotResult {
  token: SnapshotToken;
  rows: HolderRow[];
  summary: SnapshotSummary;
  /** Balances were checked against the token at the block (false when no node kept that block's state). */
  checked: boolean;
  /** Holder charts (F-066, F-067): from the same replay, no extra reads. Shown with the full list (Pro or unlocked). */
  charts: HolderCharts;
}

interface Job {
  id: string;
  key: string;
  chain: string;
  token: string;
  block: bigint;
  status: SnapshotStatus;
  transfers: number;
  pages: number;
  error: SnapshotError | null;
  result: SnapshotResult | null;
  /** Subjects (u:<user> / v:<hash>) that may read the full list. */
  unlocked: Set<string>;
  /** Subjects that started or asked for this snapshot (only they can read it). */
  viewers: Set<string>;
  /** Subjects whose daily snapshot was counted for this job (given back once if it fails). */
  charged: Set<string>;
  /** Started as "now" (shared with later "now" requests for a few minutes). */
  now: boolean;
  createdAt: number;
  finishedAt: number | null;
}

const holder = globalThis as unknown as { __crypyHolderSnapshots?: Map<string, Job> };
const jobs = (holder.__crypyHolderSnapshots ??= new Map<string, Job>());

export class SnapshotBusy extends Error {}

function prune(now = Date.now()) {
  for (const [id, job] of jobs) if (job.finishedAt !== null && now - job.finishedAt > KEEP_MS) jobs.delete(id);
  while (jobs.size > MAX_JOBS) {
    const oldest = [...jobs.values()].find((j) => j.finishedAt !== null);
    if (!oldest) break;
    jobs.delete(oldest.id);
  }
}

/** Whether a chain can take snapshots now: Alchemy is configured there and today's allowance has room. */
export function snapshotAvailability(chain: ChainConfig): "ok" | "unavailable" | "budget" {
  const provider = alchemyProvider(chain);
  if (!provider) return "unavailable";
  return budgetExhausted(provider) ? "budget" : "ok";
}

/** A running or queued job of this subject, if any (one at a time per person). */
export function activeJobOf(subject: string): string | null {
  for (const job of jobs.values()) {
    if ((job.status === "queued" || job.status === "running") && job.viewers.has(subject)) return job.id;
  }
  return null;
}

/** "Now" snapshots started this recently are shared instead of read again. */
const NOW_SHARE_MS = 10 * 60_000;

/**
 * A finished or running snapshot of the same token that can be shared instead of starting a new one: the same block,
 * or for "now", one started as "now" in the last 10 minutes.
 */
export function existingSnapshot(
  chainKey: string,
  token: string,
  at: { now: true } | { block: bigint },
): string | null {
  prune();
  const prefix = `${chainKey}:${token.toLowerCase()}:`;
  for (const job of jobs.values()) {
    if (job.status === "failed" || !job.key.startsWith(prefix)) continue;
    if ("block" in at ? job.block === at.block : job.now && Date.now() - job.createdAt < NOW_SHARE_MS) return job.id;
  }
  return null;
}

/** Lets another person see an existing snapshot. */
export function joinSnapshot(id: string, subject: string): void {
  jobs.get(id)?.viewers.add(subject);
}

/** Starts a snapshot. `charged`: the person's daily snapshot was counted for it. */
export function startSnapshot(
  subject: string,
  chain: ChainConfig,
  token: string,
  block: bigint,
  options: { now: boolean; charged: boolean },
): string {
  prune();
  const key = `${chain.key}:${token.toLowerCase()}:${block}`;
  const waiting = [...jobs.values()].filter((j) => j.status === "queued").length;
  if (waiting >= MAX_QUEUED) throw new SnapshotBusy();
  const job: Job = {
    id: randomBytes(16).toString("hex"),
    key,
    chain: chain.key,
    token: getAddress(token),
    block,
    status: "queued",
    transfers: 0,
    pages: 0,
    error: null,
    result: null,
    unlocked: new Set(),
    viewers: new Set([subject]),
    charged: new Set(options.charged ? [subject] : []),
    now: options.now,
    createdAt: Date.now(),
    finishedAt: null,
  };
  jobs.set(job.id, job);
  pump();
  return job.id;
}

/** A job the subject may see. */
export function snapshotFor(id: string, subject: string): Job | null {
  const job = jobs.get(id);
  return job && job.viewers.has(subject) ? job : null;
}

export function unlockSnapshot(job: Job, subject: string): void {
  job.unlocked.add(subject);
}

/** Failures that aren't the token's doing: the person's daily snapshot is given back (true once per person). */
export function claimRefund(job: Job, subject: string): boolean {
  if (job.status !== "failed" || job.error === "not-token" || !job.charged.has(subject)) return false;
  job.charged.delete(subject);
  return true;
}

export type SnapshotJob = Job;

function pump() {
  const running = [...jobs.values()].filter((j) => j.status === "running").length;
  const next = [...jobs.values()].filter((j) => j.status === "queued").slice(0, Math.max(0, MAX_RUNNING - running));
  for (const job of next) {
    job.status = "running";
    void runJob(job).finally(pump);
  }
}

class TooMany extends Error {}
class NotToken extends Error {}
class Unavailable extends Error {}

async function runJob(job: Job): Promise<void> {
  try {
    const chain = getChain(job.chain)!;
    const provider = alchemyProvider(chain);
    if (!provider) throw new Unavailable();
    const client = getEvmClient(chain);
    const head = await client.getBlockNumber();
    // Recent blocks: any node keeps their state. Older ones need an archive node (Alchemy).
    const stateClient = head - job.block <= 100n ? client : archiveClient(chain);
    const [details, supply] = await Promise.all([
      evmTokenDetails(client, chain.key, [job.token]).then((m) => m.get(job.token.toLowerCase()) ?? null),
      stateClient
        ? stateClient
            .readContract({
              address: job.token as `0x${string}`,
              abi: erc20Abi,
              functionName: "totalSupply",
              blockNumber: job.block,
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    if (!details) throw new NotToken();
    const balances = new Map<string, bigint>();
    // The replay also counts holders day by day (F-067): the same pass, no extra reads.
    const growth = new HolderGrowth(balances);
    let pageKey: string | undefined;
    do {
      if (job.pages >= MAX_PAGES) throw new TooMany();
      const page = await transfersPage(provider, job.token, job.block, pageKey);
      growth.apply(page.transfers);
      job.pages++;
      job.transfers += page.transfers.length;
      pageKey = page.pageKey;
    } while (pageKey);

    let ranked = rankHolders(balances);
    const corrected = new Set<string>();
    let checked = false;
    if (stateClient && ranked.length > 0) {
      const top = ranked.slice(0, VERIFY_MAX);
      const onChain = await balancesAt(
        stateClient,
        job.token,
        top.map((h) => h.address),
        job.block,
      );
      if (onChain) {
        checked = true;
        top.forEach((h, i) => {
          const actual = onChain[i];
          if (actual !== null && actual !== undefined && actual !== h.balance) {
            balances.set(h.address, actual);
            corrected.add(h.address);
          }
        });
        ranked = rankHolders(balances);
      }
    }
    const labels = await labelsFor(
      chain,
      job.token,
      ranked.slice(0, TYPE_MAX).map((h) => h.address),
    );
    const types = await typesAt(
      stateClient ?? client,
      ranked.slice(0, TYPE_MAX).map((h) => h.address),
      job.block,
    );
    const rows: HolderRow[] = ranked.map((h, i) => ({
      rank: i + 1,
      address: getAddress(h.address),
      balance: h.balance.toString(),
      share: shareOf(h.balance, supply),
      type: i < TYPE_MAX ? (types[i] ?? null) : null,
      label: labels.get(h.address)?.label ?? (burnAddresses[h.address] ? "burn" : null),
      labelName: labels.get(h.address)?.name ?? null,
      corrected: corrected.has(h.address),
    }));
    job.result = {
      token: { address: job.token, name: details.name, symbol: details.symbol, decimals: details.decimals },
      rows,
      summary: summarize(rows, supply, checked ? Math.min(ranked.length, VERIFY_MAX) : 0),
      checked,
      charts: { distribution: distribution(rows, supply), growth: growth.series() },
    };
    job.status = "done";
    recordOutcome(
      "holder-snapshot",
      classifySnapshot({ checked, corrected: corrected.size }),
      Date.now() - job.createdAt,
    );
  } catch (error) {
    job.status = "failed";
    job.error =
      error instanceof TooMany
        ? "too-many"
        : error instanceof BudgetExhaustedError
          ? "budget"
          : error instanceof Unavailable
            ? "unavailable"
            : error instanceof NotToken
              ? "not-token"
              : "error";
    recordOutcome(
      "holder-snapshot",
      job.error === "not-token" || job.error === "too-many"
        ? { outcome: "full", reasons: [] }
        : { outcome: job.error === "error" ? "error" : "partial", reasons: [job.error] },
      Date.now() - job.createdAt,
    );
    if (job.error === "error") {
      console.warn(
        `[crypy] holder snapshot on ${job.chain} failed: ${redactKeys(error instanceof Error ? error.message : String(error))}`,
      );
    }
  } finally {
    job.finishedAt = Date.now();
  }
}

/** One page of the token's transfers, oldest first, up to the snapshot block. */
async function transfersPage(
  provider: Provider,
  token: string,
  block: bigint,
  pageKey: string | undefined,
): Promise<{ transfers: (RawTransfer & { day: string | null })[]; pageKey?: string }> {
  const method = "alchemy_getAssetTransfers";
  if (budgetExhausted(provider)) throw new BudgetExhaustedError(provider.name);
  await waitForAlchemy(alchemyUnits(method), PAGE_WAIT_MS);
  recordUsage(provider, method);
  const params = {
    fromBlock: "0x0",
    toBlock: `0x${block.toString(16)}`,
    contractAddresses: [token],
    category: ["erc20"],
    order: "asc",
    excludeZeroValue: true,
    // The block time of each transfer, for the holder-growth chart (same compute units as without it).
    withMetadata: true,
    maxCount: `0x${PAGE_SIZE.toString(16)}`,
    ...(pageKey ? { pageKey } : {}),
  };
  const response = await limitedFetch(provider.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [params] }),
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
  const wanted = token.toLowerCase();
  const transfers: (RawTransfer & { day: string | null })[] = [];
  for (const raw of json.result.transfers ?? []) {
    const t = parseTransfer(raw, wanted);
    if (t)
      transfers.push({
        ...t,
        day: dayOf((raw as { metadata?: { blockTimestamp?: unknown } }).metadata?.blockTimestamp),
      });
  }
  return { transfers, pageKey: json.result.pageKey || undefined };
}

/** A transfer from Alchemy's answer (untrusted): addresses and the raw hex amount, for this token only. */
export function parseTransfer(raw: unknown, token: string): RawTransfer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { from?: unknown; to?: unknown; rawContract?: { value?: unknown; address?: unknown } };
  const from = typeof r.from === "string" ? r.from.toLowerCase() : "";
  const to = typeof r.to === "string" ? r.to.toLowerCase() : "";
  const contract = typeof r.rawContract?.address === "string" ? r.rawContract.address.toLowerCase() : "";
  const value = r.rawContract?.value;
  if (!/^0x[0-9a-f]{40}$/.test(from) || !/^0x[0-9a-f]{40}$/.test(to) || contract !== token) return null;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  return { from, to, value: BigInt(value) };
}

async function balancesAt(
  client: PublicClient,
  token: string,
  addresses: string[],
  block: bigint,
): Promise<(bigint | null)[] | null> {
  try {
    const out: (bigint | null)[] = [];
    for (let i = 0; i < addresses.length; i += VERIFY_CHUNK) {
      const chunk = addresses.slice(i, i + VERIFY_CHUNK);
      const results = await client.multicall({
        allowFailure: true,
        blockNumber: block,
        contracts: chunk.map((a) => ({
          address: token as `0x${string}`,
          abi: erc20Abi,
          functionName: "balanceOf" as const,
          args: [a as `0x${string}`] as const,
        })),
      });
      for (const r of results) out.push(r.status === "success" ? (r.result as bigint) : null);
    }
    return out;
  } catch {
    return null;
  }
}

async function typesAt(client: PublicClient, addresses: string[], block: bigint) {
  const out: (HolderRow["type"] | null)[] = [];
  for (let i = 0; i < addresses.length; i += TYPE_CHUNK) {
    const chunk = addresses.slice(i, i + TYPE_CHUNK).map((a) => getAddress(a));
    const types = await accountTypes(client, chunk, block).catch(() => chunk.map(() => null));
    out.push(...types);
  }
  return out;
}

/** Labels for the largest holders: the token itself, its liquidity pools, lock contracts, exchange wallets and known contracts. */
async function labelsFor(
  chain: ChainConfig,
  token: string,
  addresses: string[],
): Promise<Map<string, { label: HolderLabel; name: string | null }>> {
  const out = new Map<string, { label: HolderLabel; name: string | null }>();
  out.set(token.toLowerCase(), { label: "token", name: null });
  const pools = await findPools(getEvmClient(chain), chain.key, token).catch(() => []);
  for (const p of pools) out.set(p.address.toLowerCase(), { label: "pool", name: p.dex.name });
  for (const a of addresses) {
    if (out.has(a)) continue;
    const locker = lockerAt(chain.key, a);
    if (locker) {
      out.set(a, { label: "locker", name: locker.name });
      continue;
    }
    const exchange = exchangeWallet(chain.key, a);
    if (exchange) {
      out.set(a, { label: "exchange", name: exchange.exchange });
      continue;
    }
    const known = knownContract(chain.key, a);
    if (known) out.set(a, { label: known.kind === "burn" ? "burn" : "known", name: known.name });
  }
  return out;
}

/** For tests: forget every job. */
export function resetSnapshots() {
  jobs.clear();
}
