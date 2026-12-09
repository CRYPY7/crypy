/**
 * Working with a verified contract's ABI (F-186 Contract Reader, F-024 calldata decoding for any verified contract).
 * Pure and browser-safe. The ABI comes from Sourcify through CRYPY's server and is treated as untrusted input:
 * only well-formed function entries are kept, with limits on size and nesting.
 */
import {
  type AbiEvent,
  type AbiFunction,
  type AbiParameter,
  type Hex,
  decodeFunctionData,
  getAddress,
  isAddress,
  toFunctionSelector,
} from "viem";

export const MAX_FUNCTIONS = 400;
export const MAX_EVENTS = 200;
export const MAX_ERRORS = 100;
const MAX_PARAMS = 32;
const MAX_DEPTH = 4;
const NAME = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
const TYPE =
  /^(?:address|bool|string|bytes(?:[1-9]|[12][0-9]|3[0-2])?|u?int(?:8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?|tuple)(?:\[\d{0,6}\])*$/;

/** A custom error entry (`error NotOwner(address caller)`). */
export interface AbiError {
  type: "error";
  name: string;
  inputs: AbiParameter[];
}

export interface ContractAbi {
  /** Contract name from the verified source (compilation target). */
  name: string;
  functions: AbiFunction[];
  /** The contract's events (for the Events tab); absent where only functions were kept. */
  events?: AbiEvent[];
  /** The contract's custom errors (to explain a failed test of a write); absent where only functions were kept. */
  errors?: AbiError[];
}

function cleanParam(raw: unknown, depth: number): AbiParameter | null {
  if (!raw || typeof raw !== "object" || depth > MAX_DEPTH) return null;
  const p = raw as { name?: unknown; type?: unknown; components?: unknown; internalType?: unknown };
  if (typeof p.type !== "string" || !TYPE.test(p.type)) return null;
  const name = typeof p.name === "string" && (p.name === "" || NAME.test(p.name)) ? p.name : "";
  if (p.type.startsWith("tuple")) {
    if (!Array.isArray(p.components) || p.components.length > MAX_PARAMS) return null;
    const components = p.components.map((c) => cleanParam(c, depth + 1));
    if (components.some((c) => c === null)) return null;
    return { name, type: p.type, components: components as AbiParameter[] };
  }
  return { name, type: p.type };
}

/** Keeps the function entries of an ABI that are well-formed; anything else (events, errors, junk) is dropped. */
export function cleanFunctions(raw: unknown): AbiFunction[] {
  if (!Array.isArray(raw)) return [];
  const out: AbiFunction[] = [];
  for (const entry of raw.slice(0, 2_000) as Record<string, unknown>[]) {
    if (out.length >= MAX_FUNCTIONS) break;
    if (!entry || entry.type !== "function" || typeof entry.name !== "string" || !NAME.test(entry.name)) continue;
    const mutability = entry.stateMutability;
    if (mutability !== "view" && mutability !== "pure" && mutability !== "nonpayable" && mutability !== "payable")
      continue;
    const inputs = Array.isArray(entry.inputs) ? entry.inputs : [];
    const outputs = Array.isArray(entry.outputs) ? entry.outputs : [];
    if (inputs.length > MAX_PARAMS || outputs.length > MAX_PARAMS) continue;
    const ins = inputs.map((p) => cleanParam(p, 0));
    const outs = outputs.map((p) => cleanParam(p, 0));
    if (ins.some((p) => !p) || outs.some((p) => !p)) continue;
    out.push({
      type: "function",
      name: entry.name,
      stateMutability: mutability,
      inputs: ins as AbiParameter[],
      outputs: outs as AbiParameter[],
    });
  }
  return out;
}

/** Keeps the event entries of an ABI that are well-formed (at most MAX_EVENTS); anything else is dropped. */
export function cleanEvents(raw: unknown): AbiEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: AbiEvent[] = [];
  for (const entry of raw.slice(0, 2_000) as Record<string, unknown>[]) {
    if (out.length >= MAX_EVENTS) break;
    if (!entry || entry.type !== "event" || typeof entry.name !== "string" || !NAME.test(entry.name)) continue;
    const inputs = Array.isArray(entry.inputs) ? entry.inputs : [];
    if (inputs.length > MAX_PARAMS) continue;
    const params = inputs.map((p) => {
      const clean = cleanParam(p, 0);
      return clean ? { ...clean, indexed: (p as { indexed?: unknown })?.indexed === true } : null;
    });
    if (params.some((p) => !p)) continue;
    // At most 3 indexed inputs (4 with an anonymous event): anything else can't be a real event.
    const indexed = params.filter((p) => p!.indexed).length;
    const anonymous = entry.anonymous === true;
    if (indexed > (anonymous ? 4 : 3)) continue;
    out.push({ type: "event", name: entry.name, anonymous, inputs: params as AbiEvent["inputs"] });
  }
  return out;
}

