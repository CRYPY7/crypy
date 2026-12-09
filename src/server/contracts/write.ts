import "server-only";
import { type AbiFunction, type Hex, encodeFunctionData, getAddress, zeroAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { type AbiError, isRead, signatureOf } from "@/lib/contracts/abi";
import { type DecodedRevert, decodeRevert, isAccessRevert, isWrite } from "@/lib/contracts/write";
import type { SecurityReport } from "@/lib/security/types";
import type { TxPreview } from "@/lib/tx-preview/interpret";
import { getEvmClient } from "@/server/chains/evm/providers";
import { accessOf, functionTexts, stripSolidity } from "@/server/chains/evm/security/source";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { contractSources } from "@/server/contracts/abi";
import { contractCreated } from "@/server/contracts/created";
import { readSavedOne } from "@/server/saved/store";
import { addressFlags } from "@/server/security/lists";
import { previewTransaction } from "@/server/tx-preview/service";

/**
 * Contract Reader, Write tab (step 3), server side. Nothing here signs or sends: it reads who may call each function and
 * tests a transaction from the person's address with eth_call / eth_simulateV1 through the metered provider
 * rotation (getEvmClient; eth_simulateV1 on the free public nodes). The browser then sends exactly the tested transaction from the person's own wallet.
 */

export type FunctionGate = "open" | "owner-only" | "role-missing" | "unknown";

export interface WriteAccess {
  owner: string | null;
  /** The connected wallet is the contract's owner(). */
  isOwner: boolean;
  /** Per signature: why a function can't be used by this wallet ("open" = nothing found against it). */
  gates: Record<string, FunctionGate>;
}

/** Test calls for writes without inputs: fewer for a pasted ABI, which anyone can make up. */
const MAX_PROBES = 20;
const MAX_PROBES_PASTED = 8;
const MAX_ROLE_CHECKS = 10;
const supplyAbi = [
  {
    type: "function",
    name: "totalSupply",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
const ownerAbi = [
  { type: "function", name: "owner", stateMutability: "view", inputs: [], outputs: [{ name: "", type: "address" }] },
] as const;
const hasRoleAbi = [
  {
    type: "function",
    name: "hasRole",
    stateMutability: "view",
    inputs: [
      { name: "role", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

/** Revert data carried by a viem error (the node's `data` field, wherever in the chain of causes it is). */
export function revertDataOf(error: unknown): string | null {
  let e = error as { data?: unknown; cause?: unknown; details?: unknown } | null;
  for (let i = 0; e && i < 8; i++) {
    if (typeof e.data === "string" && /^0x[0-9a-fA-F]*$/.test(e.data)) return e.data;
    if (e.data && typeof e.data === "object" && typeof (e.data as { data?: unknown }).data === "string")
      return (e.data as { data: string }).data;
    e = e.cause as typeof e;
  }
  return null;
}

function shortMessage(error: unknown): string | null {
  const e = error as { shortMessage?: unknown; message?: unknown } | null;
  const text = typeof e?.shortMessage === "string" ? e.shortMessage : typeof e?.message === "string" ? e.message : "";
  return text ? sanitizeTokenText(text, 300) || null : null;
}

/**
 * Who may call each write function, for `wallet`:
 *  - verified source: the function's access check (owner / role), compared with owner() and hasRole(ROLE, wallet)
 *    when the role is a public constant;
 *  - every write without inputs: an eth_call from the wallet; a revert that says "not the owner / not allowed" gates it.
 * Unknown stays "unknown" (the test before sending still decides).
 */
export async function writeAccess(
  chain: ChainConfig,
  address: string,
  wallet: string,
  functions: AbiFunction[],
  errors: AbiError[],
  options: { sourceFrom: string | null },
): Promise<WriteAccess> {
  const client = getEvmClient(chain);
  const to = getAddress(address);
  const account = getAddress(wallet);
  const writes = functions.filter(isWrite);
  const gates: Record<string, FunctionGate> = {};
  for (const fn of writes) gates[signatureOf(fn)] = "unknown";

  const hasOwner = functions.some((f) => f.name === "owner" && f.inputs.length === 0 && isRead(f));
  const owner = hasOwner
    ? await client
        .readContract({ address: to, abi: ownerAbi, functionName: "owner" })
        .then((o) => getAddress(o))
        .catch(() => null)
    : null;
  const isOwner = owner !== null && owner !== zeroAddress && owner === account;

  if (options.sourceFrom) {
    const sources = await contractSources(chain, options.sourceFrom).catch(() => null);
    if (sources?.files.length) {
      const code = stripSolidity(sources.files.map((f) => f.content).join("\n"));
      const roleChecks = new Map<string, Promise<boolean | null>>();
      const hasRole = functions.some((f) => f.name === "hasRole" && f.inputs.length === 2);
      for (const fn of writes) {
        const texts = functionTexts(code, fn.name).filter((t) => t.body !== null);
        if (texts.length === 0) continue;
        const access = texts.map(accessOf);
        // Overloads with different checks: leave it to the test.
        const kind = access.every((a) => a === access[0]) ? access[0]! : "unknown";
        const signature = signatureOf(fn);
        if (kind === "open") gates[signature] = "open";
        else if (kind === "owner" && owner !== null) gates[signature] = isOwner ? "open" : "owner-only";
        else if (kind === "role" && hasRole) {
          const name = /\bonlyRole\s*\(\s*([A-Za-z_]\w*)\s*\)/.exec(texts.map((t) => t.header).join(" "))?.[1];
          const getter = name && functions.find((f) => f.name === name && f.inputs.length === 0 && isRead(f));
          if (!name || !getter || roleChecks.size >= MAX_ROLE_CHECKS) continue;
          if (!roleChecks.has(name))
            roleChecks.set(
              name,
              client
                .readContract({ address: to, abi: [getter], functionName: name })
                .then((role) =>
                  client.readContract({
                    address: to,
                    abi: hasRoleAbi,
                    functionName: "hasRole",
                    args: [role as Hex, account],
                  }),
                )
                .catch(() => null),
            );
          const held = await roleChecks.get(name)!;
          if (held !== null) gates[signature] = held ? "open" : "role-missing";
        }
      }
    }
  }

  // Writes without inputs: ask the chain directly (a read-only eth_call from the wallet).
  const probes = writes
    .filter((f) => f.inputs.length === 0 && gates[signatureOf(f)] === "unknown")
    .slice(0, options.sourceFrom === null ? MAX_PROBES_PASTED : MAX_PROBES);
  await Promise.all(
    probes.map(async (fn) => {
      const data = encodeFunctionData({ abi: [fn], functionName: fn.name });
      try {
        await client.call({ account, to, data });
        gates[signatureOf(fn)] = "open";
      } catch (error) {
        const revert = decodeRevert(revertDataOf(error), errors);
        if (isAccessRevert(revert, revert ? null : shortMessage(error))) gates[signatureOf(fn)] = "owner-only";
      }
    }),
  );
  return { owner, isOwner, gates };
}

export interface WriteTest {
  chain: string;
  from: string;
  to: string;
  data: Hex;
  value: string;
  status: "success" | "reverted";
  revert: DecodedRevert | null;
  /** The node's own words when the revert couldn't be decoded. */
  revertText: string | null;
  /** Gas the wallet would need (estimateGas), and the fee at today's gas price in the native coin's smallest unit. */
  gas: string | null;
  fee: string | null;
  /** Balance changes and approvals from eth_simulateV1; null where the chain's nodes can't simulate. */
  preview: Pick<TxPreview, "changes" | "approvals" | "findings"> | null;
  warnings: { unverified: boolean; flagged: boolean; young: boolean };
  /** totalSupply (raw) for approvals, when readable. */
  supply: string | null;
  testedAt: number;
}

const DAY_S = 86_400;

/**
 * Tests a write from `from` on top of the latest block: eth_call (the revert, decoded with the contract's errors),
 * estimateGas and the gas price, and eth_simulateV1 for balance changes. Reads only.
 */
export async function testWrite(
  chain: ChainConfig,
  input: {
    from: string;
    to: string;
    data: Hex;
    value: bigint;
    errors: AbiError[];
    verified: boolean;
    /** An approval: read totalSupply too, so an approval of the whole supply counts as unlimited. */
    readSupply?: boolean;
  },
): Promise<WriteTest> {
  const client = getEvmClient(chain);
  const from = getAddress(input.from);
  const to = getAddress(input.to);
  const tx = { account: from, to, data: input.data, value: input.value };

  let revert: DecodedRevert | null = null;
  let revertText: string | null = null;
  let status: WriteTest["status"] = "success";
  try {
    await client.call(tx);
  } catch (error) {
    status = "reverted";
    revert = decodeRevert(revertDataOf(error), input.errors);
    if (!revert) revertText = shortMessage(error);
  }

  const [gas, price, preview, flags, report, created, supply] = await Promise.all([
    status === "success" ? client.estimateGas(tx).catch(() => null) : Promise.resolve(null),
    client.getGasPrice().catch(() => null),
    status === "success" && chain.capabilities.simulate
      ? previewTransaction(chain, { from, to, value: input.value, data: input.data, gas: null, delegation: false })
          .then((p) => ({ changes: p.changes, approvals: p.approvals, findings: p.findings }))
          .catch(() => null)
      : Promise.resolve(null),
    addressFlags([to]).catch(() => null),
    readSavedOne<SecurityReport>("token-security", to.toLowerCase(), chain.key).catch(() => undefined),
    contractCreated(chain, to).catch(() => null),
    input.readSupply
      ? client.readContract({ address: to, abi: supplyAbi, functionName: "totalSupply" }).catch(() => null)
      : Promise.resolve(null),
  ]);
  const now = Math.floor(Date.now() / 1000);
  return {
    chain: chain.key,
    from,
    to,
    data: input.data,
    value: input.value.toString(),
    status,
    revert,
    revertText,
    gas: gas?.toString() ?? null,
    fee: gas !== null && price !== null ? (gas * price).toString() : null,
    preview,
    warnings: {
      unverified: !input.verified,
      flagged: Boolean(flags && Object.keys(flags.flagged).length > 0) || report?.data?.level === "serious",
      young: created?.time != null && now - created.time < DAY_S,
    },
    supply: supply?.toString() ?? null,
    testedAt: Date.now(),
  };
}
