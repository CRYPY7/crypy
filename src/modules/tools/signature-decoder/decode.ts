import { type TypedDataDefinition, getAddress, hashTypedData, hexToBytes, isAddress, isHex } from "viem";
import { getChainByEvmId } from "@/config/chains";
import { knownDelegate } from "@/config/known-delegates";
import { PERMIT2_CONTRACTS, knownContract } from "@/config/known-contracts";

/**
 * Signature Safety Checker (U2, upgraded in wallet-safety batch 1, X-01): explains, in the browser, what a wallet is
 * being asked to sign or send. Nothing is signed or sent; addresses are looked up on the drainer lists only when the
 * visitor asks (widget). Recognised requests (token permits, Permit2, marketplace orders, Safe transactions, EIP-7702
 * authorizations, approve / setApprovalForAll / transfer transactions, sign-in messages) are explained in plain words;
 * anything else is shown field by field. A request that isn't recognised is never called harmless, and nothing is ever
 * called safe: the best verdict is "no danger signs found".
 */
export type Severity = "critical" | "high" | "medium" | "info";
export interface Finding {
  severity: Severity;
  /** Key of a translated sentence; values fill its placeholders. */
  key: string;
  values?: Record<string, string>;
}

export type Party = { address: string; name: string | null };
export interface Allowance {
  token: Party;
  /** Raw amount in the token's smallest unit (decimals aren't known offline). */
  amount: string;
  unlimited: boolean;
}

export type TxPattern = "approve" | "approve-all" | "revoke-all" | "transfer" | "permit2-approve" | "send" | "call";

export type Decoded =
  | {
      kind: "typed-data";
      /** What the request does, when recognised. */
      pattern:
        | "permit"
        | "dai-permit"
        | "permit2-single"
        | "permit2-batch"
        | "permit2-transfer"
        | "seaport"
        | "safe-tx"
        | "other";
      primaryType: string;
      chain: { id: number | null; name: string | null };
      verifyingContract: Party | null;
      domainName: string | null;
      spender: Party | null;
      allowances: Allowance[];
      /** Unix seconds; null when there is none. */
      deadline: number | null;
      /** Seaport: what the signer gives and who receives payment. */
      offer: { token: Party; amount: string; itemType: string }[];
      consideration: { token: Party; amount: string; recipient: Party; itemType: string }[];
      fields: FieldRow[];
      hash: string | null;
      findings: Finding[];
    }
  | { kind: "message"; text: string; siweDomain: string | null; findings: Finding[] }
  | { kind: "hash"; hash: string; findings: Finding[] }
  | {
      /** A transaction request (eth_sendTransaction): what it would do on-chain. */
      kind: "transaction";
      pattern: TxPattern;
      chain: { id: number | null; name: string | null };
      to: Party | null;
      functionName: string | null;
      spender: Party | null;
      /** Raw amount (smallest units) for approve / transfer; null otherwise. */
      amount: string | null;
      unlimited: boolean;
      /** Native coin sent with the transaction, in wei. */
      value: string;
      /** EIP-7702 delegations the transaction would set. */
      delegates: Party[];
      findings: Finding[];
    }
  | {
      /** An EIP-7702 authorization: lets a contract run as the wallet. */
      kind: "authorization";
      delegate: Party;
      chain: { id: number | null; name: string | null };
      allChains: boolean;
      findings: Finding[];
    };

/** Overall verdict from the findings. Never "safe": the best is "no danger signs found". */
export type Verdict = "danger" | "warning" | "check" | "noSigns";

export function verdictOf(findings: readonly Finding[]): Verdict {
  if (findings.some((f) => f.severity === "critical")) return "danger";
  if (findings.some((f) => f.severity === "high")) return "warning";
  if (findings.some((f) => f.severity === "medium")) return "check";
  return "noSigns";
}

/** Every address a request names, for the optional drainer-list check (at most 20). */
export function addressesIn(value: Decoded): string[] {
  const out = new Set<string>();
  const add = (p: Party | null | undefined) => p && out.add(p.address);
  if (value.kind === "typed-data") {
    add(value.spender);
    add(value.verifyingContract);
    value.allowances.forEach((a) => add(a.token));
    value.consideration.forEach((c) => add(c.recipient));
    value.fields.forEach((f) => isAddress(f.value, { strict: false }) && out.add(getAddress(f.value)));
  } else if (value.kind === "transaction") {
    add(value.to);
    add(value.spender);
    value.delegates.forEach(add);
  } else if (value.kind === "authorization") add(value.delegate);
  return [...out].filter((a) => a !== "0x0000000000000000000000000000000000000000").slice(0, 20);
}

