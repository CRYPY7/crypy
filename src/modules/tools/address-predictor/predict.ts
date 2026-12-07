import { getAddress, getContractAddress, isAddress, keccak256 } from "viem";

/**
 * Contract address predictor (X-04), pure and in the browser:
 *   CREATE:  keccak256(rlp([deployer, nonce]))[12:]  (viem getContractAddress);
 *   CREATE2: keccak256(0xff ++ factory ++ salt ++ keccak256(init_code))[12:]  (EIP-1014).
 * The same inputs give the same address on every EVM chain.
 */
export type PredictError = "badAddress" | "badNonce" | "badSalt" | "badCode" | "badHash";

export type PredictResult =
  { ok: true; address: string; initCodeHash?: string; salt?: string } | { ok: false; error: PredictError };

const HEX = /^0x(?:[0-9a-fA-F]{2})*$/;
/** Nonces past 2^64 - 1 aren't possible (EIP-2681). */
const MAX_NONCE = 2n ** 64n - 1n;
/** Init code larger than EIP-3860's 49,152-byte limit can't be deployed; a little room is left for other chains. */
const MAX_INIT_BYTES = 128 * 1024;

const clean = (v: string) => v.trim();

function deployer(value: string): `0x${string}` | null {
  const v = clean(value);
  return isAddress(v, { strict: false }) ? getAddress(v.toLowerCase()) : null;
}

export function predictCreate(from: string, nonce: string): PredictResult {
  const address = deployer(from);
  if (!address) return { ok: false, error: "badAddress" };
  const n = clean(nonce);
  if (!/^\d{1,20}$/.test(n) || BigInt(n) > MAX_NONCE) return { ok: false, error: "badNonce" };
  return { ok: true, address: getContractAddress({ from: address, nonce: BigInt(n) }) };
}

/** A salt of up to 32 bytes in hex, padded on the left to 32 bytes (as Solidity's bytes32(uint256(x)) does). */
export function normalizeSalt(value: string): `0x${string}` | null {
  const v = clean(value).toLowerCase();
  if (!/^0x[0-9a-f]{1,64}$/.test(v)) return null;
  return `0x${v.slice(2).padStart(64, "0")}`;
}

export function predictCreate2(
  factory: string,
  salt: string,
  code: string,
  codeIs: "init-code" | "init-code-hash",
): PredictResult {
  const address = deployer(factory);
  if (!address) return { ok: false, error: "badAddress" };
  const s = normalizeSalt(salt);
  if (!s) return { ok: false, error: "badSalt" };
  const c = clean(code).toLowerCase();
  let hash: `0x${string}`;
  if (codeIs === "init-code-hash") {
    if (!/^0x[0-9a-f]{64}$/.test(c)) return { ok: false, error: "badHash" };
    hash = c as `0x${string}`;
  } else {
    if (!HEX.test(c) || c.length < 4 || (c.length - 2) / 2 > MAX_INIT_BYTES) return { ok: false, error: "badCode" };
    hash = keccak256(c as `0x${string}`);
  }
  return {
    ok: true,
    address: getContractAddress({ opcode: "CREATE2", from: address, salt: s, bytecodeHash: hash }),
    initCodeHash: hash,
    salt: s,
  };
}
