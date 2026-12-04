/**
 * Batch transactions (F-033): the calls inside Multicall / Multicall3, `multicall(bytes[])`, Universal Router
 * `execute` and Safe `execTransaction` (MultiSend included), decoded from the full call data. Pure (no network) and
 * unit-tested on real mainnet transactions. Each inner call is decoded against CRYPY's known-function list; the server
 * then tries the target's verified ABI for the ones still unknown. Risky inner calls are flagged, never hidden.
 * Nothing here is guessed: a command or function we don't know stays unnamed.
 */
import { type AbiFunction, type Hex, decodeAbiParameters, decodeFunctionData, getAddress, parseAbiItem } from "viem";
import { protocolContract } from "@/config/protocols";
import { knownContract } from "@/config/known-contracts";
import type { TxBatch, TxBatchCall, TxBatchFormat, TxBatchRisk } from "@/lib/chains/types";
import {
  type DecodeResult,
  type DecodedParam,
  type DecodedValue,
  decodeCallData,
} from "@/modules/tools/tx-decoder/decode";

/** Calls listed per transaction; the count says how many there were in total. */
export const MAX_BATCH_CALLS = 50;

const fn = (signature: string) => parseAbiItem(signature) as AbiFunction;

const MULTICALL3 = {
  aggregate: fn("function aggregate((address target, bytes callData)[] calls)"),
  tryAggregate: fn("function tryAggregate(bool requireSuccess, (address target, bytes callData)[] calls)"),
  blockAndAggregate: fn("function blockAndAggregate((address target, bytes callData)[] calls)"),
  tryBlockAndAggregate: fn(
    "function tryBlockAndAggregate(bool requireSuccess, (address target, bytes callData)[] calls)",
  ),
  aggregate3: fn("function aggregate3((address target, bool allowFailure, bytes callData)[] calls)"),
  aggregate3Value: fn(
    "function aggregate3Value((address target, bool allowFailure, uint256 value, bytes callData)[] calls)",
  ),
};
const MULTICALL = [
  fn("function multicall(bytes[] data)"),
  fn("function multicall(uint256 deadline, bytes[] data)"),
  fn("function multicall(bytes32 previousBlockhash, bytes[] data)"),
];
const ROUTER_EXECUTE = [
  fn("function execute(bytes commands, bytes[] inputs, uint256 deadline)"),
  fn("function execute(bytes commands, bytes[] inputs)"),
];
const SAFE_EXEC = fn(
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures)",
);
const MULTISEND = fn("function multiSend(bytes transactions)");

const MULTICALL3_SELECTORS = new Set([
  "0x252dba42",
  "0xbce38bd7",
  "0xc3077fa9",
  "0x399542e9",
  "0x82ad56cb",
  "0x174dea71",
]);
const MULTICALL_SELECTORS = new Set(["0xac9650d8", "0x5ae401dc", "0x1f0464d1"]);
const EXECUTE_SELECTORS = new Set(["0x3593564c", "0x24856bc3"]);
const SAFE_EXEC_SELECTOR = "0x6a761202";
const MULTISEND_SELECTOR = "0x8d80ff0a";

// ---------- Universal Router commands ----------

