/**
 * Transaction Preview input: reads what the visitor pasted — a transaction request as a wallet or dApp shows
 * it ({from, to, value, data}), eth_sendTransaction's params or the whole JSON-RPC call — or a signed raw transaction
 * (0x02…, 0xf8…). Pure (no network) and unit-tested; the sender of a raw transaction is recovered from its signature
 * in the browser (`senderOfRaw`), so nothing secret is ever needed: a signed transaction holds no private key.
 */
import {
  type TransactionSerialized,
  getAddress,
  isAddress,
  isHex,
  parseTransaction,
  recoverTransactionAddress,
} from "viem";

export const MAX_INPUT = 200_000;
/** Session-storage key the Signature Safety Checker uses to hand a transaction request to the preview. */
export const PREVIEW_HANDOFF_KEY = "crypy:tx-preview";
/** Call data longer than this (in hex characters) is refused: real requests are far smaller. */
export const MAX_DATA = 100_000;

export interface PreviewRequest {
  from: string | null;
  to: string;
  /** Native coin sent, in wei (decimal string). */
  value: string;
  data: string;
  /** EVM chain id named by the request, if any. */
  chainId: number | null;
  /** Gas limit named by the request (decimal string), if any. */
  gas: string | null;
  /** The request also sets EIP-7702 delegations (an authorizationList), which a simulation can't show. */
  delegation: boolean;
  /** Read from a signed raw transaction. */
  raw: boolean;
}

export type RequestError = "empty" | "too-large" | "format" | "no-to" | "bad-address" | "bad-value" | "bad-data";

export type ParsedRequest = { ok: true; request: PreviewRequest } | { ok: false; error: RequestError };

function toBig(value: unknown): bigint | null {
  if (value === undefined || value === null || value === "") return 0n;
  try {
    if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
    if (typeof value === "bigint") return value >= 0n ? value : null;
    if (typeof value !== "string") return null;
    const text = value.trim();
    if (/^0x[0-9a-fA-F]{1,64}$/.test(text) || /^\d{1,78}$/.test(text)) return BigInt(text);
    if (text === "0x") return 0n;
  } catch {
    // fall through
  }
  return null;
}

function toChainId(value: unknown): number | null {
  const big = value === undefined || value === null || value === "" ? null : toBig(value);
  return big !== null && big > 0n && big < 2n ** 32n ? Number(big) : null;
}

/** The transaction object inside what was pasted: the object itself, params[0], or a JSON-RPC call's params[0]. */
function txObject(value: unknown): Record<string, unknown> | null {
  let v = value;
  if (v && typeof v === "object" && !Array.isArray(v) && "params" in v) v = (v as { params: unknown }).params;
  if (Array.isArray(v)) v = v[0];
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function fromObject(v: Record<string, unknown>): ParsedRequest {
  if (v.to === undefined || v.to === null || v.to === "") return { ok: false, error: "no-to" };
  if (typeof v.to !== "string" || !isAddress(v.to, { strict: false })) return { ok: false, error: "bad-address" };
  let from: string | null = null;
  if (v.from !== undefined && v.from !== null && v.from !== "") {
    if (typeof v.from !== "string" || !isAddress(v.from, { strict: false })) return { ok: false, error: "bad-address" };
    from = getAddress(v.from);
  }
  const data = typeof v.data === "string" ? v.data : typeof v.input === "string" ? v.input : "0x";
  if (!isHex(data) || data.length % 2 !== 0) return { ok: false, error: "bad-data" };
  if (data.length > MAX_DATA) return { ok: false, error: "too-large" };
  const value = toBig(v.value);
  if (value === null || value >= 2n ** 256n) return { ok: false, error: "bad-value" };
  const gas = v.gas ?? v.gasLimit;
  const gasValue = gas === undefined || gas === null || gas === "" ? null : toBig(gas);
  return {
    ok: true,
    request: {
      from,
      to: getAddress(v.to),
      value: value.toString(),
      data: data.toLowerCase(),
      chainId: toChainId(v.chainId),
      gas: gasValue && gasValue > 0n && gasValue <= 100_000_000n ? gasValue.toString() : null,
      delegation: Array.isArray(v.authorizationList) && v.authorizationList.length > 0,
      raw: false,
    },
  };
}

function fromRaw(text: string): ParsedRequest {
  try {
    const tx = parseTransaction(text as `0x${string}`);
    if (!tx.to) return { ok: false, error: "no-to" };
    if (tx.r === undefined || tx.s === undefined) return { ok: false, error: "format" };
    const data = tx.data ?? "0x";
    if (data.length > MAX_DATA) return { ok: false, error: "too-large" };
    return {
      ok: true,
      request: {
        from: null,
        to: getAddress(tx.to),
        value: (tx.value ?? 0n).toString(),
        data: data.toLowerCase(),
        chainId: tx.chainId ?? null,
        gas: tx.gas ? tx.gas.toString() : null,
        delegation: "authorizationList" in tx && Array.isArray(tx.authorizationList) && tx.authorizationList.length > 0,
        raw: true,
      },
    };
  } catch {
    return { ok: false, error: "format" };
  }
}

export function parsePreviewInput(input: string): ParsedRequest {
  const text = input.trim();
  if (!text) return { ok: false, error: "empty" };
  if (text.length > MAX_INPUT) return { ok: false, error: "too-large" };
  if (/^0x[0-9a-fA-F]+$/.test(text)) {
    // A 32-byte value is a transaction hash, not a transaction: that belongs to the Transaction Checker.
    if (text.length === 66) return { ok: false, error: "format" };
    return fromRaw(text);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "format" };
  }
  const object = txObject(json);
  return object ? fromObject(object) : { ok: false, error: "format" };
}

/** The address that signed a raw transaction (recovered from its signature; nothing secret is involved). */
export async function senderOfRaw(text: string): Promise<string | null> {
  try {
    return getAddress(await recoverTransactionAddress({ serializedTransaction: text.trim() as TransactionSerialized }));
  } catch {
    return null;
  }
}