/** Keeps the custom error entries of an ABI that are well-formed (at most MAX_ERRORS); anything else is dropped. */
export function cleanErrors(raw: unknown): AbiError[] {
  if (!Array.isArray(raw)) return [];
  const out: AbiError[] = [];
  for (const entry of raw.slice(0, 2_000) as Record<string, unknown>[]) {
    if (out.length >= MAX_ERRORS) break;
    if (!entry || entry.type !== "error" || typeof entry.name !== "string" || !NAME.test(entry.name)) continue;
    const inputs = Array.isArray(entry.inputs) ? entry.inputs : [];
    if (inputs.length > MAX_PARAMS) continue;
    const params = inputs.map((p) => cleanParam(p, 0));
    if (params.some((p) => !p)) continue;
    out.push({ type: "error", name: entry.name, inputs: params as AbiParameter[] });
  }
  return out;
}

/** Merges custom errors of several ABIs (one entry per signature, first wins). */
export function mergeErrors(...lists: (AbiError[] | undefined)[]): AbiError[] {
  const seen = new Set<string>();
  const out: AbiError[] = [];
  for (const error of lists.flatMap((l) => l ?? [])) {
    const signature = `${error.name}(${error.inputs.map((p: AbiParameter) => typeText(p as AbiParameter)).join(",")})`;
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push(error);
  }
  return out.slice(0, MAX_ERRORS);
}

/** "Transfer(address,address,uint256)": the canonical signature an event's topic is made from. */
export function eventSignatureOf(event: AbiEvent): string {
  return `${event.name}(${event.inputs.map((p) => typeText(p as AbiParameter)).join(",")})`;
}

/** Merges events of several ABIs (one entry per signature, first wins). */
export function mergeEvents(...lists: (AbiEvent[] | undefined)[]): AbiEvent[] {
  const seen = new Set<string>();
  const out: AbiEvent[] = [];
  for (const event of lists.flatMap((l) => l ?? [])) {
    const signature = eventSignatureOf(event);
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push(event);
  }
  return out.slice(0, MAX_EVENTS);
}

function typeText(p: AbiParameter): string {
  if (!p.type.startsWith("tuple")) return p.type;
  const components = (p as { components: readonly AbiParameter[] }).components;
  return `(${components.map(typeText).join(",")})${p.type.slice(5)}`;
}

/** "balanceOf(address)": the canonical signature the selector is made from. */
export function signatureOf(fn: AbiFunction): string {
  return `${fn.name}(${fn.inputs.map(typeText).join(",")})`;
}

export function selectorOf(fn: AbiFunction): string {
  return toFunctionSelector(signatureOf(fn));
}

export const isRead = (fn: AbiFunction) => fn.stateMutability === "view" || fn.stateMutability === "pure";

/** Merges a proxy's own functions with its implementation's (implementation first; one entry per selector). */
export function mergeFunctions(...lists: AbiFunction[][]): AbiFunction[] {
  const seen = new Set<string>();
  const out: AbiFunction[] = [];
  for (const fn of lists.flat()) {
    const signature = signatureOf(fn);
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push(fn);
  }
  return out;
}

// ---- Values ---------------------------------------------------------------------------------------------------

export type AbiValue =
  | { kind: "address"; value: string }
  | { kind: "number"; value: string }
  | { kind: "bool"; value: boolean }
  | { kind: "bytes"; value: string }
  | { kind: "string"; value: string }
  | { kind: "list"; items: AbiValue[] }
  | { kind: "tuple"; fields: AbiField[] };

