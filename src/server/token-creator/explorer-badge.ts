import "server-only";
import { cacheLife } from "next/cache";
import { deploymentFor } from "@/config/token-creator";
import { etherscanSource } from "@/server/contracts/etherscan";

const BSC_CHAIN_ID = 56;

/**
 * Homepage "Launch a token safely": whether every CRYPY platform contract on BNB Chain (both factories, the lock and
 * the timelock) is verified on BscScan, checked with Etherscan API V2 getsourcecode (chainid 56). True only when all
 * four answer "verified"; any "missing", "unknown" (no key, busy, outage) or error gives false, and the page then says
 * "verified on Sourcify" only. A day's cache when verified; a few minutes otherwise, so an outage isn't kept.
 */
export async function platformVerifiedOnBscScan(): Promise<boolean> {
  "use cache";
  const d = deploymentFor("bsc");
  const addresses = d ? [d.standardFactory, d.taxFactory, d.lock, d.timelock].filter((a) => a !== "") : [];
  if (addresses.length !== 4) {
    cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
    return false;
  }
  try {
    const answers = await Promise.all(addresses.map((a) => etherscanSource(BSC_CHAIN_ID, a)));
    const all = answers.every((a) => a.status === "verified");
    cacheLife(
      all ? { stale: 3600, revalidate: 86_400, expire: 172_800 } : { stale: 300, revalidate: 300, expire: 3600 },
    );
    return all;
  } catch {
    cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
    return false;
  }
}
