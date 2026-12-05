import "server-only";
import { randomBytes } from "node:crypto";
import { type PublicClient, erc20Abi, getAddress, parseAbi } from "viem";
import { type ChainConfig, getChain } from "@/config/chains";
import { PERMIT2_CONTRACTS, knownContract } from "@/config/known-contracts";
import {
  type ChainHistory,
  type GrantHistory,
  type HistoryRow,
  type RawLog,
  buildHistories,
  readApprovalLogs,
  statusOf,
} from "@/lib/approvals/history";
import { nothingRead } from "@/lib/approvals/history-state";
import type { ApprovalLead } from "@/lib/approvals/types";
import { classifyApprovalHistory } from "@/lib/outcomes/classify";
import { noteAlchemyLimited, waitForAlchemy } from "@/server/chains/evm/alchemy-pace";
import {
  BudgetExhaustedError,
  type Provider,
  alchemyProvider,
  alchemyUnits,
  budgetExhausted,
  getEvmClient,
  recordUsage,
} from "@/server/chains/evm/providers";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { recordOutcome } from "@/server/outcomes/record";
import { saveResults } from "@/server/saved/store";
import { addressFlags } from "@/server/security/lists";

/**
 * Approval history (2026-12-04). Free nodes can't search a wallet's Approval events across all history (Alchemy's
 * free plan: 10 blocks a search). Instead, per network:
 *   1. every transaction the wallet sent (Alchemy Transfers API, category "external" with zero values included,
 *      which lists contract calls such as approve()), newest first;
 *   2. transactions in which its tokens or NFTs left it without it sending them (a signed permit used by someone,
 *      or an allowance spent);
 *   3. those transactions' receipts, read from the free nodes in the normal rotation, scanned for the wallet's
 *      Approval / ApprovalForAll / Permit2 events (lib/approvals/history.ts);
 *   4. today's allowance of every (token, spender) found, read on-chain in one multicall.
 * Not seen: permits signed but never used, and anything older than the pages read (said on the page).
 * Jobs live in memory for an hour and are never linked to who asked beyond their own session. They read only the networks
 * the page scanned and run as visitor work (a person started them and they are capped per person per day), not
 * `runInBackground`: the background share of the day's Alchemy allowance is used up by the server's own jobs, which
 * paused every network on 2026-12-04.
 */
const SENT_PAGES = 3;
const OUT_PAGES = 2;
const PAGE_SIZE = 1_000;
const MAX_RECEIPTS = 3_000;
const RECEIPT_PARALLEL = 8;
const MAX_RUNNING = 2;
const MAX_QUEUED = 10;
const KEEP_MS = 60 * 60_000;
const SHARE_MS = 10 * 60_000;
const PAGE_TIMEOUT_MS = 15_000;
const PAGE_WAIT_MS = 5_000;

const nftAbi = parseAbi([
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function getApproved(uint256 tokenId) view returns (address)",
]);
const permit2Abi = parseAbi([
  "function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
]);

interface Job {
  id: string;
  owner: string;
  key: string;
  status: "queued" | "running" | "done";
  chains: ChainHistory[];
  viewers: Set<string>;
  charged: Set<string>;
  createdAt: number;
  finishedAt: number | null;
  /** The Approvals list's cache was cleared after this job saved its leads. */
  listRefreshed: boolean;
}

const memory = globalThis as unknown as { __crypyApprovalHistory?: Map<string, Job> };
const jobs = (memory.__crypyApprovalHistory ??= new Map());

export class HistoryBusy extends Error {}

function prune() {
  const now = Date.now();
  for (const [id, job] of jobs) if (job.finishedAt !== null && now - job.finishedAt > KEEP_MS) jobs.delete(id);
}

/** Networks where approval history can be read: Alchemy's transfer history is configured there. */
export function historyChains(): ChainConfig[] {
  return ["ethereum", "bsc", "base", "arbitrum", "polygon", "optimism", "avalanche", "linea"]
    .map((k) => getChain(k))
    .filter((c): c is ChainConfig => !!c && c.status === "live" && c.capabilities.approvals && !!alchemyProvider(c));
}