/** Commands shared by Uniswap's Universal Routers and their PancakeSwap fork (command byte & 0x3f). */
const COMMON_COMMANDS: Record<number, string> = {
  0x00: "V3_SWAP_EXACT_IN",
  0x01: "V3_SWAP_EXACT_OUT",
  0x02: "PERMIT2_TRANSFER_FROM",
  0x03: "PERMIT2_PERMIT_BATCH",
  0x04: "SWEEP",
  0x05: "TRANSFER",
  0x06: "PAY_PORTION",
  0x08: "V2_SWAP_EXACT_IN",
  0x09: "V2_SWAP_EXACT_OUT",
  0x0a: "PERMIT2_PERMIT",
  0x0b: "WRAP_ETH",
  0x0c: "UNWRAP_WETH",
  0x0d: "PERMIT2_TRANSFER_FROM_BATCH",
  0x0e: "BALANCE_CHECK_ERC20",
};
/** Uniswap's v4 Universal Router (Commands.sol of universal-router v2). */
const V4_COMMANDS: Record<number, string> = {
  0x10: "V4_SWAP",
  0x11: "V3_POSITION_MANAGER_PERMIT",
  0x12: "V3_POSITION_MANAGER_CALL",
  0x13: "V4_INITIALIZE_POOL",
  0x14: "V4_POSITION_MANAGER_CALL",
  0x21: "EXECUTE_SUB_PLAN",
};
/** Uniswap's first Universal Router (Commands.sol of universal-router v1). */
const V1_COMMANDS: Record<number, string> = {
  0x10: "SEAPORT_V1_5",
  0x11: "LOOKS_RARE_V2",
  0x12: "NFTX",
  0x13: "CRYPTOPUNKS",
  0x15: "OWNER_CHECK_721",
  0x16: "OWNER_CHECK_1155",
  0x17: "SWEEP_ERC721",
  0x18: "X2Y2_721",
  0x19: "SUDOSWAP",
  0x1a: "NFT20",
  0x1b: "X2Y2_1155",
  0x1c: "FOUNDATION",
  0x1d: "SWEEP_ERC1155",
  0x1e: "ELEMENT_MARKET",
  0x20: "SEAPORT_V1_4",
  0x21: "EXECUTE_SUB_PLAN",
  0x22: "APPROVE_ERC20",
};

const p = (type: string, name: string) => ({ type, name });
const PERMIT_DETAILS = {
  type: "tuple",
  name: "details",
  components: [p("address", "token"), p("uint160", "amount"), p("uint48", "expiration"), p("uint48", "nonce")],
};
/** Inputs of the commands we read (ABI-encoded per command). */
const COMMAND_INPUTS: Record<string, readonly { type: string; name: string; components?: unknown[] }[]> = {
  V3_SWAP_EXACT_IN: [
    p("address", "recipient"),
    p("uint256", "amountIn"),
    p("uint256", "amountOutMin"),
    p("bytes", "path"),
    p("bool", "payerIsUser"),
  ],
  V3_SWAP_EXACT_OUT: [
    p("address", "recipient"),
    p("uint256", "amountOut"),
    p("uint256", "amountInMax"),
    p("bytes", "path"),
    p("bool", "payerIsUser"),
  ],
  V2_SWAP_EXACT_IN: [
    p("address", "recipient"),
    p("uint256", "amountIn"),
    p("uint256", "amountOutMin"),
    p("address[]", "path"),
    p("bool", "payerIsUser"),
  ],
  V2_SWAP_EXACT_OUT: [
    p("address", "recipient"),
    p("uint256", "amountOut"),
    p("uint256", "amountInMax"),
    p("address[]", "path"),
    p("bool", "payerIsUser"),
  ],
  PERMIT2_TRANSFER_FROM: [p("address", "token"), p("address", "recipient"), p("uint256", "amount")],
  SWEEP: [p("address", "token"), p("address", "recipient"), p("uint256", "amountMin")],
  TRANSFER: [p("address", "token"), p("address", "recipient"), p("uint256", "value")],
  PAY_PORTION: [p("address", "token"), p("address", "recipient"), p("uint256", "bips")],
  WRAP_ETH: [p("address", "recipient"), p("uint256", "amountMin")],
  UNWRAP_WETH: [p("address", "recipient"), p("uint256", "amountMin")],
  BALANCE_CHECK_ERC20: [p("address", "owner"), p("address", "token"), p("uint256", "minBalance")],
  PERMIT2_PERMIT: [
    {
      type: "tuple",
      name: "permit",
      components: [PERMIT_DETAILS, p("address", "spender"), p("uint256", "sigDeadline")],
    },
    p("bytes", "signature"),
  ],
  PERMIT2_PERMIT_BATCH: [
    {
      type: "tuple",
      name: "permit",
      components: [{ ...PERMIT_DETAILS, type: "tuple[]" }, p("address", "spender"), p("uint256", "sigDeadline")],
    },
    p("bytes", "signature"),
  ],
};

