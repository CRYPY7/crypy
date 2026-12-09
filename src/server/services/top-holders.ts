import "server-only";
import { erc20Abi } from "viem";
import type { ChainConfig } from "@/config/chains";
import { type ListedHolder, rowsFromGoPlus } from "@/lib/holder-snapshot/fallback";
import { archiveClient, getEvmClient } from "@/server/chains/evm/providers";
import { addressLabels } from "@/server/chains/evm/security/address-labels";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { typesAt } from "@/server/holder-snapshot/service";
import { memoCache } from "@/server/memo";
import { goPlusTokenWithHolders } from "@/server/security/external";

export type GoPlusHoldersAnswer =
  | {
      status: "ok";
      source: "goplus";
      /** When GoPlus made its list (ms). */
      listedAt: number;
      /** Block the balances were read at. */
      block: string;
      holderCount: number | null;
      /** Total supply at the block (raw), null when it couldn't be read. */
      supply: string | null;
      token: { symbol: string | null; name: string | null; decimals: number } | null;
      rows: ListedHolder[];
    }
  /** GoPlus has no list for this token now (not indexed, busy or down). */
  | { status: "unavailable" };

const memo = memoCache<GoPlusHoldersAnswer>(1_000);

/**
 * Top holders for tokens too big for a Holder Snapshot (task 8): GoPlus's list of the largest holders, from the same
 * cached answer the token's security check uses (no extra GoPlus call in the normal case), with every balance, the
 * supply and the account types read from the chain in one block (a multicall and a few reads on the free nodes).
 * Never charges a daily snapshot. Kept a minute.
 *
 * With `at` (task 8b, Holder Snapshot at a past block for tokens too big to replay): the same list of today's largest
 * holders, with their balances and the supply read at that block from an archive node (Alchemy). It is not the list of
 * that day's largest holders, and the page says so. The caller decides who may use it and counts it.
 */
export function goPlusTopHolders(chain: ChainConfig, token: string, at?: bigint): Promise<GoPlusHoldersAnswer> {
  return memo.remember(
    `${chain.key}|${token.toLowerCase()}|${at ?? "now"}`,
    async (life) => {
      const goplus = await goPlusTokenWithHolders(chain.evmChainId, token);
      const list = goplus.status === "ok" ? goplus.holders : undefined;
      if (goplus.status !== "ok" || !list || list.holders.length === 0) {
        life.set({ revalidate: 30 });
        return { status: "unavailable" };
      }
      const client = at === undefined ? getEvmClient(chain) : archiveClient(chain);
      if (!client) {
        life.set({ revalidate: 30 });
        return { status: "unavailable" };
      }
      const block = at ?? (await client.getBlockNumber());
      const leads = list.holders;
      const [supply, reads] = await Promise.all([
        client
          .readContract({
            address: token as `0x${string}`,
            abi: erc20Abi,
            functionName: "totalSupply",
            blockNumber: block,
          })
          .catch(() => null),
        client.multicall({
          allowFailure: true,
          blockNumber: block,
          contracts: leads.map((h) => ({
            address: token as `0x${string}`,
            abi: erc20Abi,
            functionName: "balanceOf" as const,
            args: [h.address as `0x${string}`] as const,
          })),
        }),
      ]);
      const value = (i: number) => (reads[i]?.status === "success" ? (reads[i]!.result as bigint) : null);
      const [types, labels, details] = await Promise.all([
        typesAt(
          client,
          leads.map((h) => h.address),
          block,
        ).catch(() => leads.map(() => null)),
        addressLabels(
          chain,
          token,
          leads.map((h) => h.address),
        ).catch(() => new Map()),
        evmTokenDetails(getEvmClient(chain), chain.key, [token])
          .then((m) => m.get(token.toLowerCase()) ?? null)
          .catch(() => null),
      ]);
      const rows = rowsFromGoPlus({
        leads,
        balances: leads.map((_, i) => value(i)),
        supply,
        types,
        labels,
        owner: list.owner,
        creator: list.creator,
      });
      return {
        status: "ok",
        source: "goplus",
        listedAt: goplus.facts.fetchedAt,
        block: block.toString(),
        holderCount: goplus.facts.holders?.count ?? null,
        supply: supply === null ? null : supply.toString(),
        token: details ? { symbol: details.symbol, name: details.name, decimals: details.decimals } : null,
        rows,
      };
    },
    at === undefined ? 60_000 : 60 * 60_000,
  );
}