export interface AbiField {
  name: string;
  type: string;
  value: AbiValue;
}

const MAX_STRING = 2_000;

/** A decoded value in a JSON-safe, display-ready shape (numbers as exact decimal text). */
export function toAbiValue(param: AbiParameter, raw: unknown): AbiValue {
  const array = /^(.*)\[\d*\]$/.exec(param.type);
  if (array) {
    const item = { ...param, type: array[1]! } as AbiParameter;
    return { kind: "list", items: (Array.isArray(raw) ? raw : []).slice(0, 500).map((r) => toAbiValue(item, r)) };
  }
  if (param.type === "tuple") {
    const components = (param as { components: readonly AbiParameter[] }).components;
    const values = Array.isArray(raw) ? raw : components.map((c) => (raw as Record<string, unknown>)?.[c.name ?? ""]);
    return { kind: "tuple", fields: components.map((c, i) => field(c, i, values[i])) };
  }
  if (param.type === "address") return { kind: "address", value: getAddress(String(raw)) };
  if (param.type === "bool") return { kind: "bool", value: Boolean(raw) };
  if (param.type.startsWith("uint") || param.type.startsWith("int"))
    return { kind: "number", value: (raw as bigint | number).toString() };
  if (param.type === "string") {
    const text = String(raw);
    return { kind: "string", value: text.length > MAX_STRING ? `${text.slice(0, MAX_STRING)}…` : text };
  }
  return { kind: "bytes", value: String(raw) };
}

function field(param: AbiParameter, index: number, raw: unknown): AbiField {
  return { name: param.name || `arg${index}`, type: typeText(param), value: toAbiValue(param, raw) };
}

/**
 * Outputs of a read call as named fields. An unnamed output is called after the function when it is the only one
 * (`owner()` → "owner"), else after its type and position ("uint256_1").
 */
export function outputFields(fn: AbiFunction, result: unknown): AbiField[] {
  const values = fn.outputs.length === 1 ? [result] : Array.isArray(result) ? result : [];
  return fn.outputs.map((p, i) => {
    const out = field(p, i, values[i]);
    if (p.name) return out;
    return { ...out, name: fn.outputs.length === 1 ? fn.name : `${p.type.replace(/\[.*$/, "")}_${i}` };
  });
}

/** One answer of the Contract Reader's read API. */
export type ReadAnswer =
  | { signature: string; ok: true; fields: AbiField[] }
  | { signature: string; ok: false; error: "unknown-function" | "not-read" | "bad-args" | "reverted" };

// ---- Calldata decoding (F-024) --------------------------------------------------------------------------------

export type AbiDecodeResult =
  | { status: "decoded"; selector: string; signature: string; name: string; params: AbiField[] }
  /** The selector isn't one of this contract's functions. */
  | { status: "no-match"; selector: string }
  /** A function matched the selector, but the data doesn't fit its parameters. */
  | { status: "mismatch"; selector: string; signature: string };

/** Decodes call data (0x + selector + arguments) against a contract's verified functions. */
export function decodeWithAbi(data: string, functions: AbiFunction[]): AbiDecodeResult {
  const hex = data.toLowerCase() as Hex;
  const selector = hex.slice(0, 10);
  const fn = functions.find((f) => selectorOf(f) === selector);
  if (!fn) return { status: "no-match", selector };
  try {
    const { args = [] } = decodeFunctionData({ abi: [fn], data: hex });
    return {
      status: "decoded",
      selector,
      signature: signatureOf(fn),
      name: fn.name,
      params: fn.inputs.map((p, i) => field(p, i, args[i])),
    };
  } catch {
    return { status: "mismatch", selector, signature: signatureOf(fn) };
  }
}

// ---- Inputs (Contract Reader) ---------------------------------------------------------------------------------

export type ArgResult = { ok: true; value: unknown } | { ok: false };

const MAX_ARG = 10_000;

