import "server-only";
import { getAddress, parseAbi } from "viem";
import type { ChainConfig } from "@/config/chains";
import { getEvmClient } from "@/server/chains/evm/providers";
import { PROXY_SLOTS } from "@/server/chains/evm/security/bytecode";
import { contractAbi } from "./abi";

/**
 * Contract comparison (F-073): a contract's deployed code and a few settings read on-chain, for the Bytecode
 * Comparer's address mode. API-cost: one getCode, one multicall-sized set of reads (owner + 4 storage slots) and the
 * cached Sourcify lookup the Contract Reader already uses. Level: Free (rate-limited like search).
 */
export interface CodeSettings {
  owner: string | null;
  /** EIP-1967 (or ZeppelinOS) implementation and admin, when the contract is such a proxy. */
  implementation: string | null;
  admin: string | null;
  /** Source published on Sourcify (the proxy's or its implementation's). */
  sourcify: "verified" | "not-verified" | "unknown";
  name: string | null;
}

/** Larger than any deployable runtime code (EIP-170: 24,576 bytes; some chains allow more). */
const MAX_CODE_HEX = 2 + 2 * 64 * 1024;

const ownerAbi = parseAbi(["function owner() view returns (address)"]);

function slotAddress(hex: string | null | undefined): string | null {
  if (!hex || !/^0x[0-9a-fA-F]{64}$/.test(hex) || !/^0x0{24}/.test(hex)) return null;
  const a = `0x${hex.slice(26)}`.toLowerCase();
  return /^0x0{40}$/.test(a) ? null : a;
}

export async function contractCodeFacts(
  chain: ChainConfig,
  address: string,
): Promise<{ status: "no-code" } | { status: "code"; code: string; settings: CodeSettings }> {
  const client = getEvmClient(chain);
  const target = getAddress(address.toLowerCase());
  const code = await client.getCode({ address: target });
  if (!code || code === "0x") return { status: "no-code" };
  if (code.length > MAX_CODE_HEX) throw new Error("code too large");
  const slot = (s: `0x${string}`) =>
    client
      .getStorageAt({ address: target, slot: s })
      .then(slotAddress)
      .catch(() => null);
  const [owner, impl, admin, implOld, adminOld, abi] = await Promise.all([
    client
      .readContract({ address: target, abi: ownerAbi, functionName: "owner" })
      .then((o) => (o && !/^0x0{40}$/i.test(o) ? o.toLowerCase() : null))
      .catch(() => null),
    slot(PROXY_SLOTS.eip1967),
    slot(PROXY_SLOTS.admin),
    slot(PROXY_SLOTS.zeppelinos),
    slot(PROXY_SLOTS.zeppelinosAdmin),
    contractAbi(chain, target).catch(() => null),
  ]);
  return {
    status: "code",
    code,
    settings: {
      owner,
      implementation: impl ?? implOld,
      admin: admin ?? adminOld,
      sourcify: abi === null ? "unknown" : abi.status,
      name: abi?.status === "verified" ? abi.abi.name || null : null,
    },
  };
}
