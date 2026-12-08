import { type Hex, sha256 } from "viem";

/**
 * Tron addresses (Tron step 1). A Tron address is 21 bytes: the prefix 0x41 and the same 20 bytes an EVM address
 * has. People see it in base58check: those 21 bytes plus the first 4 bytes of a double SHA-256, written in base58,
 * which always starts with "T" (34 characters). Contracts are called over Tron's JSON-RPC with the 20-byte hex form.
 *
 * Written here (about 30 lines) instead of adding a package; SHA-256 comes from viem.
 */
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const PREFIX = 0x41;
/** Shape only (T + 33 base58 characters); the checksum is checked by `parseTronAddress`. */
export const TRON_ADDRESS_SHAPE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const HEX_FORM = /^(?:0x)?41[0-9a-fA-F]{40}$/;

function base58Decode(text: string): Uint8Array | null {
  let n = 0n;
  for (const c of text) {
    const digit = ALPHABET.indexOf(c);
    if (digit < 0) return null;
    n = n * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  for (const c of text) {
    if (c !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let text = "";
  while (n > 0n) {
    text = ALPHABET[Number(n % 58n)] + text;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    text = "1" + text;
  }
  return text;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => Number.parseInt(h, 16)));

function checksum(payload: Uint8Array): Uint8Array {
  return sha256(sha256(payload, "bytes"), "bytes").slice(0, 4);
}

/** The base58check form (T…) of a 20-byte address (`0x…`, 40 hex) or a 21-byte one (`41…`). */
export function tronFromHex(hex: string): string {
  const clean = hex.replace(/^0x/i, "").toLowerCase();
  const body = clean.length === 40 ? `41${clean}` : clean;
  if (!/^41[0-9a-f]{40}$/.test(body)) throw new Error("not a Tron address");
  const payload = fromHex(body);
  const full = new Uint8Array(25);
  full.set(payload);
  full.set(checksum(payload), 21);
  return base58Encode(full);
}

/**
 * A pasted Tron address: base58check (T…, checksum checked) or the 21-byte hex form (41…). Null when it isn't one.
 * `checksumValid` is false for a T… address whose checksum doesn't match (almost always a typo).
 */
export function parseTronAddress(input: string): { normalized: string; checksumValid: boolean | null } | null {
  const value = input.trim();
  if (HEX_FORM.test(value)) return { normalized: tronFromHex(value.replace(/^0x/i, "")), checksumValid: null };
  if (!TRON_ADDRESS_SHAPE.test(value)) return null;
  const bytes = base58Decode(value);
  if (!bytes || bytes.length !== 25 || bytes[0] !== PREFIX) return { normalized: value, checksumValid: false };
  const expected = checksum(bytes.slice(0, 21));
  const ok = expected.every((b, i) => b === bytes[21 + i]);
  return { normalized: value, checksumValid: ok };
}

/** The 20-byte hex form (`0x…`) of a valid T… address, for contract calls; throws on anything else. */
export function tronToEvmHex(address: string): Hex {
  const parsed = parseTronAddress(address);
  if (!parsed || parsed.checksumValid === false) throw new Error("not a Tron address");
  const bytes = base58Decode(parsed.normalized)!;
  return `0x${toHex(bytes.slice(1, 21))}`;
}

/** True for a T… address whose checksum matches. */
export function isTronAddress(value: string): boolean {
  return TRON_ADDRESS_SHAPE.test(value) && parseTronAddress(value)?.checksumValid === true;
}
