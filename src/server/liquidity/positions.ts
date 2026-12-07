import "server-only";
import { erc20Abi, getAddress, parseAbi } from "viem";
import { lockFor } from "@/config/token-creator";
import { lockAbi } from "@/lib/token-creator/abi.generated";
import { STABLE_PAIR_COINS, V2_POOLS, liquidityDexes, v2PairAddress } from "@/lib/token-creator/onchain";
import { type TcChain, tcClient } from "@/server/token-creator/networks";
import { createdBy } from "@/server/token-creator/store";
import { tokenMeta } from "@/server/token-lock/state";

/**
 * "My pools" (TC-3 part 2): v2 liquidity positions of one address on one network, read from the chain without an
 * index. Pools can't be listed for any token without an indexer, so the list covers:
 *  - the tokens the address created with CRYPY's Token Creator (the factories' TokenCreated events, as saved by the
 *    event reader), at most MAX_CREATED, and
 *  - one looked-up token or pool (LP) address.
 * For each token, its pools against the network's coin and the configured stablecoins on every v2 exchange with a
 * router are fixed in advance by CREATE2, then read in one multicall (reserves, supply, the address's LP balance).
 * LP the address keeps in CRYPY's lock is added from the lock contract's own lists.
 *
 * API cost: 3 to 5 RPC requests per call (multicalls), no paid source: Free (rate-limited like the Token Creator).
 * Token names are third-party text, sanitized by tokenMeta.
 */

export interface PoolPosition {
  pool: string;
  dexId: string;
  exchange: string;
  token: string;
  tokenSymbol: string;
  tokenDecimals: number;
  /** "native" (the network's coin) or a configured stablecoin's address. */
  pair: string;
  pairSymbol: string;
  pairDecimals: number;
  /** Raw units, decimal strings, in the order (token, pair coin). */
  tokenReserve: string;
  pairReserve: string;
  totalSupply: string;
  /** LP tokens in the address itself, and still held for it by CRYPY's lock (raw). */
  balance: string;
  locked: string;
  /** The token was created by this address with CRYPY. */
  crypy: boolean;
}

/** At most this many created tokens are read (keeps one multicall small). */
export const MAX_CREATED = 10;
/** Locks read for one address (one page of the lock contract's list). */
const MAX_LOCKS = 50;

const pairAbi = parseAbi([
  "function getReserves() view returns (uint112, uint112, uint32)",
  "function totalSupply() view returns (uint256)",
]);

interface Candidate {
  pool: `0x${string}`;
  dexId: string;
  exchange: string;
  token: `0x${string}`;
  base: `0x${string}`;
  pair: string;
  pairSymbol: string;
  pairDecimals: number;
}

/** Every v2 pool of `token` on this network's exchanges with a router, against the coin and the stablecoins. */
export function candidatePools(chain: TcChain, token: string): Candidate[] {
  const wrapped = V2_POOLS[chain.key]?.wrapped;
  if (!wrapped) return [];
  const bases = [
    { base: getAddress(wrapped), pair: "native", symbol: chain.nativeSymbol, decimals: 18 },
    ...(STABLE_PAIR_COINS[chain.key] ?? []).map((c) => ({
      base: getAddress(c.address),
      pair: c.address,
      symbol: c.symbol,
      decimals: c.decimals,
    })),
  ];
  const me = getAddress(token);
  return liquidityDexes(chain.key).flatMap((dex) =>
    bases
      .filter((b) => b.base !== me)
      .map((b) => ({
        pool: v2PairAddress(
          { factory: dex.factory!, initCodeHash: dex.initCodeHash!, solidly: dex.solidly },
          me,
          b.base,
        ),
        dexId: dex.id,
        exchange: dex.name,
        token: me,
        base: b.base,
        pair: b.pair,
        pairSymbol: b.symbol,
        pairDecimals: b.decimals,
      })),
  );
}

/** The token a looked-up address stands for: itself, or the non-base side of a pool CRYPY knows. */
async function lookupToken(chain: TcChain, address: `0x${string}`): Promise<`0x${string}` | null> {
  const meta = (await tokenMeta(chain, [address])).get(address.toLowerCase());
  if (!meta) return null;
  if (!meta.lp) return address;
  const wrapped = V2_POOLS[chain.key]?.wrapped;
  const bases = new Set(
    [wrapped, ...(STABLE_PAIR_COINS[chain.key] ?? []).map((c) => c.address)].flatMap((b) =>
      b ? [b.toLowerCase()] : [],
    ),
  );
  const sides = [meta.lp.token0, meta.lp.token1].map((t) => getAddress(t));
  const token = sides.find((t) => !bases.has(t.toLowerCase())) ?? null;
  // Only a pool CRYPY can compute itself counts: anything else is not offered.
  if (!token || !candidatePools(chain, token).some((c) => c.pool === getAddress(address))) return null;
  return token;
}

