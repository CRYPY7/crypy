import "server-only";
import { getAddress, zeroAddress } from "viem";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { lockFor } from "@/config/token-creator";
import { lockAbi, taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { type DexPool, type PoolLiquidity, v2PairPools, v2Pools } from "@/lib/token-creator/onchain";
import { tcChain, tcClient } from "./networks";

/**
 * Current facts about tokens made with CRYPY's factories, read from the chain in one multicall per network: name and
 * symbol (third-party text: sanitized), decimals, supply, owner, and for tax tokens whether trading is open and whether
 * the main pool is marked. Used by the result page and "My tokens".
 */
export interface TokenFacts {
  token: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupply: string;
  /** null when renounced. */
  owner: string | null;
  tradingOpen: boolean | null;
  /** Tax tokens: the main exchange's pool (the first of `pools`). */
  pool: { address: string; exchange: string; pairedWith: string; marked: boolean } | null;
  /** Tax tokens: the token's pool on every v2 exchange of the network, and whether the token marks it. */
  pools: (DexPool & { marked: boolean })[];
}

export async function tokenFacts(
  chainKey: string,
  tokens: { token: string; kind: "standard" | "tax" }[],
): Promise<Map<string, TokenFacts>> {
  const chain = tcChain(chainKey);
  const out = new Map<string, TokenFacts>();
  if (!chain || tokens.length === 0) return out;
  const client = tcClient(chain);
  const calls = tokens.flatMap(({ token, kind }) => {
    const address = getAddress(token);
    const base = (functionName: "name" | "symbol" | "decimals" | "totalSupply" | "owner") =>
      ({ address, abi: taxTokenAbi, functionName }) as const;
    const pools = v2Pools(chain.key, address);
    return [
      base("name"),
      base("symbol"),
      base("decimals"),
      base("totalSupply"),
      base("owner"),
      ...(kind === "tax"
        ? [
            { address, abi: taxTokenAbi, functionName: "tradingOpen" } as const,
            ...pools.map((p) => ({ address, abi: taxTokenAbi, functionName: "isPool", args: [p.address] }) as const),
          ]
        : []),
    ];
  });
  const results = await client.multicall({ contracts: calls, allowFailure: true });
  let i = 0;
  for (const { token, kind } of tokens) {
    const take = () => results[i++];
    const name = take();
    const symbol = take();
    const decimals = take();
    const supply = take();
    const owner = take();
    const trading = kind === "tax" ? take() : null;
    const pools =
      kind === "tax"
        ? v2Pools(chain.key, token).map((p) => {
            const marked = take();
            return { ...p, marked: marked?.status === "success" ? Boolean(marked.result) : false };
          })
        : [];
    const ownerValue = owner?.status === "success" ? String(owner.result) : null;
    out.set(token.toLowerCase(), {
      token: getAddress(token),
      name: name?.status === "success" ? sanitizeTokenText(name.result, 64) : "",
      symbol: symbol?.status === "success" ? sanitizeTokenText(symbol.result, 16) : "",
      decimals: decimals?.status === "success" ? Number(decimals.result) : 18,
      totalSupply: supply?.status === "success" ? String(supply.result) : "0",
      owner: ownerValue && ownerValue !== zeroAddress ? ownerValue : null,
      tradingOpen: trading?.status === "success" ? Boolean(trading.result) : null,
      pool: pools[0] ?? null,
      pools,
    });
  }
  return out;
}

const reservesAbi = [
  {
    type: "function",
    name: "getReserves",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "reserve0", type: "uint112" },
      { name: "reserve1", type: "uint112" },
      { name: "blockTimestampLast", type: "uint32" },
    ],
  },
] as const;

/**
 * Whether the token's pools on each v2 exchange hold liquidity, by exchange id. Every pair the token can be added with
 * is checked (the wrapped coin, then each stablecoin; tax tokens: the wrapped coin only), so liquidity added as
 * TOKEN/USDT counts too. No contract at a pool's address yet means nobody has added liquidity there. Concentrated
 * (v3/v4) positions aren't read. Only the pair's symbol is returned: the page works the pool address out itself.
 */
export async function poolsWithLiquidity(
  chainKey: string,
  token: string,
  kind: "standard" | "tax" = "standard",
): Promise<Record<string, PoolLiquidity>> {
  const chain = tcChain(chainKey);
  if (!chain) return {};
  const client = tcClient(chain);
  const pools = v2PairPools(chainKey, token, kind === "tax");
  const read = await Promise.all(
    pools.map(async (pool): Promise<boolean | null> => {
      try {
        const code = await client.getCode({ address: pool.address });
        if (!code || code === "0x") return false;
        const [reserve0, reserve1] = await client.readContract({
          address: pool.address,
          abi: reservesAbi,
          functionName: "getReserves",
        });
        return reserve0 > 0n && reserve1 > 0n;
      } catch {
        return null;
      }
    }),
  );
  // "Lock the liquidity" is ticked from the lock contract itself: some LP tokens of the pool are locked in it.
  const lock = lockFor(chain.key);
  const locked = await Promise.all(
    pools.map(async (pool, n) => {
      if (!lock || read[n] !== true) return false;
      try {
        const amount = await client.readContract({
          address: lock,
          abi: lockAbi,
          functionName: "totalLocked",
          args: [pool.address],
        });
        return amount > 0n;
      } catch {
        return false;
      }
    }),
  );
  return summarizeLiquidity(pools, read, locked);
}

/** Folds each pool's reading into one answer per exchange (pure; exported for tests). */
export function summarizeLiquidity(
  pools: readonly Pick<DexPool, "dexId" | "pairedWith">[],
  read: readonly (boolean | null)[],
  locked?: readonly boolean[],
): Record<string, PoolLiquidity> {
  const out: Record<string, PoolLiquidity> = {};
  pools.forEach((pool, n) => {
    const r = read[n] ?? null;
    const cur = out[pool.dexId];
    const withLiquidity = { has: true, pairedWith: pool.pairedWith, locked: locked?.[n] };
    if (!cur) out[pool.dexId] = r === true ? withLiquidity : { has: r, pairedWith: null };
    else if (cur.has !== true && r === true) out[pool.dexId] = withLiquidity;
    else if (cur.has === false && r === null) cur.has = null;
  });
  return out;
}
