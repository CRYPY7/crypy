import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import type { WalletTransfers } from "@/lib/chains/types";
import type { Transfer } from "@/lib/activity/types";
import { internalTransfersIndexed, parseAlchemyTransfer } from "./activity";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyProvider } from "./providers";

/**
 * Realized profit and loss (F-097), EVM part: a wallet's coin and token transfers between two blocks, oldest first,
 * from Alchemy's transfer index (120 units a page, 1,000 transfers a page, both directions). Internal transfers (a
 * token sold for the chain's own coin) are only indexed on some chains; the answer says so. NFTs are left out.
 */
const PAGE = 1_000;

export async function evmWalletTransfers(
  chain: ChainConfig,
  wallet: string,
  fromBlock: bigint,
  toBlock: bigint,
  maxPages: number,
): Promise<WalletTransfers | null> {
  const provider = alchemyProvider(chain);
  if (!provider) return null;
  const owner = getAddress(wallet.toLowerCase());
  const internalIncluded = internalTransfersIndexed(chain);
  const base = {
    fromBlock: `0x${fromBlock.toString(16)}`,
    toBlock: `0x${toBlock.toString(16)}`,
    category: ["external", ...(internalIncluded ? ["internal"] : []), "erc20"],
    order: "asc",
    excludeZeroValue: true,
    withMetadata: false,
    maxCount: `0x${PAGE.toString(16)}`,
  };
  const side = async (dir: "fromAddress" | "toAddress") => {
    const items: unknown[] = [];
    let pageKey: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const answer = await assetTransfersPage(provider, { ...base, [dir]: owner, ...(pageKey ? { pageKey } : {}) });
      items.push(...answer.transfers);
      pageKey = answer.pageKey;
      if (!pageKey) break;
    }
    return { items, last: pageKey ? null : true };
  };
  const [sent, received] = await Promise.all([side("fromAddress"), side("toAddress")]);
  const seen = new Set<string>();
  const transfers: Omit<Transfer, "valueNowUsd">[] = [];
  for (const raw of [...sent.items, ...received.items]) {
    const t = parseAlchemyTransfer(raw, chain, owner);
    if (!t || t.kind === "nft" || seen.has(t.id)) continue;
    seen.add(t.id);
    transfers.push(t);
  }
  // When one side was cut off, transfers after its last block may be missing on that side: keep only what both
  // sides cover, so a swap is never read with one leg missing.
  const cut = (items: unknown[], done: boolean | null) =>
    done
      ? null
      : Math.max(...items.map((r) => Number.parseInt(String((r as { blockNum?: unknown }).blockNum), 16) || 0));
  const cuts = [cut(sent.items, sent.last), cut(received.items, received.last)].filter((c): c is number => c !== null);
  const upTo = cuts.length ? Math.min(...cuts) : null;
  const kept = upTo === null ? transfers : transfers.filter((t) => t.block < upTo);
  kept.sort((a, b) => a.block - b.block);
  return { transfers: kept, complete: upTo === null, internalIncluded };
}
