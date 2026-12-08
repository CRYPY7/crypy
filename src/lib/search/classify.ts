/**
 * Recognises what a user pasted into the universal search.
 * Format check only: it never contacts a server (a Tron address's checksum is checked on the server).
 */
export type SearchKind = "evm-address" | "evm-tx" | "tron-address" | "tron-tx" | "ens-name" | "empty" | "invalid";

export interface SearchClassification {
  kind: SearchKind;
  /** Trimmed input, safe to display. */
  value: string;
}

const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const EVM_TX_HASH = /^0x[0-9a-fA-F]{64}$/;
/** Tron (step 1): base58, T + 33 characters. */
const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
/** Tron writes transaction ids as 64 hex characters without 0x. */
const BARE_TX_HASH = /^[0-9a-fA-F]{64}$/;
const MAX_INPUT_LENGTH = 200;
/** A `.eth` name (F-247): labels of letters, digits, emoji and the like, no spaces or slashes. Full check on the server. */
const ENS_NAME = /^(?:[^\s./:@]+\.)+eth$/iu;

export function isEnsName(value: string): boolean {
  return ENS_NAME.test(value);
}

/** An address of any supported family (opens the address page even when the chains can't be reached). */
export function isAddressKind(kind: SearchKind): boolean {
  return kind === "evm-address" || kind === "tron-address";
}

export function classifySearch(raw: string): SearchClassification {
  const value = raw.trim().slice(0, MAX_INPUT_LENGTH);
  if (value.length === 0) return { kind: "empty", value };
  if (EVM_TX_HASH.test(value)) return { kind: "evm-tx", value };
  if (EVM_ADDRESS.test(value)) return { kind: "evm-address", value };
  if (TRON_ADDRESS.test(value)) return { kind: "tron-address", value };
  if (BARE_TX_HASH.test(value)) return { kind: "tron-tx", value };
  if (isEnsName(value)) return { kind: "ens-name", value };
  return { kind: "invalid", value };
}