const UINT160_HALF = 1n << 159n;

/** A Uniswap v3 path: token (20 bytes), then fee (3 bytes) + token (20 bytes) for each hop. Tokens only. */
function v3PathTokens(path: string): string[] | null {
  const hex = path.slice(2);
  if (hex.length < 40 || (hex.length - 40) % 46 !== 0) return null;
  const tokens: string[] = [];
  for (let i = 0; i < hex.length; i += 46) tokens.push(getAddress(`0x${hex.slice(i, i + 40)}`));
  return tokens;
}

function address(value: unknown): DecodedValue {
  return { kind: "address", value: getAddress(String(value)) };
}

function number(value: unknown, name: string): DecodedValue {
  const text = (value as bigint).toString();
  if (name === "expiration" || name === "sigDeadline") {
    const seconds = BigInt(text);
    if (seconds >= 1_000_000_000n && seconds < 10_000_000_000n)
      return { kind: "number", value: text, time: new Date(Number(seconds) * 1000).toISOString() };
  }
  return { kind: "number", value: text };
}

/** Reads one Universal Router command's inputs; null when it isn't one we read or doesn't decode. */
function commandInputs(name: string, input: Hex): { params: DecodedParam[]; risks: TxBatchRisk[] } | null {
  const shape = COMMAND_INPUTS[name];
  if (!shape) return null;
  try {
    const values = decodeAbiParameters(shape as never, input) as readonly unknown[];
    if (name === "PERMIT2_PERMIT" || name === "PERMIT2_PERMIT_BATCH") {
      const permit = values[0] as { details: unknown; spender: string };
      const list = (Array.isArray(permit.details) ? permit.details : [permit.details]) as {
        token: string;
        amount: bigint;
        expiration: number;
      }[];
      const unlimited = list.some((d) => BigInt(d.amount) >= UINT160_HALF);
      const params: DecodedParam[] = [
        { name: "spender", type: "address", value: address(permit.spender) },
        ...list.slice(0, 10).flatMap((d): DecodedParam[] => [
          { name: "token", type: "address", value: address(d.token) },
          {
            name: "amount",
            type: "uint160",
            value: {
              ...(number(BigInt(d.amount), "amount") as { kind: "number"; value: string }),
              unlimited: BigInt(d.amount) >= UINT160_HALF,
            },
          },
          { name: "expiration", type: "uint48", value: number(BigInt(d.expiration), "expiration") },
        ]),
      ];
      return { params, risks: unlimited ? ["permit2", "unlimited-approval"] : ["permit2"] };
    }
    const params = shape.map((s, i): DecodedParam => {
      const raw = values[i];
      if (s.name === "path" && s.type === "bytes") {
        const tokens = v3PathTokens(raw as string);
        return tokens
          ? { name: "path", type: "address[]", value: { kind: "list", items: tokens.map(address) } }
          : { name: "path", type: "bytes", value: { kind: "bytes", value: raw as string } };
      }
      if (s.type === "address[]")
        return { name: s.name, type: s.type, value: { kind: "list", items: (raw as string[]).map(address) } };
      if (s.type === "address") return { name: s.name, type: s.type, value: address(raw) };
      if (s.type === "bool") return { name: s.name, type: s.type, value: { kind: "bool", value: Boolean(raw) } };
      if (s.type === "bytes") return { name: s.name, type: s.type, value: { kind: "bytes", value: raw as string } };
      return { name: s.name, type: s.type, value: number(raw, s.name) };
    });
    return { params, risks: [] };
  } catch {
    return null;
  }
}

