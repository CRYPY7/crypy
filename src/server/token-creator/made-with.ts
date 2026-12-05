import "server-only";
import { getChain } from "@/config/chains";
import { configuredFactories } from "@/config/token-creator";
import { taxTokenAbi } from "@/lib/token-creator/abi.generated";
import { matchesTemplate } from "@/lib/token-creator/onchain";
import { getEvmClient } from "@/server/chains/evm/providers";
import { memoCache } from "@/server/memo";
import templates from "./templates.generated.json";
import { findCreated } from "./store";

/**
 * The scanner's "Made with CRYPY Token Creator" line. Shown only when BOTH hold, each checked on-chain:
 *  1. a TokenCreated event from one of CRYPY's configured factories names this token (saved from the chain by
 *     reader.ts; never from a browser's word), and
 *  2. the token's runtime code is the template's, byte for byte apart from constructor-set immutable values.
 * It is a fact about the code, not an endorsement: the page wording says so, and every normal check still runs.
 */
export interface MadeWithCrypy {
  kind: "standard" | "tax";
  /** Capped supply (the owner could mint up to the cap) rather than fixed; read from the token. */
  capped: boolean;
  burnable: boolean;
  txHash: string;
}

const memo = memoCache<MadeWithCrypy | null>(2_000);

export function madeWithCrypy(chainKey: string, token: string): Promise<MadeWithCrypy | null> {
  const chain = getChain(chainKey);
  // No factory on this chain: nothing to check, no request made.
  if (!chain || !configuredFactories().some((f) => f.chain === chain.key)) return Promise.resolve(null);
  return memo.remember(
    `${chain.key}|${token.toLowerCase()}`,
    async (life) => {
      const row = await findCreated(chain.key, token);
      if (!row) {
        life.set({ revalidate: 300 });
        return null;
      }
      const template = templates.templates[row.kind === "tax" ? "CRYPY_TAX_V1" : "CRYPY_STANDARD_V1"];
      const client = getEvmClient(chain);
      const address = row.token as `0x${string}`;
      const code = await client.getCode({ address });
      if (!code || !matchesTemplate(code, template)) {
        life.set({ revalidate: 3600 });
        return null;
      }
      const [cap, initial, burnable] = await client.multicall({
        contracts: [
          { address, abi: taxTokenAbi, functionName: "cap" },
          { address, abi: taxTokenAbi, functionName: "initialSupply" },
          { address, abi: taxTokenAbi, functionName: "burnable" },
        ],
        allowFailure: false,
      });
      // The code and these values never change (set once by the constructor).
      life.set({ revalidate: 86_400 });
      return { kind: row.kind as "standard" | "tax", capped: cap > initial, burnable, txHash: row.txHash };
    },
    300_000,
  );
}
