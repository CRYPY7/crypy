import "server-only";
import { type PublicClient, getAddress, parseAbi, toFunctionSelector } from "viem";
import type { LimitValues } from "@/lib/security/types";
import { selectorsIn } from "./bytecode";

/**
 * Current max-transaction and max-wallet values (F-053 follow-up). Many tokens expose them through public getters with
 * well-known names; a getter is read only when its selector is in the token's (or its implementation's) compiled code.
 * The value is read from the chain; what it means is taken from the getter's name (heuristic). One multicall, only
 * for tokens that have such a getter.
 */
const MAX_TX = [
  "_maxTxAmount",
  "maxTxAmount",
  "maxTransactionAmount",
  "_maxTransactionAmount",
  "maxTxnAmount",
  "maxTx",
] as const;
const MAX_WALLET = [
  "_maxWalletSize",
  "maxWalletSize",
  "maxWallet",
  "_maxWalletAmount",
  "maxWalletAmount",
  "_maxWalletToken",
  "maxWalletToken",
  "maxWalletBalance",
] as const;

const selectorOf = (name: string) => toFunctionSelector(`${name}()`);
const SELECTORS = new Map<string, string>([...MAX_TX, ...MAX_WALLET].map((name) => [name, selectorOf(name)]));

/** The getters present in any of the codes, first match per kind in the lists' order. */
export function limitGetters(codes: readonly string[]): { maxTx: string | null; maxWallet: string | null } {
  const found = new Set<string>();
  for (const code of codes) for (const s of selectorsIn(code)) found.add(s);
  const first = (names: readonly string[]) => names.find((n) => found.has(SELECTORS.get(n)!)) ?? null;
  return { maxTx: first(MAX_TX), maxWallet: first(MAX_WALLET) };
}

export async function readLimitValues(
  client: PublicClient,
  token: string,
  codes: readonly string[],
): Promise<LimitValues | null> {
  const getters = limitGetters(codes);
  const names = [getters.maxTx, getters.maxWallet].filter((n): n is string => n !== null);
  if (names.length === 0) return null;
  const results = await client.multicall({
    allowFailure: true,
    contracts: names.map((name) => ({
      address: getAddress(token),
      abi: parseAbi([`function ${name}() view returns (uint256)`]),
      functionName: name,
    })) as never[],
  });
  const value = (name: string | null) => {
    if (!name) return null;
    const r = results[names.indexOf(name)] as { status: string; result?: unknown } | undefined;
    return r?.status === "success" && typeof r.result === "bigint" ? { getter: name, raw: r.result.toString() } : null;
  };
  const out = { maxTx: value(getters.maxTx), maxWallet: value(getters.maxWallet) };
  return out.maxTx || out.maxWallet ? out : null;
}