export function activeHistoryOf(subject: string): string | null {
  for (const job of jobs.values()) if (job.status !== "done" && job.viewers.has(subject)) return job.id;
  return null;
}

/**
 * The same wallet and networks read in the last 10 minutes (or still running): shared, not read again. A finished job
 * that read nothing on any network is never shared, so "Read again" really reads again.
 */
export function existingHistory(owner: string, chains: readonly string[]): string | null {
  prune();
  const key = `${owner.toLowerCase()}:${[...chains].sort().join(",")}`;
  for (const job of jobs.values()) {
    if (job.key !== key || Date.now() - job.createdAt >= SHARE_MS) continue;
    if (job.status === "done" && nothingRead(job.chains)) continue;
    return job.id;
  }
  return null;
}

export function joinHistory(id: string, subject: string) {
  jobs.get(id)?.viewers.add(subject);
}

export function historyFor(id: string, subject: string): Job | null {
  const job = jobs.get(id);
  return job && job.viewers.has(subject) ? job : null;
}

/** When nothing could be read on any network (CRYPY's side), the day's use is given back once. */
export function claimHistoryRefund(job: Job, subject: string): boolean {
  if (job.status !== "done" || !job.charged.has(subject)) return false;
  if (!nothingRead(job.chains)) return false;
  job.charged.delete(subject);
  return true;
}

export function startHistory(subject: string, owner: string, chains: readonly ChainConfig[], charged: boolean): string {
  prune();
  if ([...jobs.values()].filter((j) => j.status === "queued").length >= MAX_QUEUED) throw new HistoryBusy();
  const job: Job = {
    id: randomBytes(16).toString("hex"),
    owner: getAddress(owner),
    key: `${owner.toLowerCase()}:${chains
      .map((c) => c.key)
      .sort()
      .join(",")}`,
    status: "queued",
    chains: chains.map((c) => ({ chain: c.key, state: "queued", transactions: 0, older: false, from: null, rows: [] })),
    viewers: new Set([subject]),
    charged: new Set(charged ? [subject] : []),
    createdAt: Date.now(),
    finishedAt: null,
    listRefreshed: false,
  };
  jobs.set(job.id, job);
  pump();
  return job.id;
}

export type ApprovalHistoryJob = Job;

function pump() {
  const running = [...jobs.values()].filter((j) => j.status === "running").length;
  for (const job of [...jobs.values()]
    .filter((j) => j.status === "queued")
    .slice(0, Math.max(0, MAX_RUNNING - running))) {
    job.status = "running";
    // Visitor work: a person started it (see the note at the top).
    void runJob(job).finally(pump);
  }
}

async function runJob(job: Job) {
  const started = Date.now();
  // Networks one after another: each already reads many receipts in parallel.
  for (const entry of job.chains) {
    const chain = getChain(entry.chain)!;
    entry.state = "running";
    try {
      Object.assign(entry, await readChain(chain, job.owner));
      await saveLeads(job.owner, entry);
    } catch (error) {
      entry.state = error instanceof BudgetExhaustedError ? "budget" : "failed";
    }
  }
  job.status = "done";
  job.finishedAt = Date.now();
  recordOutcome("approval-history", classifyApprovalHistory(job.chains), Date.now() - started);
}

/** Most leads kept per wallet and network: the newest changes first. */
const MAX_LEADS = 300;

/**
 * What the history found that may still be in force, saved for the Approvals list to read on-chain again (revoked ones
 * are left out). Single-NFT approvals end when the item moves: only those still active today are kept, with the item's
 * id (F-041). Only places to look: the list never shows a lead it couldn't confirm.
 */
export function leadsOf(rows: readonly HistoryRow[]): ApprovalLead[] {
  return rows
    .filter((r) => (r.kind === "nft-one" ? r.status === "active" : r.status !== "revoked"))
    .sort((a, b) => (b.steps.at(-1)?.block ?? 0) - (a.steps.at(-1)?.block ?? 0))
    .slice(0, MAX_LEADS)
    .map((r) => ({
      kind: r.kind,
      token: r.token,
      spender: r.spender,
      ...(r.kind === "nft-one" ? { tokenId: r.steps.at(-1)!.amount } : {}),
    }));
}

