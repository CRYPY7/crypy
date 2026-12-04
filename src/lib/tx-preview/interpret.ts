/**
 * Transaction Preview results: turns a simulated transaction's token events into what the sender would
 * give and get, the permissions it would grant, and plain-language findings. Pure (no network) and unit-tested.
 * The verdict is never "safe": the best it says is that no danger signs were found.
 */
import type { TxApproval, TxTransfer } from "@/lib/chains/types";

/** The pseudo-address eth_simulateV1 (traceTransfers) uses for native coin movements. */
export const NATIVE_LOG_ADDRESS = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

export type AssetStandard = "native" | "erc20" | "erc721" | "erc1155";

/** One asset the sender would give (out) or get (in), netted over the whole transaction. */
export interface AssetChange {
  /** "native" or the token contract (checksummed). */
  token: string;
  standard: AssetStandard;
  tokenId: string | null;
  direction: "out" | "in";
  /** Raw amount (decimal string, always positive). */
  amount: string;
  /** Where the assets went (out) or came from (in), at most a few. */
  counterparties: string[];
}

/** A permission the transaction would give (or remove) on one of the sender's assets. */
export interface ApprovalChange {
  kind: TxApproval["kind"];
  token: string;
  spender: string;
  /** Raw amount for "amount", token id for "nft", "1"/"0" for "all". */
  amount: string;
  unlimited: boolean;
  revoke: boolean;
}

export type Severity = "critical" | "high" | "medium" | "info";

export type FindingKey =
  | "reverted"
  | "delegation"
  | "flagged"
  | "approveAll"
  | "unlimited"
  | "approval"
  | "spenderWallet"
  | "onlyOut"
  | "unverified"
  | "noCode"
  | "revoke"
  | "plainSend"
  | "tokenSend"
  | "noChanges";

export interface Finding {
  severity: Severity;
  key: FindingKey;
  /** Addresses or names the finding is about. */
  subjects?: string[];
}

export type Verdict = "danger" | "warning" | "check" | "noSigns";

const MAX_COUNTERPARTIES = 3;

const tokenOf = (t: TxTransfer) => (t.token.toLowerCase() === NATIVE_LOG_ADDRESS ? "native" : t.token);

function standardOf(t: TxTransfer): AssetStandard {
  if (t.token.toLowerCase() === NATIVE_LOG_ADDRESS) return "native";
  // Wrapping and unwrapping move the wrapped token itself (an ERC-20).
  return t.standard === "wrap" || t.standard === "unwrap" ? "erc20" : t.standard;
}

/** Net in/out per asset for `sender` (NFTs per token id). Movements that cancel out are left out. */
export function netChanges(transfers: readonly TxTransfer[], sender: string): AssetChange[] {
  const me = sender.toLowerCase();
  const sums = new Map<
    string,
    { token: string; standard: AssetStandard; tokenId: string | null; net: bigint; outTo: string[]; inFrom: string[] }
  >();
  for (const t of transfers) {
    const from = t.from.toLowerCase();
    const to = t.to.toLowerCase();
    if (from === to || (from !== me && to !== me)) continue;
    const standard = standardOf(t);
    const token = tokenOf(t);
    const tokenId = standard === "erc721" || standard === "erc1155" ? (t.tokenId ?? null) : null;
    const key = `${token.toLowerCase()}|${tokenId ?? ""}`;
    const entry = sums.get(key) ?? { token, standard, tokenId, net: 0n, outTo: [], inFrom: [] };
    let amount: bigint;
    try {
      amount = BigInt(t.amount);
    } catch {
      continue;
    }
    if (from === me) {
      entry.net -= amount;
      if (!entry.outTo.includes(t.to) && entry.outTo.length < MAX_COUNTERPARTIES) entry.outTo.push(t.to);
    } else {
      entry.net += amount;
      if (!entry.inFrom.includes(t.from) && entry.inFrom.length < MAX_COUNTERPARTIES) entry.inFrom.push(t.from);
    }
    sums.set(key, entry);
  }
  const out: AssetChange[] = [];
  for (const e of sums.values()) {
    if (e.net === 0n) continue;
    const direction = e.net < 0n ? "out" : "in";
    out.push({
      token: e.token,
      standard: e.standard,
      tokenId: e.tokenId,
      direction,
      amount: (e.net < 0n ? -e.net : e.net).toString(),
      counterparties: direction === "out" ? e.outTo : e.inFrom,
    });
  }
  // What leaves first, then what arrives; the native coin first within each.
  return out.sort(
    (a, b) =>
      (a.direction === "out" ? 0 : 1) - (b.direction === "out" ? 0 : 1) ||
      (a.token === "native" ? 0 : 1) - (b.token === "native" ? 0 : 1),
  );
}

/** Permissions on the sender's own assets (approvals others' tokens emit are not the sender's concern here). */
export function senderApprovals(approvals: readonly TxApproval[], sender: string): ApprovalChange[] {
  const me = sender.toLowerCase();
  return approvals
    .filter((a) => a.owner.toLowerCase() === me)
    .map((a) => ({
      kind: a.kind,
      token: a.token,
      spender: a.spender,
      amount: a.amount,
      unlimited: a.unlimited,
      revoke: a.revoke,
    }));
}

