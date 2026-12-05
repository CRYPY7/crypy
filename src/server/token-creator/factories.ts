import "server-only";
import { getChain } from "@/config/chains";
import { type TokenKind, factoryFor, lockFor } from "@/config/token-creator";
import { standardFactoryAbi } from "@/lib/token-creator/abi.generated";
import { getEvmClient } from "@/server/chains/evm/providers";
import { memoCache } from "@/server/memo";

/**
 * What a CRYPY factory says right now: its fee (wei), whether new creations are paused, and whether Pro passes are on
 * (a pass signer is set). Read from the chain through the provider rotation; kept 60 seconds (the fee can only change
 * through the 48-hour timelock, a pause is shown within a minute and the simulation catches it anyway).
 */
export interface FactoryState {
  fee: string;
  maxFee: string;
  paused: boolean;
  passSigner: string | null;
}

const memo = memoCache<FactoryState | null>(32);

/** The same for a factory or for the Token and LP Lock (both share CrypyFeeBase, so the same reads apply). */
export function factoryState(chainKey: string, kind: TokenKind | "lock"): Promise<FactoryState | null> {
  const chain = getChain(chainKey);
  const factory = kind === "lock" ? lockFor(chainKey) : factoryFor(chainKey, kind);
  if (!chain || !factory) return Promise.resolve(null);
  return memo.remember(
    `${chain.key}|${kind}`,
    async () => {
      const client = getEvmClient(chain);
      const read = (functionName: "fee" | "maxFee" | "creationPaused" | "passSigner") => ({
        address: factory,
        abi: standardFactoryAbi,
        functionName,
      });
      const [fee, maxFee, paused, passSigner] = await client.multicall({
        contracts: [read("fee"), read("maxFee"), read("creationPaused"), read("passSigner")],
        allowFailure: false,
      });
      return {
        fee: String(fee),
        maxFee: String(maxFee),
        paused: Boolean(paused),
        passSigner: /^0x0{40}$/i.test(String(passSigner)) ? null : String(passSigner),
      };
    },
    60_000,
  );
}

/** Test helper. */
export function clearFactoryState(): void {
  memo.clear();
}
