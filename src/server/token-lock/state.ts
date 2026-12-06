import "server-only";
import { erc20Abi, getAddress, parseAbi, zeroAddress } from "viem";
import { lockFor } from "@/config/token-creator";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { type LockStatus, lockStatus, unlockedAt } from "@/lib/token-lock/schedule";
import { type TcChain, tcChain, tcClient } from "@/server/token-creator/networks";
import { memoCache } from "@/server/memo";

/**
 * Token and LP Lock state, always read from CRYPY's lock contract (never from a browser's word or from the event
 * history): the lock itself (getLock), the lists by token and by withdrawal wallet, and the facts about the locked
 * token. Token names and symbols are third-party text and are sanitized. Unlocked amounts follow the contract's own rule
 * (lib/token-lock/schedule.ts).
 */

export interface TokenMeta {
  token: string;
  name: string;
  symbol: string;
  /** 18 when the token didn't answer (for display only; see `decimalsKnown`). */
  decimals: number;
  /** The token answered decimals(): without it an amount typed in the lock form can't be scaled safely. */
  decimalsKnown: boolean;
  totalSupply: string;
  /** Set for a liquidity-pool (v2 pair) token: the two tokens of the pool. */
  lp: { token0: string; token1: string; symbol0: string; symbol1: string } | null;
}

export interface LockState {
  chain: string;
  /** The lock contract. */
  lock: string;
  id: string;
  token: string;
  owner: string;
  amount: string;
  withdrawn: string;
  unlocked: string;
  withdrawable: string;
  startTime: number;
  endTime: number;
  createdAt: number;
  status: LockStatus;
  meta: TokenMeta;
}

const pairAbi = parseAbi(["function token0() view returns (address)", "function token1() view returns (address)"]);

/** Name, symbol, decimals and supply of tokens, and whether each is a v2 pool token (two multicalls at most). */
export async function tokenMeta(chain: TcChain, tokens: string[]): Promise<Map<string, TokenMeta>> {
  const out = new Map<string, TokenMeta>();
  const unique = [...new Set(tokens.map((t) => getAddress(t)))];
  if (unique.length === 0) return out;
  const client = tcClient(chain);
  const results = await client.multicall({
    allowFailure: true,
    contracts: unique.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "name" } as const,
      { address, abi: erc20Abi, functionName: "symbol" } as const,
      { address, abi: erc20Abi, functionName: "decimals" } as const,
      { address, abi: erc20Abi, functionName: "totalSupply" } as const,
      { address, abi: pairAbi, functionName: "token0" } as const,
      { address, abi: pairAbi, functionName: "token1" } as const,
    ]),
  });
  const pairs = new Map<string, [string, string]>();
  unique.forEach((address, n) => {
    const r = results.slice(n * 6, n * 6 + 6);
    const value = (k: number) => (r[k]?.status === "success" ? r[k]!.result : null);
    const t0 = value(4);
    const t1 = value(5);
    if (typeof t0 === "string" && typeof t1 === "string" && t0 !== zeroAddress && t1 !== zeroAddress)
      pairs.set(address, [getAddress(t0), getAddress(t1)]);
    out.set(address.toLowerCase(), {
      token: address,
      name: sanitizeTokenText(value(0) ?? "", 64),
      symbol: sanitizeTokenText(value(1) ?? "", 16),
      decimals: value(2) === null ? 18 : Math.min(36, Number(value(2))),
      decimalsKnown: value(2) !== null,
      totalSupply: value(3) === null ? "0" : String(value(3)),
      lp: null,
    });
  });
  if (pairs.size > 0) {
    const inner = [...new Set([...pairs.values()].flat())];
    const symbols = await client
      .multicall({
        allowFailure: true,
        contracts: inner.map(
          (address) => ({ address: address as `0x${string}`, abi: erc20Abi, functionName: "symbol" }) as const,
        ),
      })
      .catch(() => []);
    const symbolOf = (a: string) => {
      const r = symbols[inner.indexOf(a)];
      return r?.status === "success" ? sanitizeTokenText(r.result, 16) : "";
    };
    for (const [address, [token0, token1]] of pairs) {
      const meta = out.get(address.toLowerCase())!;
      meta.lp = { token0, token1, symbol0: symbolOf(token0), symbol1: symbolOf(token1) };
    }
  }
  return out;
}

