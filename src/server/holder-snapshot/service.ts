import "server-only";
import { randomBytes } from "node:crypto";
import { type PublicClient, erc20Abi, getAddress } from "viem";
import { type ChainConfig, getChain } from "@/config/chains";
import { burnAddresses } from "@/config/known-contracts";
import { accountTypes } from "@/lib/batch-scan/read";
import { type HolderCharts, HolderGrowth, dayOf, distribution } from "@/lib/holder-snapshot/charts";
import {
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
import { addressLabels } from "@/server/chains/evm/security/address-labels";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { classifySnapshot } from "@/lib/outcomes/classify";
import { recordOutcome } from "@/server/outcomes/record";
import { redactKeys } from "@/server/redact";
import { readSavedOne, saveResults } from "@/server/saved/store";
import { memoCache } from "@/server/memo";
import type { TransferSample } from "@/lib/holder-snapshot/estimate";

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
export type SnapshotError = "too-many" | "budget" | "unavailable" | "not-token" | "cancelled" | "error";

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
  /** Estimated transfers up to the block (task 8b), for the progress bar; null when not estimated. */
  estimate: number | null;
  /** When the transfer history started being read (after any wait in line). */
  startedAt: number | null;
  /** Everyone who asked for it cancelled: the job stops at the next page. */
  cancelled: boolean;
  /** Transfers carried over from an earlier attempt of the same snapshot that stopped on an error. */
  carried: number;
  symbol: string | null;
  createdAt: number;
  finishedAt: number | null;
}

const holder = globalThis as unknown as { __crypyHolderSnapshots?: Map<string, Job> };
const jobs = (holder.__crypyHolderSnapshots ??= new Map<string, Job>());

export class SnapshotBusy extends Error {}

/**
 * Where a snapshot that stopped on an error (a provider failure or the daily allowance) had got to (task 8b): the
 * balances so far and the next page. A new attempt at the same token and block carries on from here instead of reading
 * the history again. Kept 30 minutes.
 */
interface PartialRun {
  balances: Map<string, bigint>;
  growth: HolderGrowth;
  pageKey: string;
  pages: number;
  transfers: number;
  savedAt: number;
}
const RESUME_MS = 30 * 60_000;
const partialHolder = globalThis as unknown as { __crypyHolderPartials?: Map<string, PartialRun> };
const partials = (partialHolder.__crypyHolderPartials ??= new Map<string, PartialRun>());

function takePartial(key: string): PartialRun | null {
  const found = partials.get(key);
  partials.delete(key);
  return found && Date.now() - found.savedAt < RESUME_MS ? found : null;
}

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
  options: { now: boolean; charged: boolean; estimate?: number | null },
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
    estimate: options.estimate ?? null,
    startedAt: null,
    cancelled: false,
    carried: 0,
    symbol: null,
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

/**
 * Cancels a person's waiting or running snapshot (task 8b). They stop seeing it; when nobody else is following it, the
 * job stops at its next page. Returns true when the person's daily snapshot should be given back (once): a cancelled
 * run is never charged.
 */
export function cancelSnapshot(job: Job, subject: string): boolean {
  if (job.status !== "queued" && job.status !== "running") return false;
  job.viewers.delete(subject);
  if (job.viewers.size === 0) {
    job.cancelled = true;
    if (job.status === "queued") {
      job.status = "failed";
      job.error = "cancelled";
      job.finishedAt = Date.now();
    }
  }
  if (!job.charged.has(subject)) return false;
  job.charged.delete(subject);
  return true;
}

export interface SnapshotListItem {
  id: string;
  chain: string;
  token: string;
  symbol: string | null;
  block: string;
  status: SnapshotStatus;
  holders: number | null;
  createdAt: number;
}

