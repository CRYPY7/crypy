/**
 * Add Network (task 7): search and filters over the chain list. Pure and unit-tested.
 * Typing a number finds that chain ID first ("56" → BNB Smart Chain), then IDs starting with it; words match the
 * name, the short name or the coin's symbol.
 */
import type { ChainEntry } from "./build";

export const CHAIN_FILTERS = ["all", "popular", "supported", "mainnets", "testnets", "l2"] as const;
export type ChainFilter = (typeof CHAIN_FILTERS)[number];

export interface ChainQuery {
  text: string;
  filter: ChainFilter;
  /** Show test networks outside the "Testnets" filter. */
  testnets: boolean;
}

function score(chain: ChainEntry, text: string): number {
  if (!text) return 1;
  if (/^\d+$/.test(text)) {
    const id = String(chain.id);
    if (id === text) return 100;
    if (id.startsWith(text)) return 50 - Math.min(40, id.length - text.length);
  }
  const words = text.split(/\s+/).filter(Boolean);
  const name = chain.name.toLowerCase();
  const symbol = chain.currency.symbol.toLowerCase();
  const short = chain.short.toLowerCase();
  let total = 0;
  for (const word of words) {
    if (symbol === word || short === word) total += 30;
    else if (name.startsWith(word)) total += 20;
    else if (name.split(/[\s-]+/).some((part) => part.startsWith(word))) total += 15;
    else if (name.includes(word) || symbol.startsWith(word) || short.startsWith(word)) total += 5;
    else return 0;
  }
  return total;
}

/** Chains matching the query, best first (popular chains first among equals). */
export function searchChains(
  list: readonly ChainEntry[],
  query: ChainQuery,
  supported: ReadonlySet<number>,
): ChainEntry[] {
  const text = query.text.trim().toLowerCase().slice(0, 60);
  const out: { chain: ChainEntry; score: number }[] = [];
  for (const chain of list) {
    if (query.filter === "popular" && !chain.popular) continue;
    if (query.filter === "supported" && !supported.has(chain.id)) continue;
    if (query.filter === "mainnets" && chain.testnet) continue;
    if (query.filter === "testnets" && !chain.testnet) continue;
    if (query.filter === "l2" && !chain.l2) continue;
    // A chain ID typed exactly is always shown, even a test network.
    if (chain.testnet && !query.testnets && query.filter !== "testnets" && String(chain.id) !== text) continue;
    const s = score(chain, text);
    if (s > 0) out.push({ chain, score: s });
  }
  return out
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(supported.has(b.chain.id)) - Number(supported.has(a.chain.id)) ||
        (a.chain.popular ?? 1e9) - (b.chain.popular ?? 1e9) ||
        a.chain.name.localeCompare(b.chain.name),
    )
    .map((x) => x.chain);
}

/** Reads ?search= and ?chain= from a page address (share links fill the search or select a chain, never add one). */
export function chainLinkParams(search: string): { text: string; chain: number | null } {
  const params = new URLSearchParams(search);
  const chain = Number(params.get("chain"));
  return {
    text: (params.get("search") ?? "").slice(0, 60),
    chain: Number.isSafeInteger(chain) && chain > 0 ? chain : null,
  };
}
