/**
 * Approval history: every permission a wallet gave, from the receipts of its own transactions (and of transactions
 * that moved its tokens without it sending them, where signed permits are used), turned into a timeline per
 * (token, spender). Pure and browser-safe; the server reads the receipts and today's allowances.
 */
import { keccak256, toBytes } from "viem";

const topic = (signature: string) => keccak256(toBytes(signature));
export const TOPICS = {
  /** ERC-20 (3 topics + amount) and ERC-721 single-item (4 topics: the token id is indexed). */
  approval: topic("Approval(address,address,uint256)"),
  approvalForAll: topic("ApprovalForAll(address,address,bool)"),
  permit2Approval: topic("Approval(address,address,address,uint160,uint48)"),
  permit2Permit: topic("Permit(address,address,address,uint160,uint48,uint48)"),
  permit2Lockdown: topic("Lockdown(address,address,address)"),
} as const;

export type GrantKind = "token" | "nft-all" | "nft-one" | "permit2";

export interface RawLog {
  address: string;
  topics: readonly string[];
  data: string;
  logIndex: number;
}

/** One permission change by (or for) the wallet. */
export interface ApprovalEvent {
  chain: string;
  tx: string;
  block: number;
  /** Unix seconds; null when unknown. */
  time: number | null;
  logIndex: number;
  kind: GrantKind;
  /** The token or collection (for Permit2: the token inside Permit2). */
  token: string;
  spender: string;
  /** Raw allowance (tokens, Permit2), "1"/"0" for approve-all, the token id for single NFTs. */
  amount: string;
  /** Permit2 expiry (Unix seconds), else null. */
  expiration: number | null;
  /** The wallet sent this transaction itself (else a signed permit or a spend used it). */
  ownTx: boolean;
  /** Emitted by Permit2 (a Permit2 allowance), not by the token. */
  viaPermit2: boolean;
}

const word = (hex: string, i: number) => hex.slice(2 + i * 64, 2 + (i + 1) * 64);
const addr = (t: string | undefined) => (t && t.length === 66 ? `0x${t.slice(26)}`.toLowerCase() : null);
const uint = (w: string) => (w.length === 64 && /^[0-9a-f]+$/i.test(w) ? BigInt(`0x${w}`) : null);

/**
 * The wallet's permission changes in one receipt's logs. Untrusted input: anything malformed is skipped.
 * `permit2` lists the Permit2 contracts of the chain (their events name the token separately).
 */
export function readApprovalLogs(
  logs: readonly RawLog[],
  owner: string,
  base: { chain: string; tx: string; block: number; time: number | null; ownTx: boolean },
  permit2: readonly string[],
): ApprovalEvent[] {
  const me = owner.toLowerCase();
  const p2 = new Set(permit2.map((a) => a.toLowerCase()));
  const out: ApprovalEvent[] = [];
  for (const log of logs) {
    const [t0, t1, t2, t3] = log.topics.map((t) => t.toLowerCase());
    const emitter = log.address.toLowerCase();
    if (addr(t1) !== me) continue;
    const common = { ...base, logIndex: log.logIndex };
    if (p2.has(emitter)) {
      const token = addr(t2);
      const spender = addr(t3);
      if (!token || !spender) continue;
      if (t0 === TOPICS.permit2Approval || t0 === TOPICS.permit2Permit) {
        const amount = uint(word(log.data, 0));
        const expiration = uint(word(log.data, 1));
        if (amount === null || expiration === null) continue;
        out.push({
          ...common,
          kind: "permit2",
          token,
          spender,
          amount: amount.toString(),
          expiration: Number(expiration),
          viaPermit2: true,
        });
      }
      continue;
    }
    if (t0 === TOPICS.approval) {
      const spender = addr(t2);
      if (!spender) continue;
      if (log.topics.length === 4) {
        const id = uint((t3 ?? "").slice(2));
        if (id === null) continue;
        out.push({
          ...common,
          kind: "nft-one",
          token: emitter,
          spender,
          amount: id.toString(),
          expiration: null,
          viaPermit2: false,
        });
      } else if (log.topics.length === 3) {
        const amount = uint(word(log.data, 0));
        if (amount === null) continue;
        out.push({
          ...common,
          kind: "token",
          token: emitter,
          spender,
          amount: amount.toString(),
          expiration: null,
          viaPermit2: false,
        });
      }
    } else if (t0 === TOPICS.approvalForAll) {
      const operator = addr(t2);
      const flag = uint(word(log.data, 0));
      if (!operator || flag === null) continue;
      out.push({
        ...common,
        kind: "nft-all",
        token: emitter,
        spender: operator,
        amount: flag === 0n ? "0" : "1",
        expiration: null,
        viaPermit2: false,
      });
    }
  }
  // Permit2 Lockdown (revokes in a batch) names token and spender in the data, not the topics.
  for (const log of logs) {
    if (!p2.has(log.address.toLowerCase())) continue;
    const [t0, t1] = log.topics.map((t) => t.toLowerCase());
    if (t0 !== TOPICS.permit2Lockdown || addr(t1) !== me) continue;
    const token = word(log.data, 0) ? `0x${word(log.data, 0).slice(24)}`.toLowerCase() : null;
    const spender = word(log.data, 1) ? `0x${word(log.data, 1).slice(24)}`.toLowerCase() : null;
    if (!token || !spender || token.length !== 42 || spender.length !== 42) continue;
    out.push({
      ...base,
      logIndex: log.logIndex,
      kind: "permit2",
      token,
      spender,
      amount: "0",
      expiration: 0,
      viaPermit2: true,
    });
  }
  return out;
}

