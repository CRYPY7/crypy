/**
 * Contract Reader, Write tab (step 3): pure, browser-safe rules for writing to a contract from the person's own wallet.
 * Nothing here sends anything. The runner (wallets/evm/contract-write-runner.ts) sends only a transaction the server
 * has tested, and only after the person confirms in the review dialog and again in their wallet.
 */
import {
  type AbiFunction,
  type AbiParameter,
  type Hex,
  decodeErrorResult,
  encodeFunctionData,
  maxUint256,
  parseUnits,
} from "viem";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { type AbiError, parseArg, signatureOf } from "./abi";

export type WriteRisk = "normal" | "access" | "final";

/** Calls that let someone else move the person's assets. */
const ACCESS = /^(approve|increaseAllowance|increaseApproval|setApprovalForAll|approveAndCall|permit\w*)$/;
/** Calls whose effect can't be taken back: ownership, upgrades, destruction, diamond cuts, admin changes. */
const FINAL =
  /^(renounceOwnership|transferOwnership|upgradeTo|upgradeToAndCall|upgradeAndCall|upgrade|setImplementation|diamondCut|selfdestruct|destroy|kill|changeAdmin|changeProxyAdmin|renounceRole|grantRole|setOwner|transferAdmin)$/;

export const isWrite = (fn: AbiFunction) => fn.stateMutability === "nonpayable" || fn.stateMutability === "payable";

export function riskOf(fn: AbiFunction): WriteRisk {
  if (FINAL.test(fn.name)) return "final";
  if (ACCESS.test(fn.name)) return "access";
  return "normal";
}

/** ERC-20 calls whose amount the person types in token units (converted with the token's decimals). */
const TOKEN_AMOUNT = /^(transfer|transferFrom|approve|increaseAllowance|decreaseAllowance|burn|burnFrom)$/;

/** Index of the amount input typed in token units, or -1. Only the last uint256 of a known ERC-20 call. */
export function tokenAmountIndex(fn: AbiFunction): number {
  if (!TOKEN_AMOUNT.test(fn.name)) return -1;
  for (let i = fn.inputs.length - 1; i >= 0; i--) if (fn.inputs[i]!.type === "uint256") return i;
  return -1;
}

/** Approve-like calls where an "Unlimited" amount is possible (and then needs the extra tick). */
export const canBeUnlimited = (fn: AbiFunction) => /^(approve|increaseAllowance|increaseApproval)$/.test(fn.name);

/**
 * "1000.5" in a token with `decimals` → raw integer; null when malformed or more decimals than the token has.
 * A comma is refused: in many languages it is the decimal mark ("0,01"), and guessing could send 100 times more.
 */
export function parseUnitsText(text: string, decimals: number): bigint | null {
  if (text.includes(",")) return null;
  const clean = text.trim().replace(/[_\s]/g, "");
  const m = /^(\d{1,78})(?:\.(\d+))?$/.exec(clean);
  if (!m || decimals < 0 || decimals > 77) return null;
  if (m[2] && m[2].replace(/0+$/, "").length > decimals) return null;
  try {
    const value = parseUnits(clean, decimals);
    return value <= maxUint256 ? value : null;
  } catch {
    return null;
  }
}

/** At or above 2^255: treated as "unlimited" (wallets and explorers show it so). */
export const isUnlimited = (raw: bigint) => raw >= 1n << 255n;

export interface WriteInputs {
  /** One text per input, as typed. */
  args: string[];
  /** Coin sent with a payable call, in whole coins ("0.1"). */
  value: string;
}

export type BuiltWrite =
  { ok: true; args: unknown[]; value: bigint; data: Hex } | { ok: false; field: number | "value" };

/**
 * Typed text → the call's arguments, the coin value and the calldata, using the ABI encoder only. `decimals` converts
 * the token amount of a known ERC-20 call; "unlimited" (any case) in that field means the largest amount.
 */
