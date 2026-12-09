import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getChainByEvmId } from "@/config/chains";
import type { ChainEntry } from "@/lib/chainlist/build";
import popularFile from "@/data/evm-chains-popular.json";

/** The 50 popular chains (bundled with the server code; their pages and the "Popular" row). */
export const popularChains = (popularFile as { chains: ChainEntry[]; at: string }).chains;
export const chainListDate = (popularFile as { at: string }).at;

export function popularBySlug(slug: string): ChainEntry | undefined {
  return popularChains.find((c) => c.slug === slug);
}

let full: Promise<ChainEntry[]> | null = null;

/** The whole list (public/data/evm-chains.json), read once from disk. */
export function fullChainList(): Promise<ChainEntry[]> {
  full ??= readFile(join(process.cwd(), "public", "data", "evm-chains.json"), "utf8")
    .then((text) => (JSON.parse(text) as { chains: ChainEntry[] }).chains)
    .catch((error) => {
      full = null;
      throw error;
    });
  return full;
}

/**
 * The nodes CRYPY may check for a chain: those in the bundled list, plus CRYPY's own public nodes for the networks it
 * supports. Nothing else is ever contacted (the check can't be pointed at another address).
 */
export async function knownRpcs(chainId: number): Promise<Set<string>> {
  const own = getChainByEvmId(chainId)?.publicRpcUrls ?? [];
  const listed = (await fullChainList()).find((c) => c.id === chainId)?.rpcs ?? [];
  return new Set([...own.map((u) => u.replace(/\/$/, "")), ...listed]);
}
