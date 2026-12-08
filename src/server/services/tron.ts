import "server-only";
import { cacheLife } from "next/cache";
import { tron } from "@/config/tron";
import { isTronAddress } from "@/lib/chains/tron-address";
import { type TronAccount, getTronAccount } from "@/server/chains/tron/account";
import { type TronApprovals, getTronApprovals } from "@/server/chains/tron/approvals";
import { type TronToken, getTronToken } from "@/server/chains/tron/token";
import { type TronTxDetails, getTronTx } from "@/server/chains/tron/tx";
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

/**
 * A Tron transaction for the transaction page (part C). A transaction in a block no longer changes: kept 5 minutes.
 * Pending or unknown ones are read again after 15 seconds (Tron makes a block every 3 seconds).
 */
export async function cachedTronTx(hash: string): Promise<TronTxDetails | null> {
  "use cache";
  const tx = await runHeavy(() => getTronTx(tron, hash), "page");
  if (tx && tx.status !== "pending") cacheLife({ stale: 60, revalidate: 300, expire: 3_600 });
  else cacheLife({ stale: 10, revalidate: 15, expire: 120 });
  return tx;
}

/** A TRC-20 token for the token page (part D). Names and supply change rarely, prices slowly: 5 minutes. */
export async function cachedTronToken(address: string): Promise<TronToken | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 1_800 });
  if (!isTronAddress(address)) return null;
  return runHeavy(() => getTronToken(tron, address), "page");
}

/**
 * A Tron wallet's open spending permissions (part E), from its newest `pages` pages of transactions. Read again after
 * 2 minutes, so a permission removed in TronLink disappears soon.
 */
export async function cachedTronApprovals(address: string, pages: number): Promise<TronApprovals | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 120, expire: 900 });
  if (!isTronAddress(address)) return null;
  return runHeavy(() => getTronApprovals(tron, address, pages), "page");
}

export function tronExplorerLink(kind: "address" | "tx" | "token", id: string): string {
  const path = kind === "tx" ? "transaction" : kind === "token" ? "token20" : "address";
  return `${tron.explorer.url}/#/${path}/${encodeURIComponent(id)}`;
}
