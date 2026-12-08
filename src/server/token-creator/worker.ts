import "server-only";
import { configuredFactories, configuredLocks } from "@/config/token-creator";
import { indexLocks } from "@/server/token-lock/reader";
import { tcChain } from "./networks";
import { indexChain } from "./reader";
import { requeueExplorer } from "./store";
import { verificationRound } from "./verify";
import { explorerVerifyOn } from "./view";

/** A network the server works on now (test networks only with TOKEN_CREATOR_TESTNETS=on). */
const inUse = (chain: string) => tcChain(chain) !== null;

/**
 * One Token Creator round of the background worker (every minute, owner process only): read new TokenCreated events
 * from CRYPY's factories, then work through due source verifications (at most 5 tokens a round). Does nothing until a
 * factory address is configured (config/token-creator.ts). Also reads new events of CRYPY's lock contracts (lock
 * history), once a lock address is configured.
 */
export async function tokenCreatorRound(): Promise<{ found: number; verified: number; errors: string[] }> {
  const chains = [...new Set(configuredFactories().map((f) => f.chain))].filter(inUse);
  const lockChains = configuredLocks()
    .map((l) => l.chain)
    .filter(inUse);
  if (chains.length === 0 && lockChains.length === 0) return { found: 0, verified: 0, errors: [] };
  const errors: string[] = [];
  let found = 0;
  for (const chain of lockChains) {
    try {
      await indexLocks(chain);
    } catch {
      errors.push(`${chain}: lock events not read`);
    }
  }
  for (const chain of chains) {
    try {
      found += await indexChain(chain);
    } catch {
      errors.push(`${chain}: events not read`);
    }
  }
  let verified = 0;
  if (chains.length === 0) return { found, verified, errors };
  try {
    // Tokens created before explorer verification was turned on get it too (one cheap update; none left after that).
    if (explorerVerifyOn()) await requeueExplorer();
    verified = await verificationRound();
  } catch {
    errors.push("verification round failed");
  }
  return { found, verified, errors };
}

export function tokenCreatorConfigured(): boolean {
  return configuredFactories().some((f) => inUse(f.chain)) || configuredLocks().some((l) => inUse(l.chain));
}