function commandName(chain: string, router: string | null, code: number): string | null {
  const known = knownContract(chain, router);
  if (!known || known.kind !== "router" || !/Universal Router/.test(known.name)) return null;
  if (COMMON_COMMANDS[code]) return COMMON_COMMANDS[code]!;
  if (!/^Uniswap /.test(known.name)) return null;
  return (/\(v4\)/.test(known.name) ? V4_COMMANDS : V1_COMMANDS)[code] ?? null;
}

// ---------- risks ----------

function collectRisks(result: DecodeResult | null, out: Set<TxBatchRisk>, depth = 0) {
  if (!result || result.status !== "decoded" || depth > 3) return;
  for (const warning of result.warnings) {
    if (warning === "unlimited-approval") out.add("unlimited-approval");
    else if (warning === "approval") out.add("approval");
    else if (warning === "approval-for-all") out.add("approval-for-all");
    else if (warning === "ownership-transfer" || warning === "ownership-renounce") out.add("ownership");
  }
  if (result.key === "permit") out.add("permit");
  if (result.key === "permit2-approve") out.add("permit2");
  const walk = (value: DecodedValue) => {
    if (value.kind === "call") collectRisks(value.result, out, depth + 1);
    else if (value.kind === "list") value.items.forEach(walk);
  };
  for (const param of result.params) walk(param.value);
}

function contractCall(
  index: number,
  target: string,
  data: string,
  extra: Partial<Pick<TxBatchCall, "value" | "allowFailure" | "delegate">> & { multisendOk?: boolean; chain: string },
): TxBatchCall {
  const call = data.length > 2 ? decodeCallData(data, 1) : null;
  const risks = new Set<TxBatchRisk>();
  collectRisks(call, risks);
  const delegate = extra.delegate ?? false;
  if (delegate && !(extra.multisendOk && protocolContract(extra.chain, target)?.multisend)) risks.add("delegatecall");
  return {
    index,
    target: getAddress(target),
    value: extra.value ?? "0",
    allowFailure: extra.allowFailure ?? null,
    delegate,
    command: null,
    call,
    inputs: null,
    abi: null,
    risks: [...risks],
    dataBytes: Math.max(0, (data.length - 2) / 2),
  };
}

/** MultiSend's packed list: operation (1 byte), to (20), value (32), data length (32), data. */
function unpackMultiSend(packed: string, chain: string): { calls: TxBatchCall[]; total: number } | null {
  const hex = packed.slice(2);
  const calls: TxBatchCall[] = [];
  let at = 0;
  let total = 0;
  while (at < hex.length) {
    if (at + 170 > hex.length) return null;
    const operation = parseInt(hex.slice(at, at + 2), 16);
    const to = `0x${hex.slice(at + 2, at + 42)}`;
    const value = BigInt(`0x${hex.slice(at + 42, at + 106)}`);
    const length = Number(BigInt(`0x${hex.slice(at + 106, at + 170)}`));
    const end = at + 170 + length * 2;
    if (operation > 1 || end > hex.length) return null;
    if (calls.length < MAX_BATCH_CALLS)
      calls.push(
        contractCall(total, to, `0x${hex.slice(at + 170, end)}`, {
          value: value.toString(),
          delegate: operation === 1,
          chain,
        }),
      );
    total++;
    at = end;
  }
  return total > 0 ? { calls, total } : null;
}

function result(format: TxBatchFormat, calls: TxBatchCall[], total: number, wallet: string | null = null): TxBatch {
  return { format, wallet, calls, total, truncated: total > calls.length };
}

/**
 * The calls inside a batch transaction, or null when the call data isn't one of the batch formats we read (or
 * doesn't decode as one). `to` is the called contract; `chain` names known routers' command sets.
 */
