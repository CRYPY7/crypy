import "server-only";
import { getAddress, zeroAddress } from "viem";
import { getChain } from "@/config/chains";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import { taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { mainPool } from "@/lib/token-creator/onchain";
import { getEvmClient } from "@/server/chains/evm/providers";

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
  pool: { address: string; exchange: string; pairedWith: string; marked: boolean } | null;
}

export async function tokenFacts(
  chainKey: string,
  tokens: { token: string; kind: "standard" | "tax" }[],
): Promise<Map<string, TokenFacts>> {
  const chain = getChain(chainKey);
  const out = new Map<string, TokenFacts>();
  if (!chain || tokens.length === 0) return out;
  const client = getEvmClient(chain);
  const calls = tokens.flatMap(({ token, kind }) => {
    const address = getAddress(token);
    const base = (functionName: "name" | "symbol" | "decimals" | "totalSupply" | "owner") =>
      ({ address, abi: taxTokenAbi, functionName }) as const;
    const pool = mainPool(chain.key, address);
    return [
      base("name"),
      base("symbol"),
      base("decimals"),
      base("totalSupply"),
      base("owner"),
      ...(kind === "tax"
        ? [
            { address, abi: taxTokenAbi, functionName: "tradingOpen" } as const,
            ...(pool ? [{ address, abi: taxTokenAbi, functionName: "isPool", args: [pool.address] } as const] : []),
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
    const pool = mainPool(chain.key, token);
    const trading = kind === "tax" ? take() : null;
    const marked = kind === "tax" && pool ? take() : null;
    const ownerValue = owner?.status === "success" ? String(owner.result) : null;
    out.set(token.toLowerCase(), {
      token: getAddress(token),
      name: name?.status === "success" ? sanitizeTokenText(name.result, 64) : "",
      symbol: symbol?.status === "success" ? sanitizeTokenText(symbol.result, 16) : "",
      decimals: decimals?.status === "success" ? Number(decimals.result) : 18,
      totalSupply: supply?.status === "success" ? String(supply.result) : "0",
      owner: ownerValue && ownerValue !== zeroAddress ? ownerValue : null,
      tradingOpen: trading?.status === "success" ? Boolean(trading.result) : null,
      pool:
        kind === "tax" && pool
          ? { ...pool, marked: marked?.status === "success" ? Boolean(marked.result) : false }
          : null,
    });
  }
  return out;
}