export function buildWrite(
  fn: AbiFunction,
  inputs: WriteInputs,
  options: { decimals: number | null; nativeDecimals: number },
): BuiltWrite {
  const amountAt = options.decimals === null ? -1 : tokenAmountIndex(fn);
  const args: unknown[] = [];
  for (let i = 0; i < fn.inputs.length; i++) {
    const text = inputs.args[i] ?? "";
    if (i === amountAt) {
      if (canBeUnlimited(fn) && /^unlimited$/i.test(text.trim())) {
        args.push(maxUint256);
        continue;
      }
      const raw = parseUnitsText(text, options.decimals!);
      if (raw === null) return { ok: false, field: i };
      args.push(raw);
      continue;
    }
    const parsed = parseArg(fn.inputs[i] as AbiParameter, text);
    if (!parsed.ok) return { ok: false, field: i };
    args.push(parsed.value);
  }
  let value = 0n;
  if (fn.stateMutability === "payable" && inputs.value.trim() !== "") {
    const raw = parseUnitsText(inputs.value, options.nativeDecimals);
    if (raw === null) return { ok: false, field: "value" };
    value = raw;
  }
  try {
    const data = encodeFunctionData({ abi: [fn], functionName: fn.name, args });
    return { ok: true, args, value, data };
  } catch {
    return { ok: false, field: 0 };
  }
}

/**
 * True when the call needs the extra "I understand" tick: final calls, approval for all, and approvals that are
 * unlimited or at least the token's whole supply (`supply`, raw, when known): in effect unlimited too.
 */
export function needsTick(fn: AbiFunction, args: readonly unknown[], supply?: bigint | null): boolean {
  const risk = riskOf(fn);
  if (risk === "final") return true;
  if (risk !== "access") return false;
  if (fn.name === "setApprovalForAll") return args[1] === true;
  if (/^permit/.test(fn.name)) return true;
  return args.some((a) => typeof a === "bigint" && (isUnlimited(a) || (supply != null && supply > 0n && a >= supply)));
}

export type DecodedRevert =
  { kind: "error"; name: string; args: string[] } | { kind: "reason"; text: string } | { kind: "panic"; code: string };

const MAX_REASON = 200;
/** Text from the contract is untrusted: no control or direction characters, capped. */
const clip = (text: string) => sanitizeTokenText(text, MAX_REASON);

/** OpenZeppelin's access errors, known even when the contract's ABI isn't (a pasted ABI without errors). */
const STANDARD_ERRORS: AbiError[] = [
  { type: "error", name: "OwnableUnauthorizedAccount", inputs: [{ name: "account", type: "address" }] },
  {
    type: "error",
    name: "AccessControlUnauthorizedAccount",
    inputs: [
      { name: "account", type: "address" },
      { name: "neededRole", type: "bytes32" },
    ],
  },
];

/**
 * Revert data → the reason, decoded with the contract's own custom errors, OpenZeppelin's access errors and
 * Error(string) / Panic(uint256).
 */
export function decodeRevert(data: string | null | undefined, errors: readonly AbiError[] = []): DecodedRevert | null {
  if (!data || !/^0x[0-9a-fA-F]{8,}$/.test(data)) return null;
  const known = new Set(errors.map((e) => e.name));
  const abi = [...errors, ...STANDARD_ERRORS.filter((e) => !known.has(e.name))];
  try {
    const decoded = decodeErrorResult({ abi: abi as never, data: data as Hex });
    if (decoded.errorName === "Error") return { kind: "reason", text: clip(String(decoded.args?.[0] ?? "")) };
    if (decoded.errorName === "Panic") return { kind: "panic", code: String(decoded.args?.[0] ?? "") };
    return {
      kind: "error",
      name: decoded.errorName,
      args: (decoded.args ?? []).map((a) => clip(typeof a === "bigint" ? a.toString() : String(a))),
    };
  } catch {
    return null;
  }
}

const OWNER_ERRORS =
  /^(OwnableUnauthorizedAccount|Unauthorized|NotOwner|OnlyOwner|CallerNotOwner|NotTheOwner|Ownable\w*)$/;
const ROLE_ERRORS = /^(AccessControlUnauthorizedAccount|MissingRole|NotAuthorized|AccessDenied)$/;
const OWNER_TEXT = /owner|not authori[sz]ed|caller is not|access denied|forbidden|only admin|unauthori[sz]ed/i;

/** A revert that says the caller isn't allowed (owner or role): the function is shown as "Owner only". */
export function isAccessRevert(revert: DecodedRevert | null, message?: string | null): boolean {
  if (revert?.kind === "error") return OWNER_ERRORS.test(revert.name) || ROLE_ERRORS.test(revert.name);
  if (revert?.kind === "reason") return OWNER_TEXT.test(revert.text);
  return Boolean(message && OWNER_TEXT.test(message));
}

/** A shared link may name a read function only: never a write (it would pre-fill a transaction). */
export function sharedReadOnly(functions: readonly AbiFunction[], signature: string): AbiFunction | null {
  const fn = functions.find((f) => signatureOf(f) === signature);
  return fn && !isWrite(fn) ? fn : null;
}
