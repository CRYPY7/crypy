/**
 * Full-history approval search (Pro, owner decision 2026-12-08): every Approval and ApprovalForAll event a wallet ever
 * emitted, from block 0 to the newest block, in as few log searches as possible. Pure: the server supplies the search
 * (Alchemy's eth_getLogs on Pay As You Go, which has no block-range limit but answers at most 10,000 events a search).
 * The events are only places to look: every allowance they point to is read on-chain again before it is shown.
 */

/** Approval(owner, spender, value) for ERC-20; Approval(owner, approved, tokenId) for ERC-721 (tokenId indexed). */
export const APPROVAL_TOPIC = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
/** ApprovalForAll(owner, operator, approved) for ERC-721 and ERC-1155. */
export const APPROVAL_FOR_ALL_TOPIC = "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";

/** What the search covered, shown on the page. */
export type FullHistoryCoverage =
  /** Every block from the first to `toBlock` was searched. */
  | { status: "complete"; toBlock: string }
  /** Searched from `fromBlock` to `toBlock` (newest first); older approvals come from the other checks only. */
  | { status: "partial"; fromBlock: string; toBlock: string }
  /** Pro, but the search couldn't run now (no Alchemy, the day's budget used up, or a slow answer). */
  | { status: "unavailable" }
  /** Not on this plan: the free checks ran (GoPlus, popular apps, the last few hours). */
  | { status: "pro-only" };

export interface RawApprovalLog {
  address: string;
  topics: string[];
  data: string;
  blockNumber: string;
  logIndex?: string;
  transactionHash: string | null;
}

export interface FullHistoryLead {
  kind: "token" | "nft-all" | "nft-one";
  token: string;
  spender: string;
  tokenId?: string;
  block: bigint;
  tx: string | null;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const WORD = /^0x[0-9a-fA-F]{64}$/;
const HEX = /^0x[0-9a-fA-F]{1,64}$/;
const ZERO_ADDRESS = `0x${"0".repeat(40)}`;

const addressOf = (word: string) => `0x${word.slice(26)}`.toLowerCase();

/**
 * The latest event per (kind, token, spender[, item]), newest first, without ones the latest event cleared
 * (allowance 0, approval for all turned off, item approval moved to nobody). Malformed events are skipped: the answer
 * comes from a provider and is untrusted.
 */
export function leadsFromLogs(logs: readonly RawApprovalLog[], max: number): FullHistoryLead[] {
  const order = (l: RawApprovalLog) =>
    [BigInt(l.blockNumber), l.logIndex && HEX.test(l.logIndex) ? BigInt(l.logIndex) : 0n] as const;
  const usable = logs.filter(
    (l) =>
      l &&
      typeof l.address === "string" &&
      ADDRESS.test(l.address) &&
      Array.isArray(l.topics) &&
      l.topics.every((t) => typeof t === "string" && WORD.test(t)) &&
      typeof l.blockNumber === "string" &&
      HEX.test(l.blockNumber),
  );
  const sorted = [...usable].sort((a, b) => {
    const [ab, ai] = order(a);
    const [bb, bi] = order(b);
    return ab === bb ? (ai < bi ? 1 : ai > bi ? -1 : 0) : ab < bb ? 1 : -1;
  });
  const seen = new Set<string>();
  const out: FullHistoryLead[] = [];
  for (const l of sorted) {
    const [topic, , second, third] = l.topics as [string, string, string?, string?];
    const token = l.address.toLowerCase();
    const at = { block: BigInt(l.blockNumber), tx: typeof l.transactionHash === "string" ? l.transactionHash : null };
    let lead: FullHistoryLead | null = null;
    let cleared = false;
    if (topic === APPROVAL_TOPIC && l.topics.length === 3 && second) {
      lead = { kind: "token", token, spender: addressOf(second), ...at };
      cleared = typeof l.data === "string" && /^0x0*$/.test(l.data);
    } else if (topic === APPROVAL_TOPIC && l.topics.length === 4 && second && third) {
      lead = { kind: "nft-one", token, spender: addressOf(second), tokenId: BigInt(third).toString(), ...at };
      cleared = lead.spender === ZERO_ADDRESS;
    } else if (topic === APPROVAL_FOR_ALL_TOPIC && l.topics.length === 3 && second) {
      lead = { kind: "nft-all", token, spender: addressOf(second), ...at };
      cleared = typeof l.data === "string" && /^0x0*$/.test(l.data);
    }
    if (!lead) continue;
    // nft-one: an item has one approved address at a time, so its newest event decides (whatever the spender).
    const key = lead.kind === "nft-one" ? `nft-one|${token}|${lead.tokenId}` : `${lead.kind}|${token}|${lead.spender}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (cleared) continue;
    out.push(lead);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * A "too many results" refusal, and the range the provider says would fit (Alchemy names one), or null. Alchemy:
 * "Log response size exceeded. … this block range should work: [0x0, 0x10c4d2a]"; other nodes: "query returned more
 * than 10000 results".
 */
export function tooManyResults(message: string): { fits: { from: bigint; to: bigint } | null } | null {
  if (!/response size exceeded|more than \d+ results|too many (?:results|logs)|range should work/i.test(message))
    return null;
  const m = /\[\s*(0x[0-9a-fA-F]{1,16})\s*,\s*(0x[0-9a-fA-F]{1,16})\s*\]/.exec(message);
  return { fits: m ? { from: BigInt(m[1]!), to: BigInt(m[2]!) } : null };
}

export type RangeAnswer =
  | { kind: "ok"; logs: RawApprovalLog[] }
  | { kind: "too-many"; fits: { from: bigint; to: bigint } | null }
  | { kind: "failed" };

/**
 * Searches blocks 0 to `head`, newest range first, splitting a range whenever the answer would be too large (at the
 * range the provider suggests, else in half), with at most `maxSearches` searches, none started after `deadline` (ms). Stops at the first failure. The
 * covered blocks are always one unbroken run ending at `head`, so the page can say exactly how far back it looked.
 */
export async function searchAllRanges(
  search: (from: bigint, to: bigint) => Promise<RangeAnswer>,
  head: bigint,
  maxSearches: number,
  deadline = Infinity,
  now: () => number = Date.now,
): Promise<{ logs: RawApprovalLog[]; coverage: FullHistoryCoverage; searches: number }> {
  // Disjoint, newest first; together they cover 0..oldestCovered-1.
  const pending: { from: bigint; to: bigint }[] = [{ from: 0n, to: head }];
  const logs: RawApprovalLog[] = [];
  let oldest: bigint | null = null;
  let searches = 0;
  while (pending.length > 0 && searches < maxSearches && now() < deadline) {
    const range = pending.shift()!;
    searches += 1;
    const answer = await search(range.from, range.to);
    if (answer.kind === "ok") {
      logs.push(...answer.logs);
      oldest = range.from;
      continue;
    }
    if (answer.kind === "failed" || range.from === range.to) break;
    const fits = answer.fits;
    // The provider's suggestion starts where the range starts; the newer part is searched first.
    const split =
      fits && fits.from === range.from && fits.to >= range.from && fits.to < range.to
        ? fits.to
        : range.from + (range.to - range.from) / 2n;
    pending.unshift({ from: split + 1n, to: range.to }, { from: range.from, to: split });
  }
  const toBlock = head.toString();
  const coverage: FullHistoryCoverage =
    oldest === null
      ? { status: "unavailable" }
      : oldest === 0n
        ? { status: "complete", toBlock }
        : { status: "partial", fromBlock: oldest.toString(), toBlock };
  return { logs, coverage, searches };
}
