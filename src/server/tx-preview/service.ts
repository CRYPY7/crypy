import "server-only";
import { type Hex, getAddress, numberToHex } from "viem";
import type { ChainConfig } from "@/config/chains";
import { knownContract } from "@/config/known-contracts";
import { knownDelegate } from "@/config/known-delegates";
import { decodeWithAbi } from "@/lib/contracts/abi";
import { functionName as knownFunctionName } from "@/lib/tx/interpret";
import {
  type AssetChange,
  type TxPreview,
  findingsFor,
  netChanges,
  revertReason,
  senderApprovals,
  verdictOf,
} from "@/lib/tx-preview/interpret";
import { decodeCallData } from "@/modules/tools/tx-decoder/decode";
import { getOnchainPrices } from "@/server/chains/evm/prices";
import { getEvmClient } from "@/server/chains/evm/providers";
import { wrappedNative } from "@/server/chains/evm/security/dex-registry";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { type RawLog, parseTxLogs } from "@/server/chains/evm/tx-logs";
import { contractAbi } from "@/server/contracts/abi";
import { addressFlags } from "@/server/security/lists";

/**
 * Transaction Preview: simulates a transaction request on top of the latest block with eth_simulateV1
 * (free public nodes support it on every chain with the `simulate` capability; not Avalanche) and reports what the sender would give and get, the
 * permissions it would grant and the contracts involved. Nothing is signed or sent; the request is not stored or
 * logged. Signature checks are skipped (validation: false), so any sender can be previewed.
 */

export interface PreviewInput {
  from: string;
  to: string;
  value: bigint;
  data: Hex;
  gas: bigint | null;
  delegation: boolean;
}

/** One call's result in eth_simulateV1's answer (fields CRYPY reads). */
interface SimulatedCall {
  status?: string;
  gasUsed?: string;
  logs?: (RawLog & { logIndex?: unknown })[];
  error?: { message?: unknown };
}

interface SimulatedBlock {
  number?: string;
  calls?: SimulatedCall[];
}

export class SimulationUnavailable extends Error {}

const MAX_ENRICH = 25;
const ENRICH_MS = 8_000;

function withTimeout<T>(promise: Promise<T>, fallback: T, ms = ENRICH_MS): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

/** Wrapped native token per chain, so wrapping shows as the coin leaving and the wrapped token arriving. */
function wrappedNativeOf(chain: ChainConfig): string | undefined {
  try {
    return wrappedNative(chain.key).address;
  } catch {
    return undefined;
  }
}

function kindOfCode(code: string | undefined | null): "contract" | "wallet" | "delegated" {
  if (!code || code === "0x") return "wallet";
  // EIP-7702: a wallet that delegates to a contract carries 0xef0100 + the delegate's address.
  return code.toLowerCase().startsWith("0xef0100") ? "delegated" : "contract";
}

async function simulate(chain: ChainConfig, input: PreviewInput): Promise<SimulatedBlock> {
  const call: Record<string, string> = {
    from: input.from,
    to: input.to,
    value: numberToHex(input.value),
    data: input.data,
  };
  if (input.gas) call.gas = numberToHex(input.gas);
  const client = getEvmClient(chain);
  let result: unknown;
  try {
    result = await client.request({
      method: "eth_simulateV1" as never,
      params: [{ blockStateCalls: [{ calls: [call] }], traceTransfers: true, validation: false }, "latest"] as never,
    });
  } catch {
    throw new SimulationUnavailable();
  }
  const block = Array.isArray(result) ? (result[0] as SimulatedBlock | undefined) : undefined;
  if (!block?.calls?.[0]) throw new SimulationUnavailable();
  return block;
}

