import "server-only";
import type { ChainConfig } from "@/config/chains";
import type { PricesAtBlock } from "@/lib/chains/types";
import { dayEnd } from "@/lib/prices/days";
import { evmBlockAtTime } from "./block-time";
import { type TokenToPrice, getOnchainPrices } from "./prices";
import { oldStateClient } from "./providers";

/**
 * Daily closing prices (Phase 3 foundation A), EVM part: the last block of a UTC day from block headers, and CRYPY's own
 * DEX-pool price method read at that block on a node that keeps old state (Alchemy's archive when configured, else a
 * free node that passed the old-state probe). No third-party price service.
 */

/** The last block of `day` (UTC); null while the day isn't over or before the chain's first block. */
export async function evmDayCloseBlock(
  chain: ChainConfig,
  day: string,
  now = Date.now(),
  near: bigint[] = [],
): Promise<bigint | null> {
  const end = dayEnd(day);
  if (end * 1000 > now) return null;
  const first = await evmBlockAtTime(
    chain,
    end,
    near.map((b) => Number(b)),
  );
  // block 1 means the whole day came before the chain started; an estimate means the time is in the future.
  if (first.estimate || first.block <= 1) return null;
  return BigInt(first.block - 1);
}

/** USD prices at `block` for the native coin and the tokens; null when no node here keeps old state. */
export async function evmPricesAtBlock(
  chain: ChainConfig,
  tokens: TokenToPrice[],
  block: bigint,
): Promise<PricesAtBlock | null> {
  const client = await oldStateClient(chain);
  if (!client) return null;
  const prices = await getOnchainPrices(client, chain, tokens, block);
  const out = new Map<string, { usd: number; source: string }>();
  for (const [address, quote] of prices.tokens) out.set(address, { usd: quote.usd, source: quote.dex });
  return { native: prices.native ? { usd: prices.native.usd, source: prices.native.dex } : null, tokens: out };
}