export function decodeBatch(chain: string, to: string | null, input: string): TxBatch | null {
  if (!to || !/^0x[0-9a-fA-F]{8,}$/.test(input)) return null;
  const data = input.toLowerCase() as Hex;
  const selector = data.slice(0, 10);
  try {
    if (MULTICALL3_SELECTORS.has(selector)) {
      const { functionName, args = [] } = decodeFunctionData({ abi: Object.values(MULTICALL3), data });
      const requireSuccess = functionName.startsWith("try") ? (args[0] as boolean) : true;
      const list = (functionName.startsWith("try") ? args[1] : args[0]) as {
        target: string;
        callData: string;
        allowFailure?: boolean;
        value?: bigint;
      }[];
      const calls = list.slice(0, MAX_BATCH_CALLS).map((c, i) =>
        contractCall(i, c.target, c.callData, {
          value: (c.value ?? 0n).toString(),
          allowFailure: c.allowFailure ?? !requireSuccess,
          chain,
        }),
      );
      return result("multicall3", calls, list.length);
    }
    if (MULTICALL_SELECTORS.has(selector)) {
      const { args = [] } = decodeFunctionData({ abi: MULTICALL, data });
      const list = args[args.length - 1] as string[];
      const calls = list.slice(0, MAX_BATCH_CALLS).map((c, i) => contractCall(i, to, c, { chain }));
      return result("multicall", calls, list.length);
    }
    if (EXECUTE_SELECTORS.has(selector)) {
      const { args = [] } = decodeFunctionData({ abi: ROUTER_EXECUTE, data });
      const commands = (args[0] as string).slice(2);
      const inputs = args[1] as string[];
      const total = commands.length / 2;
      const calls: TxBatchCall[] = [];
      for (let i = 0; i < total && i < MAX_BATCH_CALLS; i++) {
        const byte = parseInt(commands.slice(i * 2, i * 2 + 2), 16);
        const code = byte & 0x3f;
        const name = commandName(chain, to, code);
        const input = (inputs[i] ?? "0x") as Hex;
        const read = name ? commandInputs(name, input) : null;
        calls.push({
          index: i,
          target: null,
          value: "0",
          allowFailure: (byte & 0x80) !== 0,
          delegate: false,
          command: { code, name },
          call: null,
          inputs: read?.params ?? null,
          abi: null,
          risks: read?.risks ?? [],
          dataBytes: Math.max(0, (input.length - 2) / 2),
        });
      }
      return result("universal-router", calls, total);
    }
    if (selector === SAFE_EXEC_SELECTOR) {
      const { args = [] } = decodeFunctionData({ abi: [SAFE_EXEC], data });
      const [target, value, inner, operation] = args as [string, bigint, string, number];
      const wallet = getAddress(to);
      if (inner.slice(0, 10).toLowerCase() === MULTISEND_SELECTOR) {
        const { args: sendArgs = [] } = decodeFunctionData({ abi: [MULTISEND], data: inner as Hex });
        const unpacked = unpackMultiSend(sendArgs[0] as string, chain);
        if (unpacked) {
          const batch = result("safe-multisend", unpacked.calls, unpacked.total, wallet);
          // The Safe runs MultiSend itself as a delegate call; only an unlisted MultiSend is flagged.
          if (operation === 1 && !protocolContract(chain, target)?.multisend)
            batch.calls.forEach((c) => c.risks.includes("delegatecall") || c.risks.push("delegatecall"));
          return batch;
        }
      }
      const call = contractCall(0, target, inner, {
        value: value.toString(),
        delegate: operation === 1,
        multisendOk: true,
        chain,
      });
      return result("safe-call", [call], 1, wallet);
    }
  } catch {
    return null;
  }
  return null;
}

/** Inner calls still unknown after the known-function list, by target (for the verified-ABI lookup). */
export function unknownTargets(batch: TxBatch, limit: number): string[] {
  const targets: string[] = [];
  for (const c of batch.calls) {
    if (!c.target || !c.call || (c.call.status !== "unknown" && c.call.status !== "mismatch")) continue;
    const key = c.target.toLowerCase();
    if (!targets.includes(key) && targets.length < limit) targets.push(key);
  }
  return targets;
}
