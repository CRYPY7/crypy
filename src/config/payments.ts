import { batchAssets } from "./batch-assets";
import { type ChainKey, chains } from "./chains";

/**
 * Where payments go (X-26, owner decision 2026-12-03). Payments are sent by the payer's own wallet straight to this
 * address; CRYPY never holds money. The same constant is used by the server (checking payments) and the browser
 * (checking what the wallet is asked to send), so a changed server answer can't redirect a payment.
 *
 * 2026-12-03: an ordinary wallet of the owner's (not a Safe yet; advice given to move to a Safe). Changing it is this
 * one line plus a deploy.
 */
export const TREASURY_ADDRESS = "0xEa59C9588E41ab0A654AA26d6849388fB597e7bb" as const;

export type PayCoin = "native" | "usdt" | "usdc";

export interface PayOption {
  chain: ChainKey;
  coin: PayCoin;
  symbol: string;
  /** Token contract; null for the chain's own coin. */
  token: `0x${string}` | null;
  decimals: number;
  stable: boolean;
}

/** Networks that accept payments, and blocks to wait before a payment counts (reorganisation margin). */
export const PAY_CONFIRMATIONS: Partial<Record<ChainKey, number>> = {
  ethereum: 3,
  bsc: 5,
  base: 5,
  arbitrum: 5,
  polygon: 30,
  // Added 2026-12-04 with the new networks. Avalanche blocks are final once accepted; a small margin anyway.
  optimism: 5,
  avalanche: 3,
  linea: 5,
};

export const payOptions: readonly PayOption[] = chains
  .filter((c) => c.status === "live" && c.key in PAY_CONFIRMATIONS)
  .flatMap((c) => {
    const stables = (["usdt", "usdc"] as const).flatMap((coin) => {
      const d = batchAssets.find((a) => a.key === coin)?.chains[c.key];
      return d
        ? [
            {
              chain: c.key,
              coin,
              symbol: coin.toUpperCase(),
              token: d.address as `0x${string}`,
              decimals: d.decimals,
              stable: true,
            },
          ]
        : [];
    });
    return [
      {
        chain: c.key,
        coin: "native" as const,
        symbol: c.nativeSymbol,
        token: null,
        decimals: c.nativeDecimals,
        stable: false,
      },
      ...stables,
    ];
  });

export function payOption(chain: string, coin: string): PayOption | undefined {
  return payOptions.find((o) => o.chain === chain && o.coin === coin);
}

/** A quote for the coin's own price is valid this long; stablecoin quotes too (same flow). */
export const QUOTE_MINUTES = 15;
/** A coin payment up to this much short (price moved while paying) still counts in full. */
export const NATIVE_TOLERANCE = 0.02;
