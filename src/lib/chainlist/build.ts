/**
 * Add Network (task 7): turns the public chain list (ethereum-lists/chains, MIT licence, published at
 * chainid.network/chains.json) into the compact list CRYPY ships. Run by scripts/refresh-evm-chains.mjs; the result
 * is a file in this repository, never read live on a visit. Third-party data: every field is checked and cleaned.
 *
 * Kept: active chains with at least one https node that needs no key (no `${...}` placeholder) and one https
 * explorer. Left out: chains marked deprecated, chains flagged by the list (`redFlags`, e.g. a reused chain ID).
 * Plain TypeScript without path aliases, so Node can run it from the script.
 */

export interface ChainEntry {
  /** EVM chain ID. */
  id: number;
  name: string;
  /** URL-safe name (popular chains get a page: /tools/add-network/<slug>). */
  slug: string;
  short: string;
  currency: { name: string; symbol: string; decimals: number };
  /** https nodes without keys, in the list's order (at most MAX_RPCS). */
  rpcs: string[];
  explorers: { name: string; url: string }[];
  testnet: boolean;
  /** A layer 2 (the list's `parent.type` is "L2"). */
  l2: boolean;
  /** Rank among the popular chains (1 = first), when it is one. */
  popular?: number;
}

/** The source, credited on the pages (MIT licence: see public/data/evm-chains.LICENSE.txt). */
export const CHAINLIST_SOURCE = { name: "ethereum-lists/chains", url: "https://github.com/ethereum-lists/chains" };

export const MAX_RPCS = 8;
export const MAX_EXPLORERS = 3;

/**
 * The popular chains, in order: the 50 that get their own page. Chosen by CRYPY from widely used mainnets (total value
 * on-chain and wallet support), not from the list itself; kept here so a refresh doesn't change the pages.
 */
export const POPULAR_CHAIN_IDS = [
  1, 56, 8453, 42161, 137, 10, 43114, 59144, 324, 534352, 5000, 100, 146, 250, 25, 1284, 42220, 8217, 204, 169, 7777777,
  34443, 252, 1088, 2222, 1313161554, 196, 1116, 4200, 60808, 167000, 480, 130, 80094, 1329, 2741, 57073, 81457, 1101,
  288, 30, 42170, 40, 7000, 1135, 1868, 143, 50, 14, 61,
] as const;

/** CRYPY's own networks keep the page names used elsewhere on the site (config/seo-pages.ts chainSlugs; unit-tested). */
export const SLUG_OVERRIDES: Readonly<Record<number, string>> = {
  1: "ethereum",
  56: "bnb-chain",
  8453: "base",
  42161: "arbitrum",
  137: "polygon",
  10: "optimism",
  43114: "avalanche",
  59144: "linea",
};

/**
 * Test networks, by name (the list has no field for it; a faucet alone doesn't tell: many mainnets list one for gas).
 */
const TESTNET =
  /\b(test\w*|devnet|sepolia|goerli|g(ö|oe)rli|holesky|hoodi|amoy|fuji|chapel|ropsten|rinkeby|kovan|mumbai|alfajores|baklava|staging|sandbox|previewnet|apothem|moonbase|sparknet|puppynet)\b/i;

/** Text from the list: control and direction-changing characters removed, spaces collapsed, length limited. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * An https URL a wallet can use as it is: no `${KEY}` placeholder, no user name or password in it, a real host name
 * (not an IP address or a local name). Returns the URL without a trailing slash, or null.
 */
export function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300 || /\$\{|[\s<>"'`]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host)) return null;
  return url.href.replace(/\/$/, "");
}

export function slugFor(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\bmainnet\b/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "chain"
  );
}

interface RawChain {
  name?: unknown;
  title?: unknown;
  chainId?: unknown;
  shortName?: unknown;
  status?: unknown;
  redFlags?: unknown;
  rpc?: unknown;
  explorers?: unknown;
  nativeCurrency?: { name?: unknown; symbol?: unknown; decimals?: unknown };
  parent?: { type?: unknown };
}

/** One chain from the list, or null when it is left out (see the file's comment). */
export function cleanChain(raw: unknown, popular: readonly number[] = POPULAR_CHAIN_IDS): ChainEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as RawChain;
  const id = c.chainId;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  if (c.status === "deprecated") return null;
  if (Array.isArray(c.redFlags) && c.redFlags.length > 0) return null;
  // "Sonic Mainnet" → "Sonic": shorter, and how wallets usually show it.
  const name = cleanText(c.name, 60).replace(/(?<=\S{3})\s+mainnet$/i, "");
  if (!name) return null;
  const rpcs = [
    ...new Set((Array.isArray(c.rpc) ? c.rpc : []).map(cleanUrl).filter((u): u is string => u !== null)),
  ].slice(0, MAX_RPCS);
  if (rpcs.length === 0) return null;
  const explorers = (Array.isArray(c.explorers) ? c.explorers : [])
    .map((e: { name?: unknown; url?: unknown }) => ({ name: cleanText(e?.name, 40), url: cleanUrl(e?.url) }))
    .filter((e): e is { name: string; url: string } => e.url !== null)
    .slice(0, MAX_EXPLORERS)
    .map((e) => ({ name: e.name || new URL(e.url).hostname, url: e.url }));
  if (explorers.length === 0) return null;
  const decimals = c.nativeCurrency?.decimals;
  const symbol = cleanText(c.nativeCurrency?.symbol, 12);
  if (!symbol || typeof decimals !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > 36)
    return null;
  const rank = popular.indexOf(id);
  const testnet = TESTNET.test(`${name} ${cleanText(c.title, 80)}`);
  return {
    id,
    name,
    slug: SLUG_OVERRIDES[id] ?? slugFor(name),
    short: cleanText(c.shortName, 30),
    currency: { name: cleanText(c.nativeCurrency?.name, 40) || symbol, symbol, decimals },
    rpcs,
    explorers,
    testnet,
    l2: c.parent?.type === "L2",
    ...(rank >= 0 ? { popular: rank + 1 } : {}),
  };
}

/**
 * The whole list: cleaned, one entry per chain ID (the first one wins), popular chains first, then by name. Slugs are
 * made unique by adding the chain ID where two chains would share one.
 */
export function buildChainList(raw: unknown, popular: readonly number[] = POPULAR_CHAIN_IDS): ChainEntry[] {
  if (!Array.isArray(raw)) throw new Error("chain list: expected an array");
  const byId = new Map<number, ChainEntry>();
  for (const item of raw) {
    const chain = cleanChain(item, popular);
    if (chain && !byId.has(chain.id)) byId.set(chain.id, chain);
  }
  const list = [...byId.values()].sort(
    (a, b) => (a.popular ?? 1e9) - (b.popular ?? 1e9) || a.name.localeCompare(b.name) || a.id - b.id,
  );
  const seen = new Set<string>(Object.values(SLUG_OVERRIDES));
  for (const chain of list) {
    if (SLUG_OVERRIDES[chain.id]) continue;
    if (seen.has(chain.slug)) chain.slug = `${chain.slug}-${chain.id}`;
    seen.add(chain.slug);
  }
  return list;
}