export type Step = "granted" | "raised" | "lowered" | "revoked" | "permit" | "spent";

export interface HistoryStep {
  step: Step;
  tx: string;
  block: number;
  time: number | null;
  amount: string;
  expiration: number | null;
}

export interface GrantHistory {
  chain: string;
  kind: GrantKind;
  token: string;
  spender: string;
  /** Changes the wallet made or signed, oldest first (allowance spent by the spender is summed in `spends`). */
  steps: HistoryStep[];
  /** Times the spender used the allowance (a lower allowance in a transaction the wallet didn't send). */
  spends: number;
  lastUsed: number | null;
  /** The last amount the events show. */
  lastAmount: string;
}

/**
 * Events (any order) → one history per (chain, kind, token, spender). Single-NFT approvals are kept per token id
 * only while the id matters: a new one replaces the previous (an NFT has one approved address at a time).
 */
export function buildHistories(events: readonly ApprovalEvent[]): GrantHistory[] {
  const sorted = [...events].sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
  const byKey = new Map<string, GrantHistory>();
  const seen = new Set<string>();
  for (const e of sorted) {
    const id = `${e.chain}:${e.tx}:${e.logIndex}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const key = `${e.chain}:${e.kind}:${e.token}:${e.spender}`;
    let h = byKey.get(key);
    if (!h) {
      h = {
        chain: e.chain,
        kind: e.kind,
        token: e.token,
        spender: e.spender,
        steps: [],
        spends: 0,
        lastUsed: null,
        lastAmount: "0",
      };
      byKey.set(key, h);
    }
    const before = BigInt(h.lastAmount);
    const now = BigInt(e.kind === "nft-one" ? "1" : e.amount);
    const at = { tx: e.tx, block: e.block, time: e.time, amount: e.amount, expiration: e.expiration };
    let step: Step;
    if (!e.ownTx && e.kind !== "nft-one" && now < before) {
      // The spender used the allowance (OpenZeppelin-style tokens emit Approval on transferFrom).
      h.spends++;
      h.lastUsed = e.time ?? h.lastUsed;
      h.lastAmount = e.amount;
      continue;
    }
    if (now === 0n) step = "revoked";
    else if (!e.ownTx) step = "permit";
    else if (before === 0n) step = "granted";
    else step = now > before ? "raised" : now < before ? "lowered" : "granted";
    h.steps.push({ step, ...at });
    h.lastAmount = e.kind === "nft-one" ? "1" : e.amount;
  }
  // Single-NFT approvals end when the token moves; they are history only (no current status read), and spends that
  // never followed a grant in the history read are dropped.
  return [...byKey.values()].filter((h) => h.steps.length > 0);
}

export type GrantStatus = "active" | "used-up" | "revoked" | "expired" | "unknown";

/**
 * Today's status from the last step and today's allowance (null when it couldn't be read).
 * Revoked = the wallet set it to zero; used up = zero now without a revoke (spent, or moved on for single NFTs).
 */
export function statusOf(h: GrantHistory, allowanceNow: bigint | null, now: number): GrantStatus {
  const last = h.steps[h.steps.length - 1]!;
  if (last.step === "revoked") return allowanceNow !== null && allowanceNow > 0n ? "active" : "revoked";
  if (allowanceNow === null) return "unknown";
  if (h.kind === "permit2" && last.expiration !== null && last.expiration !== 0 && last.expiration < now) {
    return allowanceNow > 0n ? "expired" : "used-up";
  }
  return allowanceNow > 0n ? "active" : "used-up";
}

/** What GET /api/v1/approval-history/{id} answers per network (shared by the server and the page). */
export type ChainState = "queued" | "running" | "ok" | "partial" | "unavailable" | "budget" | "failed";

export interface HistoryRow extends GrantHistory {
  status: GrantStatus;
  /** Today's allowance (raw), "1"/"0" for approve-all and single NFTs; null when it couldn't be read. */
  allowanceNow: string | null;
  token: string;
  tokenSymbol: string | null;
  tokenDecimals: number | null;
  spenderName: string | null;
  /** On a public drainer list. */
  spenderFlagged: boolean;
}

export interface ChainHistory {
  chain: string;
  state: ChainState;
  /** Transactions read (sent by the wallet, and others that moved its tokens). */
  transactions: number;
  /** Older transactions exist that weren't read (page limits). */
  older: boolean;
  /** Oldest transaction time read (Unix seconds). */
  from: number | null;
  rows: HistoryRow[];
}
