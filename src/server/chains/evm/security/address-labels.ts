import "server-only";
import type { ChainConfig } from "@/config/chains";
import { exchangeWallet } from "@/config/exchange-wallets";
import { burnAddresses, knownContract } from "@/config/known-contracts";
import type { HolderLabel } from "@/lib/holder-snapshot/replay";
import { getEvmClient } from "../providers";
import { lockerAt } from "./lockers";
import { findPools } from "./pools";

export type AddressLabels = Map<string, { label: HolderLabel; name: string | null }>;

/**
 * What the addresses around a token are (Holder Snapshot, large transfers): the token itself, its liquidity pools,
 * lock contracts, exchange wallets (from each exchange's own published list), known contracts and burn addresses.
 * Addresses are lower-case. Unlisted addresses get no label: CRYPY never guesses who owns a wallet.
 */
export async function addressLabels(chain: ChainConfig, token: string, addresses: string[]): Promise<AddressLabels> {
  const out: AddressLabels = new Map();
  out.set(token.toLowerCase(), { label: "token", name: null });
  const pools = await findPools(getEvmClient(chain), chain.key, token).catch(() => []);
  for (const p of pools) out.set(p.address.toLowerCase(), { label: "pool", name: p.dex.name });
  for (const a of addresses) {
    if (out.has(a)) continue;
    const locker = lockerAt(chain.key, a);
    if (locker) {
      out.set(a, { label: "locker", name: locker.name });
      continue;
    }
    const exchange = exchangeWallet(chain.key, a);
    if (exchange) {
      out.set(a, { label: "exchange", name: exchange.exchange });
      continue;
    }
    const known = knownContract(chain.key, a);
    if (known) out.set(a, { label: known.kind === "burn" ? "burn" : "known", name: known.name });
    else if (burnAddresses[a]) out.set(a, { label: "burn", name: null });
  }
  return out;
}
