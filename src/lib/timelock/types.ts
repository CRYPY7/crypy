import { parseAbiItem, toEventSelector } from "viem";

const ev = (signature: string) => toEventSelector(parseAbiItem(signature) as never);

/**
 * Timelock inspector (F-174): operations a timelock contract has scheduled, read from its own events, with each
 * operation's state read from the contract. Two common designs:
 *   - OpenZeppelin TimelockController (getMinDelay; CallScheduled / CallExecuted / Cancelled; getTimestamp(id));
 *   - Compound-style Timelock (delay + GRACE_PERIOD; QueueTransaction / ExecuteTransaction / CancelTransaction;
 *     queuedTransactions(hash)).
 * Only operations scheduled in the last `recentBlocks` blocks are listed. Nothing here judges whether an operation
 * is harmful; sensitive functions get a heuristic mark.
 */
export type TimelockKind = "openzeppelin" | "compound";

export type TimelockStatus = "waiting" | "ready" | "executed" | "cancelled" | "expired" | "unknown";

export interface TimelockOperation {
  /** OZ operation id or Compound transaction hash (bytes32, lower case). */
  id: string;
  target: string;
  /** Native coin sent with the call (wei, decimal string). */
  value: string;
  /** First 4 bytes of the call (lower case), or null when there is no call data. */
  selector: string | null;
  /** Compound only: the function signature text the queuer gave (untrusted; shown as code). */
  signature: string | null;
  /** Unix seconds after which it can run (OZ: from the contract; Compound: the event's eta). */
  readyAt: number | null;
  status: TimelockStatus;
  /** Sensitive function (upgrade, ownership, roles, delay change): heuristic mark. */
  sensitive: boolean;
  scheduledBlock: number;
  scheduledTx: string;
  /** OZ batches: the call's place in the batch. */
  index: number;
}

export interface TimelockInfo {
  chain: string;
  address: string;
  kind: TimelockKind;
  /** Minimum delay in seconds. */
  minDelay: number;
  /** Compound: how long a ready transaction can still run (seconds). */
  gracePeriod: number | null;
  operations: TimelockOperation[];
  /** More operations were found than shown. */
  more: boolean;
  /** Blocks searched (newest first); 0 when no free node served any. */
  recentBlocks: number;
  /** Unix seconds of the first block searched, when read. */
  since: number | null;
  /** Some block ranges couldn't be read. */
  partial: boolean;
  checkedAt: number;
}

export const MAX_OPERATIONS = 20;

export const TIMELOCK_EVENTS = {
  callScheduled: ev(
    "event CallScheduled(bytes32 indexed id, uint256 indexed index, address target, uint256 value, bytes data, bytes32 predecessor, uint256 delay)",
  ),
  callExecuted: ev(
    "event CallExecuted(bytes32 indexed id, uint256 indexed index, address target, uint256 value, bytes data)",
  ),
  cancelled: ev("event Cancelled(bytes32 indexed id)"),
  queueTransaction: ev(
    "event QueueTransaction(bytes32 indexed txHash, address indexed target, uint256 value, string signature, bytes data, uint256 eta)",
  ),
  executeTransaction: ev(
    "event ExecuteTransaction(bytes32 indexed txHash, address indexed target, uint256 value, string signature, bytes data, uint256 eta)",
  ),
  cancelTransaction: ev(
    "event CancelTransaction(bytes32 indexed txHash, address indexed target, uint256 value, string signature, bytes data, uint256 eta)",
  ),
} as const;

/** Functions whose scheduling deserves a look (selectors, lower case). */
export const SENSITIVE_SELECTORS: Record<string, string> = {
  "0x3659cfe6": "upgradeTo(address)",
  "0x4f1ef286": "upgradeToAndCall(address,bytes)",
  "0x99a88ec4": "upgrade(address,address)",
  "0x9623609d": "upgradeAndCall(address,address,bytes)",
  "0xf2fde38b": "transferOwnership(address)",
  "0x8f283970": "changeAdmin(address)",
  "0x2f2ff15d": "grantRole(bytes32,address)",
  "0x64d62353": "updateDelay(uint256)",
  "0xe177246e": "setDelay(uint256)",
  "0x4dd18bf5": "setPendingAdmin(address)",
  "0x40c10f19": "mint(address,uint256)",
  "0x8456cb59": "pause()",
};

export interface RawTimelockLog {
  topics: string[];
  data: string;
  blockNumber: string;
  transactionHash: string;
  logIndex?: string;
}

const HEX32 = /^0x[0-9a-f]{64}$/;

function words(data: string): string[] | null {
  const hex = data.toLowerCase();
  if (!/^0x([0-9a-f]{64})*$/.test(hex)) return null;
  return hex.slice(2).match(/.{64}/g) ?? [];
}

const addr = (w: string | undefined) => (w && /^0{24}/.test(w) ? `0x${w.slice(24)}` : null);
const num = (w: string | undefined) => (w ? BigInt(`0x${w}`) : null);

/** ABI dynamic `bytes`/`string` at a head word's offset; null when malformed or too long. */
function dynamic(ws: string[], head: number, max = 4_096): string | null {
  const off = num(ws[head]);
  if (off === null || off % 32n !== 0n) return null;
  const at = Number(off / 32n);
  const len = num(ws[at]);
  if (len === null || len > BigInt(max)) return null;
  const n = Number(len);
  const body = ws.slice(at + 1, at + 1 + Math.ceil(n / 32)).join("");
  if (body.length < n * 2) return null;
  return `0x${body.slice(0, n * 2)}`;
}