function parseJsonLike(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Reads one typed input from text: decimal or 0x numbers, addresses (any case), true/false, 0x bytes, plain strings;
 * arrays and tuples as JSON (["0x…", "5"]). Anything out of range or malformed is refused, never guessed.
 */
export function parseArg(param: AbiParameter, input: unknown): ArgResult {
  const array = /^(.*)\[(\d*)\]$/.exec(param.type);
  if (array) {
    const list = typeof input === "string" ? parseJsonLike(input) : input;
    if (!Array.isArray(list) || list.length > 200) return { ok: false };
    if (array[2] && list.length !== Number(array[2])) return { ok: false };
    const item = { ...param, type: array[1]! } as AbiParameter;
    const items = list.map((v) => parseArg(item, v));
    return items.every((r) => r.ok)
      ? { ok: true, value: items.map((r) => (r as { value: unknown }).value) }
      : { ok: false };
  }
  if (param.type === "tuple") {
    const list = typeof input === "string" ? parseJsonLike(input) : input;
    const components = (param as { components: readonly AbiParameter[] }).components;
    if (!Array.isArray(list) || list.length !== components.length) return { ok: false };
    const items = components.map((c, i) => parseArg(c, list[i]));
    return items.every((r) => r.ok)
      ? { ok: true, value: items.map((r) => (r as { value: unknown }).value) }
      : { ok: false };
  }
  if (typeof input === "boolean" && param.type === "bool") return { ok: true, value: input };
  const text = typeof input === "number" ? String(input) : typeof input === "string" ? input.trim() : null;
  if (text === null || text.length > MAX_ARG) return { ok: false };
  if (param.type === "address") {
    if (!isAddress(text, { strict: false })) return { ok: false };
    // A mixed-case address must match its checksum.
    if (text !== text.toLowerCase() && text.slice(2) !== text.slice(2).toUpperCase() && !isAddress(text))
      return { ok: false };
    return { ok: true, value: getAddress(text.toLowerCase()) };
  }
  if (param.type === "bool") {
    if (text === "true" || text === "1") return { ok: true, value: true };
    if (text === "false" || text === "0") return { ok: true, value: false };
    return { ok: false };
  }
  const int = /^(u?)int(\d*)$/.exec(param.type);
  if (int) {
    if (!/^-?(?:\d+|0x[0-9a-fA-F]+)$/.test(text)) return { ok: false };
    let value: bigint;
    try {
      value = text.startsWith("-") ? -BigInt(text.slice(1)) : BigInt(text);
    } catch {
      return { ok: false };
    }
    const bits = BigInt(int[2] || 256);
    const [min, max] = int[1] ? [0n, (1n << bits) - 1n] : [-(1n << (bits - 1n)), (1n << (bits - 1n)) - 1n];
    return value >= min && value <= max ? { ok: true, value } : { ok: false };
  }
  const bytes = /^bytes(\d*)$/.exec(param.type);
  if (bytes) {
    if (!/^0x(?:[0-9a-fA-F]{2})*$/.test(text)) return { ok: false };
    if (bytes[1] && (text.length - 2) / 2 !== Number(bytes[1])) return { ok: false };
    return { ok: true, value: text.toLowerCase() };
  }
  if (param.type === "string") return { ok: true, value: typeof input === "string" ? input : text };
  return { ok: false };
}

/** Largest ABI a person may paste (characters). */
export const MAX_PASTED_ABI = 500_000;

/**
 * "Paste an ABI yourself": JSON text → the ABI's functions and events, checked like a verified one. Accepts a plain ABI
 * array or an object with an `abi` field (Hardhat/Foundry artifacts). Runs in the browser; nothing is sent anywhere.
 */
export function parsePastedAbi(
  text: string,
): { ok: true; abi: ContractAbi } | { ok: false; reason: "size" | "json" | "empty" } {
  if (text.length > MAX_PASTED_ABI) return { ok: false, reason: "size" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return { ok: false, reason: "json" };
  }
  const list =
    parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as { abi?: unknown }).abi)
      ? (parsed as { abi: unknown[] }).abi
      : parsed;
  const functions = cleanFunctions(list);
  const events = cleanEvents(list);
  if (functions.length === 0 && events.length === 0) return { ok: false, reason: "empty" };
  return { ok: true, abi: { name: "", functions, events, errors: cleanErrors(list) } };
}
