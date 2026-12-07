import "server-only";
import { cacheLife } from "next/cache";
import { getAddress } from "viem";
import { parseSafeTxPage, type SafeTxReport, stillPending } from "@/lib/safe/transactions";
import { serverEnv } from "@/server/env";

/**
 * Safe's own Transaction Service (api.safe.global, free): the queued and executed transactions of a Safe multisig,
 * for Pro (plan of 2026-12-05). Owners, threshold and nonce are still read from the contract itself (F-166); only the
 * transaction list comes from here, because queued transactions exist only off-chain until they are executed.
 *
 * Cost (checked 2026-12-07): without a key the service allows 5,000 requests per 30 days per server
 * (X-RateLimit headers); SAFE_API_KEY (free) raises that. One request per Safe and network, kept 2 minutes. A
 * daily budget keeps this server well inside the allowance, and the service's own "remaining" count stops it early.
 */

/** The service's network names (checked 2026-12-07: each answers /about). */
const SLUG: Record<string, string> = {
  ethereum: "eth",
  bsc: "bnb",
  base: "base",
  arbitrum: "arb1",
  polygon: "pol",
  optimism: "oeth",
  avalanche: "avax",
  linea: "linea",
};

const TIMEOUT_MS = 8_000;
const PAGE = 20;
/** Requests a UTC day: 5,000 per 30 days without a key is about 166 a day. */
const DAILY_WITHOUT_KEY = 150;
const DAILY_WITH_KEY = 2_000;
/** Below this many left in the service's own window, stop asking until it resets. */
const KEEP_IN_RESERVE = 50;

let day = "";
let used = 0;
let pausedUntil = 0;

function allowed(now: number): boolean {
  if (now < pausedUntil) return false;
  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    used = 0;
  }
  return used < (serverEnv.SAFE_API_KEY ? DAILY_WITH_KEY : DAILY_WITHOUT_KEY);
}

export function safeServiceSupports(chain: string): boolean {
  return chain in SLUG;
}

export type SafeTxResult = { status: "ok"; report: SafeTxReport } | { status: "unavailable" };

async function read(chain: string, address: string, safeNonce: string): Promise<SafeTxReport> {
  const slug = SLUG[chain];
  if (!slug || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error("unsupported");
  const now = Date.now();
  if (!allowed(now)) throw new Error("budget");
  used += 1;
  // The service accepts checksummed addresses only.
  const url = `https://api.safe.global/tx-service/${slug}/api/v1/safes/${getAddress(address)}/multisig-transactions/?trusted=true&ordering=-nonce&limit=${PAGE}`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      accept: "application/json",
      ...(serverEnv.SAFE_API_KEY ? { authorization: `Bearer ${serverEnv.SAFE_API_KEY}` } : {}),
    },
    redirect: "error",
  });
  const remaining = Number(response.headers.get("x-ratelimit-remaining"));
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(remaining) && remaining < KEEP_IN_RESERVE)
    pausedUntil = now + (Number.isFinite(reset) && reset > 0 ? Math.min(reset, 31 * 86_400) : 86_400) * 1000;
  if (response.status === 404) return { chain, pending: [], recent: [], more: false, checkedAt: now };
  if (!response.ok) throw new Error(`status ${response.status}`);
  const page = parseSafeTxPage(await response.json());
  if (!page) throw new Error("malformed");
  return {
    chain,
    pending: stillPending(page.items, safeNonce).slice(0, 10),
    recent: page.items.filter((t) => t.executed).slice(0, 10),
    more: page.more,
    checkedAt: now,
  };
}

/** Kept 2 minutes (owners sign queued transactions often); a failed read isn't kept. */
async function cachedRead(chain: string, address: string, safeNonce: string): Promise<SafeTxReport> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });
  return read(chain, address, safeNonce);
}

export async function safeTransactions(chain: string, address: string, safeNonce: string): Promise<SafeTxResult> {
  try {
    return { status: "ok", report: await cachedRead(chain, address.toLowerCase(), safeNonce) };
  } catch {
    return { status: "unavailable" };
  }
}