export interface FieldRow {
  path: string;
  value: string;
}

export type DecodeError = "empty" | "json" | "not-typed-data" | "too-large";

/** 2^255: amounts this big are treated as unlimited (approvals usually use 2^256 − 1 or 2^160 − 1). */
const UNLIMITED = 1n << 255n;
const MAX_UINT160 = (1n << 160n) - 1n;
/** A permission valid for more than a year is effectively open-ended. */
const YEAR = 365 * 24 * 3600;
const MAX_INPUT = 200_000;

export function decodeSignatureRequest(
  raw: string,
  now = Date.now(),
  /** The website the visitor is on (host name), to compare with a sign-in message's domain. */
  site?: string,
): { ok: true; value: Decoded } | { ok: false; error: DecodeError } {
  const text = raw.trim();
  if (!text) return { ok: false, error: "empty" };
  if (text.length > MAX_INPUT) return { ok: false, error: "too-large" };

  if (text.startsWith("{") || text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: "json" };
    }
    // eth_signTypedData_v4 params are [address, typedData]; typedData itself may be a JSON string.
    if (Array.isArray(parsed))
      parsed = parsed.find((p) => typeof p === "object" || (typeof p === "string" && p.trim().startsWith("{")));
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return { ok: false, error: "json" };
      }
    }
    if (isTypedData(parsed)) return { ok: true, value: decodeTypedData(parsed, now) };
    const auth = asAuthorization(parsed);
    if (auth) return { ok: true, value: auth };
    const tx = asTransaction(parsed);
    if (tx) return { ok: true, value: tx };
    return { ok: false, error: "not-typed-data" };
  }

  // personal_sign: hex bytes or plain text.
  if (isHex(text)) {
    const bytes = hexToBytes(text);
    if (bytes.length === 32)
      return { ok: true, value: { kind: "hash", hash: text, findings: [{ severity: "critical", key: "blindHash" }] } };
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    const readable = !/[\u0000-\u0008\u000e-\u001f�]/.test(decoded);
    if (!readable)
      return {
        ok: true,
        value: { kind: "hash", hash: text, findings: [{ severity: "critical", key: "unreadableBytes" }] },
      };
    return { ok: true, value: messageValue(decoded, site) };
  }
  return { ok: true, value: messageValue(text, site) };
}

/** Sign-In with Ethereum (EIP-4361): "{domain} wants you to sign in with your Ethereum account:" */
export function siweDomainOf(text: string): string | null {
  const match = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^\s/]+) wants you to sign in with your (?:Ethereum )?account:/im.exec(
    text.trim(),
  );
  return match?.[1]?.toLowerCase() ?? null;
}

function messageValue(text: string, site?: string): Extract<Decoded, { kind: "message" }> {
  const siweDomain = siweDomainOf(text);
  const findings = messageFindings(text, siweDomain);
  const host = site?.trim().toLowerCase();
  if (siweDomain && host) {
    if (siweDomain === host) findings.push({ severity: "info", key: "siteMatches", values: { domain: siweDomain } });
    else findings.unshift({ severity: "critical", key: "siteMismatch", values: { domain: siweDomain, site: host } });
  }
  return {
    kind: "message",
    text,
    siweDomain,
    findings: findings.sort((a, b) => order[a.severity] - order[b.severity]),
  };
}

function messageFindings(text: string, siweDomain: string | null): Finding[] {
  const findings: Finding[] = [{ severity: "info", key: "plainMessage" }];
  if (siweDomain) findings.push({ severity: "info", key: "siweMessage", values: { domain: siweDomain } });
  else if (/\b(sign[- ]?in|log ?in|nonce|issued at|uri:)/i.test(text))
    findings.push({ severity: "info", key: "signInMessage" });
  if (/\b(approve|permit|transfer|claim|airdrop|unlock|verify (your )?wallet)/i.test(text))
    findings.push({ severity: "medium", key: "messageMentionsFunds" });
  return findings;
}

