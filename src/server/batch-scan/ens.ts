import "server-only";
import { getAddress } from "viem";
import { getChain } from "@/config/chains";
import { getEvmClient } from "@/server/chains/evm/providers";
import { memoCache } from "@/server/memo";
import { normalizeEnsName } from "@/server/services/ens";

/**
 * Primary ENS names for a list of addresses (Batch Balance Scanner). Each name comes from the ENS Universal Resolver
 * on Ethereum, which only answers when the name also points back to the address (forward-verified); the calls run
 * together and the client batches them into multicalls. A name that isn't in ENSIP-15 normalized form is left out
 * (look-alike characters). Kept in memory for an hour.
 */
const memo = memoCache<string | null>(50_000);
const LIFE_MS = 3_600_000;

export class EnsUnavailable extends Error {}

export async function ensNames(addresses: readonly string[]): Promise<Record<string, string | null>> {
  const chain = getChain("ethereum");
  if (!chain) throw new EnsUnavailable();
  const client = getEvmClient(chain);
  const list = [...new Set(addresses.map((a) => getAddress(a)))];
  const settled = await Promise.allSettled(
    list.map((address) =>
      memo.remember(
        address.toLowerCase(),
        async () => {
          const name = await client.getEnsName({ address });
          return name && normalizeEnsName(name) === name ? name : null;
        },
        LIFE_MS,
      ),
    ),
  );
  // One failed lookup is shown as "no name"; all of them failing means Ethereum couldn't be reached.
  if (list.length > 0 && settled.every((r) => r.status === "rejected")) throw new EnsUnavailable();
  const out: Record<string, string | null> = {};
  list.forEach((address, i) => {
    const r = settled[i]!;
    out[address.toLowerCase()] = r.status === "fulfilled" ? r.value : null;
  });
  return out;
}
