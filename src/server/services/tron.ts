import "server-only";
import { cacheLife } from "next/cache";
import { tron } from "@/config/tron";
import { isTronAddress } from "@/lib/chains/tron-address";
import { type TronAccount, getTronAccount } from "@/server/chains/tron/account";
import { runHeavy } from "@/server/heavy/queue";

/**
 * Cached Tron reads for the Tron pages (step 1). Addresses are checked (base58check) before any provider is asked;
 * a malformed one returns null.
 */
export async function cachedTronAccount(address: string): Promise<TronAccount | null> {
  "use cache";
  // Balances change often; as on the EVM address page, a minute is fresh enough and spares the free nodes.
  cacheLife({ stale: 60, revalidate: 120, expire: 900 });
  if (!isTronAddress(address)) return null;
  return runHeavy(() => getTronAccount(tron, address), "page");
}

export function tronExplorerLink(kind: "address" | "tx" | "token", id: string): string {
  const path = kind === "tx" ? "transaction" : kind === "token" ? "token20" : "address";
  return `${tron.explorer.url}/#/${path}/${encodeURIComponent(id)}`;
}
