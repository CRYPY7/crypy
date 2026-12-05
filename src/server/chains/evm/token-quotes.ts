import "server-only";
import type { ChainConfig } from "@/config/chains";
import { evmBlockAtTime } from "./block-time";
import { getOnchainPrices } from "./prices";
import { getEvmClient, oldStateClient } from "./providers";

export interface TokenQuote {
  usd: number | null;
  /** Price about 24 hours ago (same DEX pools, read at that block); null without a node that keeps old state. */
  usd24h: number | null;
}

/** F-221: prices now and 24 hours ago for a few tokens, from on-chain DEX pools (no paid price API). */
export async function getEvmTokenQuotes(chain: ChainConfig, tokens: string[]): Promise<Map<string, TokenQuote>> {
  const client = getEvmClient(chain);
  const list = tokens.map((address) => ({ address, decimals: null }));
  const [now, then] = await Promise.all([
    getOnchainPrices(client, chain, list),
    (async () => {
      const old = await oldStateClient(chain).catch(() => null);
      if (!old) return null;
      const at = await evmBlockAtTime(chain, Math.floor(Date.now() / 1000) - 86_400).catch(() => null);
      if (!at || at.estimate) return null;
      return getOnchainPrices(old, chain, list, BigInt(at.block)).catch(() => null);
    })(),
  ]);
  const out = new Map<string, TokenQuote>();
  for (const t of tokens) {
    const key = t.toLowerCase();
    out.set(key, { usd: now.tokens.get(key)?.usd ?? null, usd24h: then?.tokens.get(key)?.usd ?? null });
  }
  return out;
}