async function readLocks(chain: TcChain, lock: `0x${string}`, ids: bigint[], now: number): Promise<LockState[]> {
  if (ids.length === 0) return [];
  const client = tcClient(chain);
  const results = await client.multicall({
    allowFailure: true,
    contracts: ids.map((id) => ({ address: lock, abi: lockAbi, functionName: "getLock", args: [id] }) as const),
  });
  const found = ids.flatMap((id, n) => {
    const r = results[n];
    if (r?.status !== "success" || r.result.token === zeroAddress) return [];
    return [{ id, lock: r.result }];
  });
  const metas = await tokenMeta(
    chain,
    found.map((f) => f.lock.token),
  );
  return found.map(({ id, lock: l }) => {
    const times = { start: Number(l.startTime), end: Number(l.endTime) };
    const unlocked = unlockedAt(l.amount, times, now);
    return {
      chain: chain.key,
      lock: lock,
      id: String(id),
      token: getAddress(l.token),
      owner: getAddress(l.owner),
      amount: String(l.amount),
      withdrawn: String(l.withdrawn),
      unlocked: String(unlocked),
      withdrawable: String(unlocked > l.withdrawn ? unlocked - l.withdrawn : 0n),
      startTime: times.start,
      endTime: times.end,
      createdAt: Number(l.createdAt),
      status: lockStatus(l.amount, l.withdrawn, times, now),
      meta: metas.get(l.token.toLowerCase())!,
    };
  });
}

const lockCache = memoCache<LockState | null>(500);

/** One lock, or null when the contract has no lock with this id (or no lock contract is configured). */
export function lockState(chainKey: string, id: string): Promise<LockState | null> {
  const chain = tcChain(chainKey);
  const lock = chain ? lockFor(chain.key) : null;
  if (!chain || !lock || !/^\d{1,30}$/.test(id)) return Promise.resolve(null);
  return lockCache.remember(
    `${chain.key}|${id}`,
    async () => (await readLocks(chain, lock, [BigInt(id)], Math.floor(Date.now() / 1000)))[0] ?? null,
    15_000,
  );
}

/** Most locks a list shows (the newest first). */
export const LOCK_LIST_LIMIT = 50;

async function listed(
  chainKey: string,
  read: (
    client: ReturnType<typeof tcClient>,
    lock: `0x${string}`,
  ) => Promise<{ total: bigint; ids: readonly bigint[] }>,
) {
  const chain = tcChain(chainKey);
  const lock = chain ? lockFor(chain.key) : null;
  if (!chain || !lock) return null;
  const { total, ids } = await read(tcClient(chain), lock);
  const locks = await readLocks(chain, lock, [...ids].reverse(), Math.floor(Date.now() / 1000));
  return { total: Number(total), locks };
}

const newestPage = (total: bigint) => {
  const limit = BigInt(LOCK_LIST_LIMIT);
  return { offset: total > limit ? total - limit : 0n, limit };
};

/** A token's locks on a chain, newest first, with the total still locked; null without a configured lock. */
export async function locksOfToken(chainKey: string, token: string) {
  const address = getAddress(token);
  let totalLocked = "0";
  const list = await listed(chainKey, async (client, lock) => {
    const [total, locked] = await Promise.all([
      client.readContract({ address: lock, abi: lockAbi, functionName: "tokenLockCount", args: [address] }),
      client.readContract({ address: lock, abi: lockAbi, functionName: "totalLocked", args: [address] }),
    ]);
    totalLocked = String(locked);
    if (total === 0n) return { total, ids: [] };
    const page = newestPage(total);
    const ids = await client.readContract({
      address: lock,
      abi: lockAbi,
      functionName: "locksByToken",
      args: [address, page.offset, page.limit],
    });
    return { total, ids };
  });
  return list ? { ...list, totalLocked } : null;
}

/** Locks whose withdrawal wallet is `owner`, newest first; null without a configured lock. */
export function locksOfOwner(chainKey: string, owner: string) {
  const address = getAddress(owner);
  return listed(chainKey, async (client, lock) => {
    const total = await client.readContract({
      address: lock,
      abi: lockAbi,
      functionName: "ownerLockCount",
      args: [address],
    });
    if (total === 0n) return { total, ids: [] };
    const page = newestPage(total);
    const ids = await client.readContract({
      address: lock,
      abi: lockAbi,
      functionName: "locksByOwner",
      args: [address, page.offset, page.limit],
    });
    return { total, ids };
  });
}

/** What the create form shows about a token: its facts, the wallet's balance, and the lock's fee. */
export async function lockFormFacts(chainKey: string, token: string, wallet: string | null) {
  const chain = tcChain(chainKey);
  const lock = chain ? lockFor(chain.key) : null;
  if (!chain) return null;
  const client = tcClient(chain);
  const address = getAddress(token);
  const code = await client.getCode({ address });
  if (!code || code === "0x") return { contract: false as const };
  const [meta, balance, fee] = await Promise.all([
    tokenMeta(chain, [address]),
    wallet
      ? client
          .readContract({ address, abi: erc20Abi, functionName: "balanceOf", args: [getAddress(wallet)] })
          .then(String, () => null)
      : Promise.resolve(null),
    lock
      ? client.readContract({ address: lock, abi: lockAbi, functionName: "fee" }).then(String, () => null)
      : Promise.resolve(null),
  ]);
  const facts = meta.get(address.toLowerCase())!;
  // A token must answer decimals and totalSupply to be locked through this form.
  const erc20 = facts.decimalsKnown && (facts.symbol !== "" || facts.totalSupply !== "0");
  return { contract: true as const, erc20, meta: facts, balance, fee };
}