interface TypedDataInput {
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  domain: Record<string, unknown>;
  message: Record<string, unknown>;
}

function isTypedData(value: unknown): value is TypedDataInput {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.primaryType === "string" &&
    !!v.types &&
    typeof v.types === "object" &&
    !!v.message &&
    typeof v.message === "object" &&
    (v.domain === undefined || typeof v.domain === "object")
  );
}

function decodeTypedData(data: TypedDataInput, now: number): Extract<Decoded, { kind: "typed-data" }> {
  const domain = (data.domain ?? {}) as Record<string, unknown>;
  const message = data.message;
  const chainId = toNumber(domain.chainId);
  const chain = chainId !== null ? getChainByEvmId(chainId) : undefined;
  const chainKey = chain?.key ?? "ethereum";
  const party = (value: unknown): Party | null => {
    if (typeof value !== "string" || !isAddress(value, { strict: false })) return null;
    const address = getAddress(value);
    return { address, name: knownContract(chainKey, address)?.name ?? null };
  };
  const verifyingContract = party(domain.verifyingContract);
  const findings: Finding[] = [];
  const nowSec = Math.floor(now / 1000);
  let pattern: Extract<Decoded, { kind: "typed-data" }>["pattern"] = "other";
  let spender: Party | null = null;
  let deadline: number | null = null;
  const allowances: Allowance[] = [];
  const offer: Extract<Decoded, { kind: "typed-data" }>["offer"] = [];
  const consideration: Extract<Decoded, { kind: "typed-data" }>["consideration"] = [];
  const isPermit2 = !!verifyingContract && PERMIT2_CONTRACTS.includes(verifyingContract.address.toLowerCase() as never);
  const type = data.primaryType;

  if (type === "Permit" && "spender" in message && "value" in message && verifyingContract) {
    pattern = "permit";
    spender = party(message.spender);
    const amount = toBigInt(message.value);
    allowances.push({
      token: verifyingContract,
      amount: amount?.toString() ?? String(message.value),
      unlimited: amount !== null && amount >= UNLIMITED,
    });
    deadline = toNumber(message.deadline);
  } else if (type === "Permit" && "allowed" in message && verifyingContract) {
    // DAI-style permit: a yes/no approval of everything.
    pattern = "dai-permit";
    spender = party(message.spender);
    if (message.allowed === true || message.allowed === "true")
      allowances.push({ token: verifyingContract, amount: "", unlimited: true });
    deadline = toNumber(message.expiry);
  } else if (isPermit2 && (type === "PermitSingle" || type === "PermitBatch")) {
    pattern = type === "PermitSingle" ? "permit2-single" : "permit2-batch";
    spender = party(message.spender);
    const details = (Array.isArray(message.details) ? message.details : [message.details]) as Record<string, unknown>[];
    for (const d of details) {
      const token = party(d?.token);
      const amount = toBigInt(d?.amount);
      if (token)
        allowances.push({
          token,
          amount: amount?.toString() ?? String(d?.amount),
          unlimited: amount !== null && amount >= MAX_UINT160,
        });
      const expiration = toNumber(d?.expiration);
      if (expiration !== null && (deadline === null || expiration > deadline)) deadline = expiration;
    }
  } else if (isPermit2 && /^Permit(Batch)?(Witness)?TransferFrom$/.test(type)) {
    pattern = "permit2-transfer";
    spender = party(message.spender);
    const permitted = (Array.isArray(message.permitted) ? message.permitted : [message.permitted]) as Record<
      string,
      unknown
    >[];
    for (const p of permitted) {
      const token = party(p?.token);
      const amount = toBigInt(p?.amount);
      if (token)
        allowances.push({
          token,
          amount: amount?.toString() ?? String(p?.amount),
          unlimited: amount !== null && amount >= MAX_UINT160,
        });
    }
    deadline = toNumber(message.deadline);
  } else if (type === "OrderComponents" && Array.isArray(message.offer) && Array.isArray(message.consideration)) {
    pattern = "seaport";
    for (const item of message.offer as Record<string, unknown>[]) {
      const token = party(item.token);
      if (token)
        offer.push({
          token,
          amount: String(item.endAmount ?? item.startAmount ?? ""),
          itemType: itemType(item.itemType),
        });
    }
    for (const item of message.consideration as Record<string, unknown>[]) {
      const token = party(item.token) ?? { address: "0x0000000000000000000000000000000000000000", name: null };
      const recipient = party(item.recipient);
      if (recipient)
        consideration.push({
          token,
          amount: String(item.endAmount ?? item.startAmount ?? ""),
          recipient,
          itemType: itemType(item.itemType),
        });
    }
    deadline = toNumber(message.endTime);
  }

  if (type === "SafeTx" && "operation" in message) {
    pattern = "safe-tx";
    const target = party(message.to);
    if (Number(message.operation) === 1)
      findings.push({ severity: "critical", key: "safeDelegatecall", values: { to: target?.address ?? "?" } });
    const selector = typeof message.data === "string" ? message.data.slice(0, 10).toLowerCase() : "";
    if (SAFE_ADMIN[selector])
      findings.push({ severity: "high", key: "safeAdmin", values: { action: SAFE_ADMIN[selector] } });
    const value = toBigInt(message.value);
    if (value && value > 0n)
      findings.push({ severity: "medium", key: "safeValue", values: { value: value.toString() } });
  }

  // What it means, in order of danger.
  const offerer = party(message.offerer)?.address.toLowerCase();
  if (pattern === "seaport") {
    const paidToSigner = consideration.some((c) => c.recipient.address.toLowerCase() === offerer && c.amount !== "0");
    findings.push({ severity: "high", key: "seaportListing", values: { count: String(offer.length) } });
    if (!paidToSigner) findings.push({ severity: "critical", key: "seaportNoPayment" });
  }
  if (allowances.length > 0) {
    findings.push({
      severity: "high",
      key: pattern === "permit2-transfer" ? "permitTransfer" : "permitAllowance",
      values: { spender: spender?.name ?? spender?.address ?? "?" },
    });
    if (allowances.some((a) => a.unlimited)) findings.push({ severity: "critical", key: "unlimited" });
    if (spender && !spender.name) findings.push({ severity: "medium", key: "unknownSpender" });
    if (spender?.name) findings.push({ severity: "info", key: "knownSpender", values: { name: spender.name } });
  }
  if (pattern === "dai-permit" && deadline === 0) findings.push({ severity: "high", key: "noExpiry" });
  else if (deadline !== null) {
    if (deadline < nowSec) findings.push({ severity: "info", key: "expired" });
    else if (deadline - nowSec > YEAR) findings.push({ severity: "medium", key: "longDeadline" });
  }
  if (chainId !== null && !chain)
    findings.push({ severity: "medium", key: "unknownChain", values: { id: String(chainId) } });
  if (chainId === null) findings.push({ severity: "medium", key: "noChain" });
  if (pattern === "other") findings.push({ severity: "medium", key: "unrecognised", values: { type } });

  let hash: string | null = null;
  try {
    hash = hashTypedData(data as unknown as TypedDataDefinition);
  } catch {
    findings.push({ severity: "medium", key: "malformed" });
  }

  const fields: FieldRow[] = [];
  flatten(message, "", fields);
  return {
    kind: "typed-data",
    pattern,
    primaryType: type,
    chain: { id: chainId, name: chain?.name ?? null },
    verifyingContract,
    domainName: typeof domain.name === "string" ? domain.name : null,
    spender,
    allowances,
    deadline,
    offer,
    consideration,
    fields,
    hash,
    findings: findings.sort((a, b) => order[a.severity] - order[b.severity]),
  };
}