/** The person's snapshots kept in memory (task 8b, "Your snapshots"), newest first. */
export function snapshotsOf(subject: string): SnapshotListItem[] {
  prune();
  return [...jobs.values()]
    .filter((job) => job.viewers.has(subject) && job.error !== "cancelled")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10)
    .map((job) => ({
      id: job.id,
      chain: job.chain,
      token: job.token,
      symbol: job.result?.token.symbol ?? job.symbol,
      block: job.block.toString(),
      status: job.status,
      holders: job.result?.summary.holders ?? null,
      createdAt: job.createdAt,
    }));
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
class Cancelled extends Error {}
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
    job.symbol = details.symbol;
    // Task 8b: carry on from an earlier attempt that stopped on an error, if there is one.
    const resume = takePartial(job.key);
    const balances = resume?.balances ?? new Map<string, bigint>();
    // The replay also counts holders day by day (F-067): the same pass, no extra reads.
    const growth = resume?.growth ?? new HolderGrowth(balances);
    let pageKey: string | undefined = resume?.pageKey;
    if (resume) {
      job.pages = resume.pages;
      job.transfers = resume.transfers;
      job.carried = resume.transfers;
    }
    job.startedAt = Date.now();
    do {
      if (job.cancelled) throw new Cancelled();
      if (job.pages >= MAX_PAGES) throw new TooMany();
      let page: Awaited<ReturnType<typeof transfersPage>>;
      try {
        page = await pageWithRetry(provider, job.token, job.block, pageKey);
      } catch (error) {
        // Keep what was read, so the next attempt at this snapshot doesn't start over.
        if (pageKey) {
          partials.set(job.key, {
            balances,
            growth,
            pageKey,
            pages: job.pages,
            transfers: job.transfers,
            savedAt: Date.now(),
          });
        }
        throw error;
      }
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
    const labels = await addressLabels(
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
              : error instanceof Cancelled
                ? "cancelled"
                : "error";
    // Task 8: the next visitor goes straight to the big-token list, without a snapshot that can't finish.
    if (job.error === "too-many") rememberTooBig(job.chain, job.token);
    recordOutcome(
      "holder-snapshot",
      job.error === "not-token" || job.error === "too-many" || job.error === "cancelled"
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

/** Tries a page up to 3 times (a short wait between), except when the allowance is used up. */
async function pageWithRetry(provider: Provider, token: string, block: bigint, pageKey: string | undefined) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transfersPage(provider, token, block, pageKey);
    } catch (error) {
      if (attempt >= 3 || error instanceof BudgetExhaustedError) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000 * attempt));
    }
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

const estimates = memoCache<TransferSample | null>(500);

/**
 * Task 8b: a quick look at a token's transfer history before a snapshot starts, in two small reads (its first transfer,
 * and the newest page before the block). See `estimateTransfers` for how the count is worked out. Kept 10 minutes;
 * null when the history can't be read now (the snapshot then runs as before).
 */
export function sampleTransfers(chain: ChainConfig, token: string, block: bigint): Promise<TransferSample | null> {
  return estimates.remember(
    `${chain.key}|${token.toLowerCase()}|${block}`,
    async (life) => {
      const provider = alchemyProvider(chain);
      if (!provider || budgetExhausted(provider)) {
        life.set({ revalidate: 0 });
        return null;
      }
      try {
        const [first, newest] = await Promise.all([
          transfersRaw(provider, token, block, { order: "asc", maxCount: 1 }),
          transfersRaw(provider, token, block, { order: "desc", maxCount: PAGE_SIZE }),
        ]);
        return sampleFrom(first, newest);
      } catch {
        life.set({ revalidate: 0 });
        return null;
      }
    },
    10 * 60_000,
  );
}

/** The sample from the two reads (exported for tests). */
export function sampleFrom(
  first: { transfers: { block: bigint | null }[] },
  newest: { transfers: { block: bigint | null }[]; pageKey?: string },
): TransferSample {
  const blocks = newest.transfers.map((t) => t.block).filter((b): b is bigint => b !== null);
  return {
    firstBlock: first.transfers[0]?.block ?? null,
    count: newest.transfers.length,
    oldestBlock: blocks.length ? blocks.reduce((a, b) => (b < a ? b : a)) : null,
    more: !!newest.pageKey,
  };
}

async function transfersRaw(
  provider: Provider,
  token: string,
  block: bigint,
  options: { order: "asc" | "desc"; maxCount: number },
): Promise<{ transfers: { block: bigint | null }[]; pageKey?: string }> {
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
          fromBlock: "0x0",
          toBlock: `0x${block.toString(16)}`,
          contractAddresses: [token],
          category: ["erc20"],
          order: options.order,
          excludeZeroValue: true,
          maxCount: `0x${options.maxCount.toString(16)}`,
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
  return {
    transfers: (json.result.transfers ?? []).map((raw) => ({ block: blockOf(raw) })),
    pageKey: json.result.pageKey || undefined,
  };
}

/** The block number of a transfer in Alchemy's answer (untrusted). */
export function blockOf(raw: unknown): bigint | null {
  const value = (raw as { blockNum?: unknown } | null)?.blockNum;
  return typeof value === "string" && /^0x[0-9a-fA-F]{1,16}$/.test(value) ? BigInt(value) : null;
}

/** Task 8: tokens whose snapshot stopped at the transfer limit (saved, so a restart remembers them). */
export function rememberTooBig(chain: string, token: string) {
  void saveResults("holders-too-big", token.toLowerCase(), [{ chain, data: { at: Date.now() } }]).catch(() => {});
}

export async function knownTooBig(chain: string, token: string): Promise<boolean> {
  return !!(await readSavedOne("holders-too-big", token.toLowerCase(), chain).catch(() => undefined));
}

/** Exported for the top-holders fallback (task 8): account types at a block, in chunks. */
export { typesAt };

/** For tests: forget every job. */
export function resetSnapshots() {
  jobs.clear();
  partials.clear();
}