async function lockedByPool(chain: TcChain, owner: `0x${string}`): Promise<Map<string, bigint>> {
  const out = new Map<string, bigint>();
  const lock = lockFor(chain.key);
  if (!lock) return out;
  const client = tcClient(chain);
  const ids = await client.readContract({
    address: lock,
    abi: lockAbi,
    functionName: "locksByOwner",
    args: [owner, 0n, BigInt(MAX_LOCKS)],
  });
  if (ids.length === 0) return out;
  const locks = await client.multicall({
    allowFailure: true,
    contracts: ids.map((id) => ({ address: lock, abi: lockAbi, functionName: "getLock", args: [id] }) as const),
  });
  for (const r of locks) {
    if (r.status !== "success") continue;
    const key = r.result.token.toLowerCase();
    out.set(key, (out.get(key) ?? 0n) + r.result.amount - r.result.withdrawn);
  }
  return out;
}

export async function liquidityPositions(
  chain: TcChain,
  owner: string,
  lookup: string | null,
): Promise<{ items: PoolPosition[]; lookup: "none" | "found" | "unknown" }> {
  const me = getAddress(owner);
  const created = (await createdBy(me))
    .filter((row) => row.chain === chain.key)
    .slice(0, MAX_CREATED)
    .map((row) => getAddress(row.token));
  let looked: `0x${string}` | null = null;
  if (lookup) looked = await lookupToken(chain, getAddress(lookup));
  const tokens = [...new Set([...created, ...(looked ? [looked] : [])])];
  if (tokens.length === 0) return { items: [], lookup: lookup ? "unknown" : "none" };

  const candidates = tokens.flatMap((t) => candidatePools(chain, t));
  const client = tcClient(chain);
  const [reads, locked, metas] = await Promise.all([
    client.multicall({
      allowFailure: true,
      contracts: candidates.flatMap(
        (c) =>
          [
            { address: c.pool, abi: pairAbi, functionName: "getReserves" },
            { address: c.pool, abi: pairAbi, functionName: "totalSupply" },
            { address: c.pool, abi: erc20Abi, functionName: "balanceOf", args: [me] },
          ] as const,
      ),
    }),
    lockedByPool(chain, me).catch(() => new Map<string, bigint>()),
    tokenMeta(chain, tokens),
  ]);

  const items: PoolPosition[] = [];
  candidates.forEach((c, n) => {
    const reserves = reads[3 * n];
    const supply = reads[3 * n + 1];
    const balance = reads[3 * n + 2];
    if (reserves?.status !== "success" || supply?.status !== "success") return; // no pool yet
    const [r0, r1] = reserves.result as readonly [bigint, bigint, number];
    if (r0 === 0n || r1 === 0n) return;
    const tokenFirst = c.token.toLowerCase() < c.base.toLowerCase();
    const held = balance?.status === "success" ? (balance.result as bigint) : 0n;
    const inLock = locked.get(c.pool.toLowerCase()) ?? 0n;
    const isCreated = created.includes(c.token);
    // A created or looked-up token's pools are shown even when this address holds none of them (to add more).
    if (held === 0n && inLock === 0n && !isCreated && c.token !== looked) return;
    const meta = metas.get(c.token.toLowerCase());
    items.push({
      pool: c.pool,
      dexId: c.dexId,
      exchange: c.exchange,
      token: c.token,
      tokenSymbol: meta?.symbol ?? "",
      tokenDecimals: meta?.decimals ?? 18,
      pair: c.pair,
      pairSymbol: c.pairSymbol,
      pairDecimals: c.pairDecimals,
      tokenReserve: String(tokenFirst ? r0 : r1),
      pairReserve: String(tokenFirst ? r1 : r0),
      totalSupply: String(supply.result as bigint),
      balance: String(held),
      locked: String(inLock),
      crypy: isCreated,
    });
  });
  // Positions the address holds first, then the rest; each group by LP held.
  items.sort((a, b) => {
    const own = (p: PoolPosition) => BigInt(p.balance) + BigInt(p.locked);
    const d = own(b) - own(a);
    return d > 0n ? 1 : d < 0n ? -1 : 0;
  });
  return { items, lookup: !lookup ? "none" : looked ? "found" : "unknown" };
}