const order: Record<Severity, number> = { critical: 0, high: 1, medium: 2, info: 3 };

function itemType(value: unknown): string {
  // Seaport ItemType: 0 native, 1 ERC-20, 2 ERC-721, 3 ERC-1155, 4/5 with criteria (any token of a collection).
  return ["native", "erc20", "erc721", "erc1155", "erc721-any", "erc1155-any"][Number(value)] ?? "other";
}

function toBigInt(value: unknown): bigint | null {
  try {
    if (typeof value === "bigint") return value;
    if (typeof value === "number" && Number.isInteger(value)) return BigInt(value);
    if (typeof value === "string" && /^(0x[0-9a-f]+|\d+)$/i.test(value.trim())) return BigInt(value.trim());
  } catch {
    return null;
  }
  return null;
}

function toNumber(value: unknown): number | null {
  const big = toBigInt(value);
  if (big === null) return null;
  return big > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(big);
}

const MAX_ROWS = 200;
function flatten(value: unknown, path: string, rows: FieldRow[]) {
  if (rows.length >= MAX_ROWS) return;
  if (Array.isArray(value)) value.forEach((v, i) => flatten(v, `${path}[${i}]`, rows));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) flatten(v, path ? `${path}.${k}` : k, rows);
  else rows.push({ path, value: String(value).slice(0, 300) });
}