export async function previewTransaction(chain: ChainConfig, input: PreviewInput): Promise<TxPreview> {
  const client = getEvmClient(chain);
  const wrapped = wrappedNativeOf(chain);
  const [block, code] = await Promise.all([
    simulate(chain, input),
    withTimeout(
      client.getCode({ address: input.to as Hex }).then((c) => c ?? "0x"),
      null as string | null,
    ),
  ]);
  const call = block.calls![0]!;
  const status = call.status === "0x1" ? "success" : "reverted";
  const logs: RawLog[] = (call.logs ?? []).map((log, i) => ({
    address: String(log.address ?? ""),
    topics: Array.isArray(log.topics) ? log.topics.map(String) : [],
    data: String(log.data ?? "0x"),
    logIndex: typeof log.logIndex === "string" ? Number.parseInt(log.logIndex, 16) : i,
  }));
  const parsed = parseTxLogs(logs, wrapped);
  const changes = netChanges(parsed.transfers, input.from);
  const approvals = senderApprovals(parsed.approvals, input.from);
  const toKind = code === null ? "contract" : kindOfCode(code);

  const tokens = [
    ...new Set(
      [...changes.filter((c) => c.token !== "native").map((c) => c.token), ...approvals.map((a) => a.token)].map((t) =>
        t.toLowerCase(),
      ),
    ),
  ].slice(0, MAX_ENRICH);
  const spenders = [...new Set(approvals.filter((a) => !a.revoke).map((a) => a.spender.toLowerCase()))].slice(
    0,
    MAX_ENRICH,
  );
  const involved = [
    ...new Set(
      [input.to, ...spenders, ...changes.flatMap((c) => c.counterparties)]
        .map((a) => a.toLowerCase())
        .filter((a) => a !== input.from.toLowerCase()),
    ),
  ].slice(0, 50);
  const known = knownContract(chain.key, input.to);
  const lookAbi = toKind === "contract" && input.data.length > 2;

  const [details, flags, spenderCodes, abi] = await Promise.all([
    withTimeout(evmTokenDetails(client, chain.key, tokens), new Map()),
    withTimeout(addressFlags(involved), null),
    withTimeout(
      Promise.all(spenders.map((s) => client.getCode({ address: s as Hex }).catch(() => null))),
      spenders.map(() => null),
    ),
    lookAbi ? withTimeout(contractAbi(chain, input.to), null) : Promise.resolve(null),
  ]);

  const pricedTokens = changes.filter((c) => c.standard === "erc20" || c.standard === "native");
  const prices = pricedTokens.length
    ? await withTimeout(
        getOnchainPrices(
          client,
          chain,
          pricedTokens
            .filter((c) => c.token !== "native")
            .map((c) => ({ address: c.token, decimals: details.get(c.token.toLowerCase())?.decimals ?? null })),
        ),
        null,
      )
    : null;

  const walletSpenders = new Set(
    spenders.filter((_, i) => spenderCodes[i] !== null && kindOfCode(spenderCodes[i]) === "wallet"),
  );
  const flagged = flags ? Object.keys(flags.flagged) : [];
  const toVerified = abi ? abi.status === "verified" : null;

  const known4 = input.data.length > 2 ? knownFunctionName(decodeCallData(input.data)) : null;
  const viaAbi = !known4 && abi?.status === "verified" ? decodeWithAbi(input.data, abi.abi.functions) : null;
  const functionName = known4 ?? (viaAbi?.status === "decoded" ? viaAbi.name : null);

  const findings = findingsFor({
    status,
    data: input.data,
    toKind,
    toVerified,
    toKnown: known !== null,
    delegation: input.delegation,
    changes,
    approvals,
    walletSpenders,
    flagged,
  });

  const usdOf = (c: AssetChange, decimals: number | null): number | null => {
    if (!prices || decimals === null) return null;
    const quote = c.token === "native" ? prices.native : prices.tokens.get(c.token.toLowerCase());
    if (!quote) return null;
    const amount = Number(BigInt(c.amount)) / 10 ** decimals;
    return Number.isFinite(amount) ? amount * quote.usd : null;
  };

  const nameOf = (address: string) => knownContract(chain.key, address)?.name ?? knownDelegate(address)?.name ?? null;

  return {
    chain: chain.key,
    from: getAddress(input.from),
    to: getAddress(input.to),
    value: input.value.toString(),
    status,
    revertReason: status === "reverted" ? revertReason(call.error?.message) : null,
    gasUsed: call.gasUsed ? BigInt(call.gasUsed).toString() : "0",
    block: block.number ? BigInt(block.number).toString() : "0",
    functionName,
    toKind,
    toName: known?.name ?? (abi?.status === "verified" ? abi.abi.name : null) ?? knownDelegate(input.to)?.name ?? null,
    toVerified,
    changes: changes.map((c) => {
      const d = c.token === "native" ? null : details.get(c.token.toLowerCase());
      const decimals =
        c.standard === "native" ? chain.nativeDecimals : c.standard === "erc20" ? (d?.decimals ?? null) : 0;
      return {
        ...c,
        symbol: c.standard === "native" ? chain.nativeSymbol : (d?.symbol ?? null),
        decimals,
        usd: c.standard === "native" || c.standard === "erc20" ? usdOf(c, decimals) : null,
      };
    }),
    approvals: approvals.map((a) => {
      const d = details.get(a.token.toLowerCase());
      return { ...a, symbol: d?.symbol ?? null, decimals: d?.decimals ?? null, spenderName: nameOf(a.spender) };
    }),
    findings,
    verdict: verdictOf(findings),
    truncated: parsed.truncated,
    listsMissing: flags === null || flags.listAt === null,
  };
}