function utf8(hex: string): string | null {
  try {
    const bytes = new Uint8Array((hex.slice(2).match(/.{2}/g) ?? []).map((b) => parseInt(b, 16)));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // Function signatures only: name(args), plain ASCII.
    return /^[A-Za-z_$][\w$]*\([\w$,[\]() ]*\)$/.test(text) && text.length <= 200 ? text : null;
  } catch {
    return null;
  }
}

function selectorOf(data: string | null, signature: string | null, sigSelector: string | null): string | null {
  if (signature) return sigSelector;
  return data && data.length >= 10 ? data.slice(0, 10) : null;
}

export interface ScheduledOperation extends Omit<TimelockOperation, "status" | "readyAt"> {
  /** OZ: the delay in the event (seconds); Compound: the eta. */
  delay: number | null;
  eta: number | null;
}

/**
 * The timelock's events → scheduled operations (newest first) and the ids seen executed or cancelled.
 * `selectorFor` turns a Compound signature text into its selector (keccak, passed in to keep this module light).
 */
export function parseTimelockLogs(
  kind: TimelockKind,
  logs: readonly RawTimelockLog[],
  selectorFor: (signature: string) => string,
): { scheduled: ScheduledOperation[]; executed: Set<string>; cancelled: Set<string> } {
  const scheduled: ScheduledOperation[] = [];
  const executed = new Set<string>();
  const cancelled = new Set<string>();
  for (const l of logs) {
    const t0 = l.topics[0]?.toLowerCase();
    const id = l.topics[1]?.toLowerCase();
    if (!t0 || !id || !HEX32.test(id) || !/^0x[0-9a-fA-F]{64}$/.test(l.transactionHash)) continue;
    const block = Number(BigInt(l.blockNumber));
    const tx = l.transactionHash.toLowerCase();
    if (kind === "openzeppelin") {
      if (t0 === TIMELOCK_EVENTS.callExecuted && l.topics.length === 3) executed.add(id);
      else if (t0 === TIMELOCK_EVENTS.cancelled && l.topics.length === 2) cancelled.add(id);
      else if (t0 === TIMELOCK_EVENTS.callScheduled && l.topics.length === 3) {
        const ws = words(l.data);
        const target = addr(ws?.[0]);
        if (!ws || !target || ws.length < 5) continue;
        const data = dynamic(ws, 2);
        const delay = num(ws[4]);
        const selector = selectorOf(data, null, null);
        scheduled.push({
          id,
          index: Number(BigInt(l.topics[2]!)),
          target,
          value: num(ws[1])!.toString(),
          selector,
          signature: null,
          sensitive: selector !== null && selector in SENSITIVE_SELECTORS,
          scheduledBlock: block,
          scheduledTx: tx,
          delay: delay !== null && delay < 2n ** 40n ? Number(delay) : null,
          eta: null,
        });
      }
    } else {
      if (t0 === TIMELOCK_EVENTS.executeTransaction && l.topics.length === 3) executed.add(id);
      else if (t0 === TIMELOCK_EVENTS.cancelTransaction && l.topics.length === 3) cancelled.add(id);
      else if (t0 === TIMELOCK_EVENTS.queueTransaction && l.topics.length === 3) {
        const ws = words(l.data);
        const target = addr(l.topics[2]?.toLowerCase().slice(2));
        if (!ws || !target || ws.length < 4) continue;
        const sigHex = dynamic(ws, 1, 200);
        const signature = sigHex && sigHex !== "0x" ? utf8(sigHex) : null;
        const data = dynamic(ws, 2);
        const eta = num(ws[3]);
        // With a signature text, `data` holds the arguments only; without one, `data` is the full call.
        const hasText = sigHex !== null && sigHex !== "0x";
        const selector = signature
          ? selectorFor(signature).toLowerCase()
          : hasText
            ? null
            : selectorOf(data, null, null);
        scheduled.push({
          id,
          index: 0,
          target,
          value: num(ws[0])!.toString(),
          selector,
          signature,
          sensitive: selector !== null && selector in SENSITIVE_SELECTORS,
          scheduledBlock: block,
          scheduledTx: tx,
          delay: null,
          eta: eta !== null && eta < 2n ** 40n ? Number(eta) : null,
        });
      }
    }
  }
  scheduled.sort((a, b) => b.scheduledBlock - a.scheduledBlock || a.index - b.index);
  return { scheduled, executed, cancelled };
}

/**
 * OZ state from getTimestamp(id): 0 = not scheduled (cancelled), 1 = done, else the time it becomes ready.
 * Compound state from queuedTransactions(hash) and the events seen. `now` in Unix seconds.
 */
export function operationStatus(
  kind: TimelockKind,
  op: ScheduledOperation,
  onChain: bigint | boolean | null,
  seen: { executed: Set<string>; cancelled: Set<string> },
  now: number,
  gracePeriod: number | null,
): { status: TimelockStatus; readyAt: number | null } {
  if (kind === "openzeppelin") {
    if (typeof onChain !== "bigint") return { status: "unknown", readyAt: null };
    if (onChain === 0n) return { status: "cancelled", readyAt: null };
    if (onChain === 1n) return { status: "executed", readyAt: null };
    const readyAt = Number(onChain);
    return { status: readyAt > now ? "waiting" : "ready", readyAt };
  }
  const readyAt = op.eta;
  if (onChain === true) {
    if (readyAt === null) return { status: "unknown", readyAt };
    if (readyAt > now) return { status: "waiting", readyAt };
    if (gracePeriod !== null && now > readyAt + gracePeriod) return { status: "expired", readyAt };
    return { status: "ready", readyAt };
  }
  if (onChain === false) {
    if (seen.executed.has(op.id)) return { status: "executed", readyAt };
    if (seen.cancelled.has(op.id)) return { status: "cancelled", readyAt };
    return { status: "unknown", readyAt };
  }
  return { status: "unknown", readyAt };
}
