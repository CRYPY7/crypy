import "server-only";
import type { TronChainConfig } from "@/config/tron";
import { isTronAddress, tronToEvmHex } from "@/lib/chains/tron-address";
import type { TokenInfo } from "@/lib/chains/types";
import { readTronToken } from "./adapter";
import { getTronPrices } from "./prices";
import { getTronClient } from "./providers";

/**
 * A TRC-20 token for the basic Tron token page (step 1 part D): the contract's own name, symbol, decimals and total
 * supply, and a USD price from SunSwap v2 under the same rule as the EVM pages (deepest pool, at least $5,000).
 * Token security checks don't run on Tron yet; the page says so.
 *
 * Cost per uncached page: 1 eth_getCode + 4 contract reads, plus the price: 1–2 pair lookups (cached a day) and
 * their reserve reads. Free.
 */
export interface TronToken {
  /** null: code at the address, but it doesn't answer like a TRC-20 token. Missing contract: getTronToken is null. */
  token: TokenInfo | null;
  /** null when no pool was deep enough or prices couldn't be read. */
  price: { usd: number; source: "stablecoin" | "pool"; depthUsd: number | null; dex: string } | null;
}

export async function getTronToken(chain: TronChainConfig, address: string): Promise<TronToken | null> {
  if (!isTronAddress(address)) return null;
  const client = getTronClient(chain);
  const code = await client.getCode({ address: tronToEvmHex(address) });
  if (!code || code === "0x") return null;
  const token = (await readTronToken(client, address)) ?? null;
  if (!token) return { token: null, price: null };
  const prices = await getTronPrices(chain, [{ address, decimals: token.decimals }]).catch(() => null);
  const quote = prices?.tokens.get(address);
  const stable = quote?.dex === "stablecoin";
  return {
    token,
    price: quote
      ? {
          usd: quote.usd,
          source: stable ? "stablecoin" : "pool",
          depthUsd: stable || !Number.isFinite(quote.depthUsd) ? null : quote.depthUsd,
          dex: quote.dex,
        }
      : null,
  };
}
