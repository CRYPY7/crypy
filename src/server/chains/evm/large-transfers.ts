import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import {
  LARGE_TRANSFER_PAGE,
  type LargeTransfers,
  type TokenTransferRow,
  largestTransfers,
  parseTokenTransfer,
} from "@/lib/security/large-transfers";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyWithBudget, getEvmClient, logsClient } from "./providers";
import { addressLabels } from "./security/address-labels";

/**
 * Large transfers of a token (F-125): its newest transfers from Alchemy's transfer index (1 to 3 pages of 1,000,
 * 120 CU each), keeping the largest. Without Alchemy, the last RECENT_BLOCKS blocks' Transfer events from free nodes.
 * Senders and receivers get labels from CRYPY's own lists (pools, locks, exchanges, known contracts).
 */
export const RECENT_BLOCKS = 1_000;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** Free-node fallback: at most this many events are looked at (busy tokens can have far more). */
const MAX_LOGS = 5_000;

export async function getEvmLargeTransfers(
  chain: ChainConfig,
  address: string,
  pages: number,
): Promise<LargeTransfers> {
  const token = getAddress(address.toLowerCase());
  const base = { chain: chain.key, address: token.toLowerCase(), checkedAt: Date.now() };
  const provider = alchemyWithBudget(chain);
  let rows: TokenTransferRow[] = [];
  let scanned = 0;
  let coverage: LargeTransfers["coverage"] = "pages";
  if (provider) {
    let pageKey: string | undefined;
    for (let i = 0; i < Math.max(1, Math.min(3, pages)); i++) {
      const page = await assetTransfersPage(provider, {
        fromBlock: "0x0",
        toBlock: "latest",
        order: "desc",
        category: ["erc20"],
        contractAddresses: [token],
        withMetadata: true,
        excludeZeroValue: true,
        maxCount: `0x${LARGE_TRANSFER_PAGE.toString(16)}`,
        ...(pageKey ? { pageKey } : {}),
      });
      scanned += page.transfers.length;
      for (const raw of page.transfers) {
        const row = parseTokenTransfer(raw, token);
        if (row) rows.push(row);
      }
      // Keep memory small between pages: only the largest matter.
      rows = largestTransfers(rows);
      pageKey = page.pageKey;
      if (!pageKey) break;
    }
  } else {
    coverage = "recent";
    const client = getEvmClient(chain);
    const head = await client.getBlockNumber();
    const from = head > BigInt(RECENT_BLOCKS) ? head - BigInt(RECENT_BLOCKS) : 0n;
    const logs = (await logsClient(chain).request({
      method: "eth_getLogs",
      params: [
        {
          address: token,
          fromBlock: `0x${from.toString(16)}`,
          toBlock: `0x${head.toString(16)}`,
          topics: [TRANSFER],
        },
      ],
    } as never)) as { topics?: unknown; data?: unknown; transactionHash?: unknown; blockNumber?: unknown }[];
    const recent = Array.isArray(logs) ? logs.slice(-MAX_LOGS) : [];
    scanned = recent.length;
    for (const l of recent) {
      const topics = Array.isArray(l.topics) ? (l.topics as unknown[]) : [];
      if (topics.length !== 3 || typeof l.data !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(l.data)) continue;
      if (typeof l.transactionHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(l.transactionHash)) continue;
      if (typeof l.blockNumber !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(l.blockNumber)) continue;
      const [fromTopic, toTopic] = [topics[1], topics[2]];
      if (typeof fromTopic !== "string" || typeof toTopic !== "string") continue;
      const amount = BigInt(l.data);
      if (amount === 0n) continue;
      rows.push({
        block: Number(BigInt(l.blockNumber)),
        time: null,
        from: `0x${fromTopic.slice(26)}`.toLowerCase(),
        to: `0x${toTopic.slice(26)}`.toLowerCase(),
        amount: amount.toString(),
        tx: l.transactionHash.toLowerCase(),
      });
    }
    rows = largestTransfers(rows);
    const blocks = [...new Set(rows.map((r) => r.block))];
    const times = new Map<number, number>();
    await Promise.all(
      blocks.map(async (b) => {
        const block = await client.getBlock({ blockNumber: BigInt(b) }).catch(() => null);
        if (block) times.set(b, Number(block.timestamp));
      }),
    );
    rows = rows.map((r) => ({ ...r, time: times.get(r.block) ?? null }));
  }
  const parties = [...new Set(rows.flatMap((r) => [r.from, r.to]))];
  const labels = await addressLabels(chain, token, parties).catch(() => new Map());
  return {
    ...base,
    scanned,
    coverage,
    ...(coverage === "recent" ? { recentBlocks: RECENT_BLOCKS } : {}),
    transfers: rows,
    labels: Object.fromEntries([...labels].filter(([a]) => parties.includes(a))),
  };
}
