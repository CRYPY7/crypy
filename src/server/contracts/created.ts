import "server-only";
import type { ChainConfig } from "@/config/chains";
import { getEvmClient } from "@/server/chains/evm/providers";
import { contractAbi } from "@/server/contracts/abi";
import { cachedDeployer } from "@/server/services/lookups";

export interface Created {
  /** Unix seconds, when known. */
  time: number | null;
  creator: string | null;
  tx: string | null;
}

/** When and by whom a contract was created: Sourcify's creation data, else the deployer lookup (both cached). */
export async function contractCreated(chain: ChainConfig, address: string): Promise<Created | null> {
  const found = await contractAbi(chain, address).catch(() => null);
  const creation = found?.status === "verified" ? found.creation : null;
  if (creation?.block) {
    const block = await getEvmClient(chain)
      .getBlock({ blockNumber: BigInt(creation.block) })
      .catch(() => null);
    return { time: block ? Number(block.timestamp) : null, creator: creation.creator, tx: creation.tx };
  }
  const deployer = await cachedDeployer(chain.key, address);
  if (!deployer || deployer.status !== "found") return null;
  return { time: deployer.time, creator: deployer.creator, tx: deployer.tx };
}