/** Safe functions that change who controls a Safe. */
const SAFE_ADMIN: Record<string, string> = {
  "0x0d582f13": "addOwnerWithThreshold",
  "0xf8dc5dd9": "removeOwner",
  "0xe318b52b": "swapOwner",
  "0x694e80c3": "changeThreshold",
  "0x610b5925": "enableModule",
  "0xe009cfde": "disableModule",
  "0xe19a9dd9": "setGuard",
  "0xf08a0323": "setFallbackHandler",
};

/** An EIP-7702 authorization as viem and wallets show it: { chainId, address | contractAddress, nonce }. */
function asAuthorization(value: unknown): Extract<Decoded, { kind: "authorization" }> | null {
  const v = (Array.isArray(value) ? value[0] : value) as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || "types" in v || "to" in v) return null;
  const target = v.contractAddress ?? v.address;
  if (typeof target !== "string" || !isAddress(target, { strict: false }) || !("chainId" in v) || !("nonce" in v))
    return null;
  const address = getAddress(target);
  const known = knownDelegate(address);
  const chainId = toNumber(v.chainId);
  const chain = chainId ? getChainByEvmId(chainId) : undefined;
  const allChains = chainId === 0;
  const findings: Finding[] = [];
  if (address === "0x0000000000000000000000000000000000000000")
    findings.push({ severity: "info", key: "authorizationReset" });
  else {
    if (known?.kind === "drainer")
      findings.push({ severity: "critical", key: "knownDrainer", values: { name: known.name } });
    findings.push({ severity: "critical", key: "authorization", values: { delegate: known?.name ?? address } });
    if (allChains) findings.push({ severity: "critical", key: "authorizationAllChains" });
    if (known?.kind === "wallet")
      findings.push({ severity: "info", key: "knownDelegate", values: { name: known.name } });
    else if (!known) findings.push({ severity: "high", key: "unknownDelegate" });
  }
  return {
    kind: "authorization",
    delegate: { address, name: known?.name ?? null },
    chain: { id: chainId, name: chain?.name ?? null },
    allChains,
    findings: findings.sort((a, b) => order[a.severity] - order[b.severity]),
  };
}

const SELECTORS = {
  approve: "0x095ea7b3",
  increaseAllowance: "0x39509351",
  setApprovalForAll: "0xa22cb465",
  transfer: "0xa9059cbb",
  transferFrom: "0x23b872dd",
  permit2Approve: "0x87517c45",
} as const;