/** Function selectors that plainly send a token the sender owns (ERC-20 transfer, NFT safeTransferFrom/transferFrom). */
const SEND_SELECTORS = new Set([
  "0xa9059cbb", // transfer(address,uint256)
  "0x23b872dd", // transferFrom(address,address,uint256)
  "0x42842e0e", // safeTransferFrom(address,address,uint256)
  "0xb88d4fde", // safeTransferFrom(address,address,uint256,bytes)
  "0xf242432a", // safeTransferFrom(address,address,uint256,uint256,bytes) (ERC-1155)
  "0x2eb2c2d6", // safeBatchTransferFrom (ERC-1155)
]);

export interface FindingFacts {
  status: "success" | "reverted";
  data: string;
  /** The called address: a contract, a wallet (no code) or a smart account (EIP-7702 delegated wallet). */
  toKind: "contract" | "wallet" | "delegated";
  /** Sourcify verification of the called contract; null when unknown (lookup failed or not a contract). */
  toVerified: boolean | null;
  /** The called contract is in CRYPY's list of well-known contracts. */
  toKnown: boolean;
  delegation: boolean;
  changes: readonly AssetChange[];
  approvals: readonly ApprovalChange[];
  /** Spenders (lower-case) that have no code: plain wallets. */
  walletSpenders: ReadonlySet<string>;
  /** Addresses (lower-case) that public lists name as drainers or scams. */
  flagged: readonly string[];
}

export function findingsFor(f: FindingFacts): Finding[] {
  const findings: Finding[] = [];
  const hasData = f.data.length > 2;
  if (f.delegation) findings.push({ severity: "critical", key: "delegation" });
  if (f.flagged.length) findings.push({ severity: "critical", key: "flagged", subjects: [...f.flagged] });
  if (f.status === "reverted") findings.push({ severity: "medium", key: "reverted" });

  const granted = f.approvals.filter((a) => !a.revoke);
  for (const a of granted) {
    if (a.kind === "all") findings.push({ severity: "critical", key: "approveAll", subjects: [a.spender] });
    else if (a.kind === "amount" && a.unlimited)
      findings.push({ severity: "critical", key: "unlimited", subjects: [a.spender] });
    else findings.push({ severity: "high", key: "approval", subjects: [a.spender] });
  }
  const wallets = [...new Set(granted.map((a) => a.spender).filter((s) => f.walletSpenders.has(s.toLowerCase())))];
  if (wallets.length) findings.push({ severity: "critical", key: "spenderWallet", subjects: wallets });
  if (f.approvals.some((a) => a.revoke)) findings.push({ severity: "info", key: "revoke" });

  const out = f.changes.filter((c) => c.direction === "out");
  const incoming = f.changes.some((c) => c.direction === "in");
  const selector = f.data.slice(0, 10).toLowerCase();
  if (f.status === "success") {
    if (!hasData && out.length) findings.push({ severity: "info", key: "plainSend" });
    else if (hasData && SEND_SELECTORS.has(selector) && out.length)
      findings.push({ severity: "info", key: "tokenSend" });
    else if (hasData && out.length && !incoming) findings.push({ severity: "high", key: "onlyOut" });
    if (!f.changes.length && !f.approvals.length) findings.push({ severity: "info", key: "noChanges" });
  }
  if (hasData && f.toKind === "wallet") findings.push({ severity: "medium", key: "noCode" });
  if (f.toKind === "contract" && f.toVerified === false && !f.toKnown)
    findings.push({ severity: "medium", key: "unverified" });
  return findings;
}

export function verdictOf(findings: readonly Finding[]): Verdict {
  if (findings.some((f) => f.severity === "critical")) return "danger";
  if (findings.some((f) => f.severity === "high")) return "warning";
  if (findings.some((f) => f.severity === "medium")) return "check";
  return "noSigns";
}

/** "execution reverted: Some reason" → "Some reason"; control characters removed and length capped. */
export function revertReason(message: unknown): string | null {
  if (typeof message !== "string") return null;
  const text = message
    .replace(/^execution reverted:?\s*/i, "")
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, "")
    .trim()
    .slice(0, 160);
  return text || null;
}

/** The whole preview, as the API returns it. */
export interface TxPreview {
  chain: string;
  from: string;
  to: string;
  value: string;
  status: "success" | "reverted";
  revertReason: string | null;
  gasUsed: string;
  /** The block the simulation ran on top of (decimal). */
  block: string;
  functionName: string | null;
  toKind: FindingFacts["toKind"];
  toName: string | null;
  toVerified: boolean | null;
  changes: (AssetChange & {
    symbol: string | null;
    decimals: number | null;
    usd: number | null;
  })[];
  approvals: (ApprovalChange & { symbol: string | null; decimals: number | null; spenderName: string | null })[];
  findings: Finding[];
  verdict: Verdict;
  /** Some events were not read (very large transaction). */
  truncated: boolean;
  /** The drainer lists could not be read: the "flagged" check didn't run. */
  listsMissing: boolean;
}
