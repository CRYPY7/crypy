import "server-only";
import { type PublicClient, getAddress, parseAbi } from "viem";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import type { PairLookup, PairPool, PairToken } from "@/lib/pools/pair-lookup";
import { v2Exchanges } from "@/lib/pools/v2-exchanges";
import { v2PairAddress } from "@/lib/token-creator/onchain";

const erc20Abi = parseAbi(["function decimals() view returns (uint8)", "function symbol() view returns (string)"]);
const pairAbi = parseAbi([
  "function getReserves() view returns (uint112, uint112, uint32)",
  "function token0() view returns (address)",
  "function totalSupply() view returns (uint256)",
]);
/** Aerodrome-style pools return their reserves as three uint256 values. */
const solidlyPairAbi = parseAbi([
  "function getReserves() view returns (uint256, uint256, uint256)",
  "function token0() view returns (address)",
  "function totalSupply() view returns (uint256)",
]);

type Result = { status: "success"; result: unknown } | { status: "failure"; error: unknown };

/**
 * One multicall: both tokens' decimals and symbols, then reserves, token0 and LP supply at each exchange's CREATE2 pool
 * address. A pool counts as there only when its token0 is the lower of the two tokens (the address belongs to this
 * pair). Null for a token that doesn't answer `decimals()` (not an ERC-20). Throws when the network can't be read.
 */
export async function readV2Pairs(
  client: PublicClient,
  chain: string,
  tokenA: string,
  tokenB: string,
): Promise<{ lookup: PairLookup } | { error: "not-token" }> {
  const a = getAddress(tokenA);
  const b = getAddress(tokenB);
  const exchanges = v2Exchanges(chain);
  const lower = a.toLowerCase() < b.toLowerCase() ? a : b;
  const pools = exchanges.map((ex) => ({ ex, address: v2PairAddress(ex, a, b) }));
  const contracts = [
    { address: a, abi: erc20Abi, functionName: "decimals" },
    { address: a, abi: erc20Abi, functionName: "symbol" },
    { address: b, abi: erc20Abi, functionName: "decimals" },
    { address: b, abi: erc20Abi, functionName: "symbol" },
    ...pools.flatMap(({ ex, address }) =>
      (["getReserves", "token0", "totalSupply"] as const).map((functionName) => ({
        address,
        abi: ex.solidly ? solidlyPairAbi : pairAbi,
        functionName,
      })),
    ),
  ];
  const results = (await client.multicall({ allowFailure: true, contracts: contracts as never[] })) as Result[];
  const value = (i: number): unknown => (results[i]?.status === "success" ? results[i].result : undefined);

  const token = (address: string, i: number): PairToken | null => {
    const decimals = value(i);
    const n = typeof decimals === "number" ? decimals : typeof decimals === "bigint" ? Number(decimals) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > 36) return null;
    return { address, symbol: sanitizeTokenText(value(i + 1), 24), decimals: n };
  };
  const ta = token(a, 0);
  const tb = token(b, 2);
  if (!ta || !tb) return { error: "not-token" };

  const out: PairPool[] = pools.map(({ ex, address }, k) => {
    const base = 4 + k * 3;
    const reserves = value(base) as readonly [bigint, bigint, unknown] | undefined;
    const token0 = value(base + 1);
    const supply = value(base + 2);
    const exists =
      Array.isArray(reserves) &&
      typeof reserves[0] === "bigint" &&
      typeof reserves[1] === "bigint" &&
      typeof token0 === "string" &&
      token0.toLowerCase() === lower.toLowerCase();
    const [r0, r1] = exists ? [reserves[0] as bigint, reserves[1] as bigint] : [null, null];
    const aIsToken0 = lower === a;
    return {
      dexId: ex.id,
      exchange: ex.name,
      address,
      exists,
      reserveA: r0 === null ? null : String(aIsToken0 ? r0 : r1),
      reserveB: r1 === null ? null : String(aIsToken0 ? r1 : r0),
      lpSupply: exists && typeof supply === "bigint" ? String(supply) : null,
    };
  });
  return { lookup: { chain, a: ta, b: tb, pools: out, checkedAt: Date.now() } };
}
