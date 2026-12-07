import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import { firstBlockWith } from "@/lib/security/deployer";
import { memoCache } from "@/server/memo";
import { getEvmClient, oldStateClient } from "./providers";

/**
 * CRYPY's own contract-age data (deferred part "contract age", built 2026-12-07): when a contract was created, found
 * at no paid cost by halving the block range with eth_getCode at past blocks on a node that keeps old state (about
 * 25–30 reads), then that block's time. A creation time never changes, so a found answer is kept a week; "unknown"
 * (no such node, no code) is kept 10 minutes; failures aren't kept.
 *
 * API-cost: medium per contract, so callers ask for a few contracts only (approvals: 3 spenders GoPlus has no date
 * for; risky contacts: 5 contracts), each with a time limit.
 */
export interface ContractAge {
  /** Unix seconds of the creation block. */
  createdAt: number;
  block: number;
}

const WEEK_MS = 7 * 24 * 60 * 60_000;
const UNKNOWN_MS = 10 * 60_000;
const cache = memoCache<ContractAge | null>(5_000);

export function contractAge(chain: ChainConfig, address: string): Promise<ContractAge | null> {
  const target = getAddress(address.toLowerCase());
  return cache.remember(`${chain.key}:${target.toLowerCase()}`, async (life) => {
    life.ms = UNKNOWN_MS;
    const old = await oldStateClient(chain).catch(() => null);
    if (!old) return null;
    const head = await getEvmClient(chain).getBlockNumber();
    const now = await old.getCode({ address: target, blockNumber: head });
    if (!now || now === "0x") return null;
    const block = await firstBlockWith(async (b) => {
      const c = await old.getCode({ address: target, blockNumber: b });
      return !!c && c !== "0x";
    }, head);
    const header = await old.getBlock({ blockNumber: block });
    life.ms = WEEK_MS;
    return { createdAt: Number(header.timestamp), block: Number(block) };
  });
}

/** For tests. */
export function clearContractAges(): void {
  cache.clear();
}
