import "server-only";
import { cacheLife } from "next/cache";
import { getAddress } from "viem";
import { normalize } from "viem/ens";
import { getChain } from "@/config/chains";
import { isEnsName } from "@/lib/search/classify";
import { getEvmClient } from "@/server/chains/evm/providers";

/**
 * ENS (F-247, F-248), read from the ENS Universal Resolver on Ethereum through CRYPY's usual providers.
 *
 *  - name → address: what a `.eth` name points to for Ethereum addresses (coin type 60), the same answer wallets use.
 *  - address → name: the address's primary name. The resolver only returns it when the name also points back to the
 *    address (forward-verified), so a name someone set up to imitate another wallet is never shown.
 *
 * A name is a pointer its owner can change at any time: pages show the address it resolves to now.
 */
export type EnsForward =
  { status: "found"; name: string; address: string } | { status: "not-found"; name: string } | { status: "invalid" };

const MAX_NAME = 255;

/** The normalized form (ENSIP-15) of a `.eth` name, or null when it can't be a valid name. */
export function normalizeEnsName(raw: string): string | null {
  const text = raw.trim();
  if (text.length > MAX_NAME || !isEnsName(text)) return null;
  try {
    const name = normalize(text);
    return name.endsWith(".eth") && name.length > 4 ? name : null;
  } catch {
    return null;
  }
}

function ethereum() {
  const chain = getChain("ethereum");
  if (!chain) throw new Error("Ethereum is not configured");
  return getEvmClient(chain);
}

/** Throws when Ethereum can't be reached (an error is never cached as "not found"). */
export async function ensAddressOf(raw: string): Promise<EnsForward> {
  const name = normalizeEnsName(raw);
  if (!name) return { status: "invalid" };
  return cachedForward(name);
}

async function cachedForward(name: string): Promise<EnsForward> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const address = await ethereum().getEnsAddress({ name });
  return address ? { status: "found", name, address: getAddress(address) } : { status: "not-found", name };
}

/** The address's primary ENS name, or null when it has none. Throws when Ethereum can't be reached. */
export async function ensNameOf(address: string): Promise<string | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 3600, expire: 86_400 });
  const name = await ethereum().getEnsName({ address: getAddress(address) });
  // A name that isn't already in normalized form could hide look-alike characters: not shown (ENSIP-15 advice).
  return name && normalizeEnsName(name) === name ? name : null;
}
