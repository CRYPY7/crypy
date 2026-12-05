import "server-only";
import { getAddress, parseAbi } from "viem";
import type { ChainConfig } from "@/config/chains";
import {
  FALLBACK_HANDLER_SLOT,
  GUARD_SLOT,
  MODULES_READ,
  SENTINEL,
  type SafeInfo,
  addressFromSlot,
  isSafeVersion,
} from "@/lib/safe/types";
import { getEvmClient } from "./providers";

const safeAbi = parseAbi([
  "function VERSION() view returns (string)",
  "function getThreshold() view returns (uint256)",
  "function getOwners() view returns (address[])",
  "function nonce() view returns (uint256)",
  "function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)",
]);

/**
 * F-166: an address's Safe facts from on-chain reads (one multicall and two storage reads). null when it isn't a Safe
 * (no VERSION/threshold/owners answer in Safe's shape).
 */
export async function getEvmSafe(chain: ChainConfig, address: string): Promise<SafeInfo | null> {
  const client = getEvmClient(chain);
  const target = getAddress(address.toLowerCase());
  const code = await client.getCode({ address: target });
  if (!code || code === "0x") return null;
  const call = <F extends "VERSION" | "getThreshold" | "getOwners" | "nonce">(functionName: F) =>
    ({ address: target, abi: safeAbi, functionName }) as const;
  const [version, threshold, owners, nonce, modules] = await client.multicall({
    allowFailure: true,
    contracts: [
      call("VERSION"),
      call("getThreshold"),
      call("getOwners"),
      call("nonce"),
      {
        address: target,
        abi: safeAbi,
        functionName: "getModulesPaginated",
        args: [SENTINEL, BigInt(MODULES_READ)],
      },
    ],
  });
  if (version.status !== "success" || !isSafeVersion(version.result)) return null;
  if (threshold.status !== "success" || owners.status !== "success" || nonce.status !== "success") return null;
  const ownerList = owners.result.map((o) => o.toLowerCase());
  const t = Number(threshold.result);
  if (ownerList.length === 0 || t < 1 || t > ownerList.length) return null;
  const [guard, handler] = await Promise.all([
    client.getStorageAt({ address: target, slot: GUARD_SLOT }).catch(() => null),
    client.getStorageAt({ address: target, slot: FALLBACK_HANDLER_SLOT }).catch(() => null),
  ]);
  const moduleList = modules.status === "success" ? modules.result[0].map((m) => m.toLowerCase()) : [];
  const next = modules.status === "success" ? modules.result[1].toLowerCase() : SENTINEL;
  return {
    chain: chain.key,
    address: target.toLowerCase(),
    checkedAt: Date.now(),
    version: version.result,
    threshold: t,
    owners: ownerList,
    nonce: nonce.result.toString(),
    modules: moduleList,
    modulesMore: next !== SENTINEL && !/^0x0{40}$/.test(next),
    // Versions before 1.3.0 have no guard; the slot then reads zero.
    guard: addressFromSlot(guard),
    fallbackHandler: addressFromSlot(handler),
  };
}