async function saveLeads(owner: string, entry: ChainHistory) {
  if (entry.state !== "ok" && entry.state !== "partial") return;
  await saveResults("approval-leads", owner, [{ chain: entry.chain, data: { leads: leadsOf(entry.rows) } }]);
}

/** A transfers page from Alchemy (untrusted answer). */
async function transfersPage(provider: Provider, params: Record<string, unknown>) {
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
          withMetadata: true,
          maxCount: `0x${PAGE_SIZE.toString(16)}`,
          order: "desc",
          fromBlock: "0x0",
          toBlock: "latest",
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

interface TxRef {
  hash: string;
  block: number;
  time: number | null;
  ownTx: boolean;
}

/** Hash, block and time of each listed transfer (well-formed ones only). */
export function txRefs(transfers: readonly unknown[], ownTx: boolean): TxRef[] {
  const out: TxRef[] = [];
  for (const raw of transfers) {
    const r = raw as { hash?: unknown; blockNum?: unknown; metadata?: { blockTimestamp?: unknown } };
    if (typeof r.hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(r.hash)) continue;
    if (typeof r.blockNum !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(r.blockNum)) continue;
    const time = typeof r.metadata?.blockTimestamp === "string" ? Date.parse(r.metadata.blockTimestamp) : NaN;
    out.push({
      hash: r.hash.toLowerCase(),
      block: Number(BigInt(r.blockNum)),
      time: Number.isNaN(time) ? null : Math.floor(time / 1000),
      ownTx,
    });
  }
  return out;
}

async function listTransactions(provider: Provider, owner: string) {
  const refs = new Map<string, TxRef>();
  let older = false;
  const lists: { params: Record<string, unknown>; pages: number; own: boolean }[] = [
    { params: { fromAddress: owner, category: ["external"], excludeZeroValue: false }, pages: SENT_PAGES, own: true },
    {
      params: { fromAddress: owner, category: ["erc20", "erc721", "erc1155"], excludeZeroValue: true },
      pages: OUT_PAGES,
      own: false,
    },
  ];
  for (const list of lists) {
    let pageKey: string | undefined;
    let pages = 0;
    do {
      const page = await transfersPage(provider, { ...list.params, ...(pageKey ? { pageKey } : {}) });
      pages++;
      for (const ref of txRefs(page.transfers, list.own)) {
        const existing = refs.get(ref.hash);
        if (!existing || (ref.ownTx && !existing.ownTx)) refs.set(ref.hash, ref);
      }
      pageKey = page.pageKey;
    } while (pageKey && pages < list.pages);
    if (pageKey) older = true;
  }
  return { refs: [...refs.values()].sort((a, b) => b.block - a.block), older };
}

async function readReceipts(client: PublicClient, refs: readonly TxRef[]) {
  const out = new Map<string, RawLog[]>();
  let index = 0;
  let failures = 0;
  const worker = async () => {
    while (index < refs.length) {
      const ref = refs[index++]!;
      try {
        const receipt = (await client.request({
          method: "eth_getTransactionReceipt",
          params: [ref.hash as `0x${string}`],
        })) as { logs?: { address: string; topics: string[]; data: string; logIndex: string }[] } | null;
        out.set(
          ref.hash,
          (receipt?.logs ?? [])
            .filter((l) => typeof l.address === "string" && Array.isArray(l.topics) && typeof l.data === "string")
            .map((l) => ({ address: l.address, topics: l.topics, data: l.data, logIndex: Number(l.logIndex) })),
        );
      } catch {
        failures++;
      }
    }
  };
  await Promise.all(Array.from({ length: RECEIPT_PARALLEL }, worker));
  return { logs: out, failures };
}

async function readChain(chain: ChainConfig, owner: string): Promise<Omit<ChainHistory, "chain">> {
  const provider = alchemyProvider(chain);
  if (!provider) return { state: "unavailable", transactions: 0, older: false, from: null, rows: [] };
  const client = getEvmClient(chain);
  const listed = await listTransactions(provider, owner);
  const refs = listed.refs.slice(0, MAX_RECEIPTS);
  const older = listed.older || listed.refs.length > refs.length;
  const { logs, failures } = await readReceipts(client, refs);
  if (refs.length > 0 && failures === refs.length) throw new Error("No receipts could be read");
  const permit2 = [...PERMIT2_CONTRACTS];
  const events = refs.flatMap((ref) =>
    readApprovalLogs(
      logs.get(ref.hash) ?? [],
      owner,
      { chain: chain.key, tx: ref.hash, block: ref.block, time: ref.time, ownTx: ref.ownTx },
      permit2,
    ),
  );
  const histories = buildHistories(events);
  const [now, details, flags] = await Promise.all([
    allowancesNow(client, owner, histories),
    evmTokenDetails(client, chain.key, [...new Set(histories.map((h) => h.token))]).catch(() => new Map()),
    addressFlags([...new Set(histories.map((h) => h.spender))]).catch(() => null),
  ]);
  const seconds = Math.floor(Date.now() / 1000);
  const rows: HistoryRow[] = histories.map((h, i) => {
    const d = details.get(h.token.toLowerCase());
    const allowance = now[i] ?? null;
    return {
      ...h,
      status: statusOf(h, allowance, seconds),
      allowanceNow: allowance === null ? null : allowance.toString(),
      tokenSymbol: d?.symbol ?? null,
      tokenDecimals: h.kind === "token" || h.kind === "permit2" ? (d?.decimals ?? null) : null,
      spenderName: knownContract(chain.key, h.spender)?.name ?? null,
      spenderFlagged: !!flags?.flagged[h.spender.toLowerCase()]?.length,
    };
  });
  const times = refs.map((r) => r.time).filter((t): t is number => t !== null);
  return {
    state: older || failures > 0 ? "partial" : "ok",
    transactions: refs.length - failures,
    older,
    from: times.length ? Math.min(...times) : null,
    rows,
  };
}

/** Today's allowance per history (null = couldn't read). One multicall for all of them. */
async function allowancesNow(client: PublicClient, owner: string, histories: readonly GrantHistory[]) {
  if (histories.length === 0) return [];
  const o = getAddress(owner);
  const calls = histories.map((h) => {
    const token = getAddress(h.token);
    const spender = getAddress(h.spender);
    if (h.kind === "token")
      return { address: token, abi: erc20Abi, functionName: "allowance", args: [o, spender] } as const;
    if (h.kind === "nft-all")
      return { address: token, abi: nftAbi, functionName: "isApprovedForAll", args: [o, spender] } as const;
    if (h.kind === "nft-one") {
      const last = h.steps[h.steps.length - 1]!;
      return { address: token, abi: nftAbi, functionName: "getApproved", args: [BigInt(last.amount)] } as const;
    }
    return {
      address: getAddress(PERMIT2_CONTRACTS[0]),
      abi: permit2Abi,
      functionName: "allowance",
      args: [o, token, spender],
    } as const;
  });
  try {
    const results = (await client.multicall({ contracts: calls as never, allowFailure: true })) as {
      status: "success" | "failure";
      result?: unknown;
    }[];
    return results.map((r, i): bigint | null => {
      if (r.status !== "success") return null;
      const h = histories[i]!;
      const value = r.result as unknown;
      if (h.kind === "nft-all") return value ? 1n : 0n;
      if (h.kind === "nft-one") return typeof value === "string" && value.toLowerCase() === h.spender ? 1n : 0n;
      if (h.kind === "permit2") return (value as readonly [bigint, number, number])[0];
      return value as bigint;
    });
  } catch {
    return histories.map(() => null);
  }
}

/** Tests only. */
export function resetHistories() {
  jobs.clear();
}