/** A transaction request: { to, data | input, value, chainId, authorizationList }, or eth_sendTransaction's params. */
function asTransaction(value: unknown): Extract<Decoded, { kind: "transaction" }> | null {
  const v = (Array.isArray(value) ? value[0] : value) as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || typeof v.to !== "string" || !isAddress(v.to, { strict: false })) return null;
  const data = typeof v.data === "string" ? v.data : typeof v.input === "string" ? v.input : "0x";
  if (!isHex(data)) return null;
  const chainId = toNumber(v.chainId);
  const chain = chainId !== null ? getChainByEvmId(chainId) : undefined;
  const chainKey = chain?.key ?? "ethereum";
  const party = (address: string): Party => {
    const a = getAddress(address);
    return { address: a, name: knownContract(chainKey, a)?.name ?? knownDelegate(a)?.name ?? null };
  };
  const to = party(v.to);
  const coin = toBigInt(v.value) ?? 0n;
  const selector = data.slice(0, 10).toLowerCase();
  const word = (i: number) => data.slice(10 + i * 64, 10 + (i + 1) * 64);
  const addressArg = (i: number) => (word(i).length === 64 ? party(`0x${word(i).slice(24)}`) : null);
  const uintArg = (i: number) => (word(i).length === 64 ? BigInt(`0x${word(i)}`) : null);
  const findings: Finding[] = [];
  let pattern: TxPattern = data.length > 2 ? "call" : "send";
  let functionName: string | null = null;
  let spender: Party | null = null;
  let amount: bigint | null = null;
  let unlimited = false;

  if (selector === SELECTORS.approve || selector === SELECTORS.increaseAllowance) {
    pattern = "approve";
    functionName = selector === SELECTORS.approve ? "approve" : "increaseAllowance";
    spender = addressArg(0);
    amount = uintArg(1);
    unlimited = amount !== null && amount >= UNLIMITED;
    if (amount === 0n) {
      pattern = "revoke-all";
      findings.push({ severity: "info", key: "txRevoke" });
    } else {
      findings.push({
        severity: "high",
        key: "txApprove",
        values: { spender: spender?.name ?? spender?.address ?? "?" },
      });
      if (unlimited) findings.push({ severity: "critical", key: "unlimited" });
    }
  } else if (selector === SELECTORS.setApprovalForAll) {
    functionName = "setApprovalForAll";
    spender = addressArg(0);
    const approved = uintArg(1) === 1n;
    pattern = approved ? "approve-all" : "revoke-all";
    findings.push(
      approved
        ? { severity: "critical", key: "txApproveAll", values: { spender: spender?.name ?? spender?.address ?? "?" } }
        : { severity: "info", key: "txRevoke" },
    );
  } else if (selector === SELECTORS.permit2Approve && PERMIT2_CONTRACTS.includes(to.address.toLowerCase() as never)) {
    pattern = "permit2-approve";
    functionName = "approve (Permit2)";
    spender = addressArg(1);
    amount = uintArg(2);
    unlimited = amount !== null && amount >= MAX_UINT160;
    findings.push({
      severity: "high",
      key: "txApprove",
      values: { spender: spender?.name ?? spender?.address ?? "?" },
    });
    if (unlimited) findings.push({ severity: "critical", key: "unlimited" });
  } else if (selector === SELECTORS.transfer || selector === SELECTORS.transferFrom) {
    pattern = "transfer";
    functionName = selector === SELECTORS.transfer ? "transfer" : "transferFrom";
    spender = addressArg(selector === SELECTORS.transfer ? 0 : 1);
    amount = uintArg(selector === SELECTORS.transfer ? 1 : 2);
    findings.push({ severity: "medium", key: "txTransfer", values: { to: spender?.name ?? spender?.address ?? "?" } });
  } else if (pattern === "call") {
    findings.push({ severity: "medium", key: "txUnknownCall", values: { selector } });
  }
  if (spender && !spender.name && (pattern === "approve" || pattern === "approve-all" || pattern === "permit2-approve"))
    findings.push({ severity: "medium", key: "unknownSpender" });
  if (spender?.name && pattern !== "transfer" && pattern !== "revoke-all")
    findings.push({ severity: "info", key: "knownSpender", values: { name: spender.name } });
  if (coin > 0n)
    findings.push({
      severity: pattern === "send" ? "info" : "medium",
      key: "txValue",
      values: { value: coin.toString() },
    });

  const delegates: Party[] = [];
  if (Array.isArray(v.authorizationList))
    for (const a of v.authorizationList as Record<string, unknown>[]) {
      const target = a?.address ?? a?.contractAddress;
      if (typeof target === "string" && isAddress(target, { strict: false })) delegates.push(party(target));
    }
  for (const d of delegates) {
    const known = knownDelegate(d.address);
    if (known?.kind === "drainer")
      findings.push({ severity: "critical", key: "knownDrainer", values: { name: known.name } });
    findings.push({ severity: "critical", key: "authorization", values: { delegate: d.name ?? d.address } });
  }
  if (chainId === null) findings.push({ severity: "info", key: "txNoChain" });
  else if (!chain) findings.push({ severity: "medium", key: "unknownChain", values: { id: String(chainId) } });

  return {
    kind: "transaction",
    pattern,
    chain: { id: chainId, name: chain?.name ?? null },
    to,
    functionName,
    spender,
    amount: amount?.toString() ?? null,
    unlimited,
    value: coin.toString(),
    delegates,
    findings: findings.sort((a, b) => order[a.severity] - order[b.severity]),
  };
}
