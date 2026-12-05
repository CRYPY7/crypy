import { keccak256 } from "viem";

/**
 * Bytecode fingerprint for the scam-clone check (F-193). Two tokens made from the same template compile to the same
 * runtime code except for (1) the Solidity metadata at the end (a hash of the source file, differs with any comment)
 * and (2) values baked in at deployment: immutables and constant addresses (owner, router, marketing wallet). The
 * fingerprint drops the metadata and blanks every PUSH of 20 bytes or more (addresses, immutables, 32-byte constants),
 * then hashes what is left: the program's shape.
 */
export interface CodeFingerprint {
  /** keccak256 of the normalized code. */
  hash: `0x${string}`;
  /** Bytes of the normalized code (metadata removed). */
  size: number;
}

/** Below this, code is too small to tell templates apart (proxies, minimal clones). */
export const MIN_FINGERPRINT_BYTES = 1_000;

/** Removes the CBOR metadata Solidity and Vyper append: its length is the last two bytes. */
export function stripMetadata(hex: string): string {
  const code = hex.startsWith("0x") ? hex.slice(2).toLowerCase() : hex.toLowerCase();
  if (code.length < 4) return code;
  const length = parseInt(code.slice(-4), 16);
  const total = (length + 2) * 2;
  if (length < 10 || total >= code.length) return code;
  // The metadata is a CBOR map: starts with 0xa1–0xa5 (a map of 1–5 entries).
  const first = parseInt(code.slice(code.length - total, code.length - total + 2), 16);
  return first >= 0xa1 && first <= 0xa5 ? code.slice(0, code.length - total) : code;
}

/** The code with every PUSH20–PUSH32 immediate set to zero (see above). Input without 0x, lower case. */
export function blankWideConstants(code: string): string {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const op = parseInt(code.slice(i, i + 2), 16);
    out += code.slice(i, i + 2);
    i += 2;
    if (op >= 0x60 && op <= 0x7f) {
      const bytes = op - 0x5f;
      const data = code.slice(i, i + bytes * 2);
      out += bytes >= 20 ? "0".repeat(data.length) : data;
      i += bytes * 2;
    }
  }
  return out;
}

/** null for addresses without code or with code too small to compare. */
export function codeFingerprint(hex: string | null | undefined): CodeFingerprint | null {
  if (!hex || hex === "0x") return null;
  const code = blankWideConstants(stripMetadata(hex));
  const size = code.length / 2;
  if (size < MIN_FINGERPRINT_BYTES) return null;
  return { hash: keccak256(`0x${code}`), size };
}
