import "server-only";
import { type Hex, getAddress, pad } from "viem";
import type { ChainConfig } from "@/config/chains";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyWithBudget, logsClient } from "./providers";

/**
 * Transactions in which a token recently moved in or out of a shared pool contract (Uniswap v4's PoolManager,
 * Balancer's Vault): pools of those designs have no contract of their own per pair, so a token's recent pools are
 * found from these transactions' events. Alchemy's transfer index (2 pages, 240 CU), or without it the last few
 * thousand blocks of logs.
 */
const RECENT_TRANSFERS = 20;
const LOG_BLOCKS = 3_000n;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Hashes of the token's newest transfers to or from `holder`, newest first; null when they can't be searched. */
export async function recentTransferHashes(
  chain: ChainConfig,
  token: string,
  holder: string,
): Promise<string[] | null> {
  const provider = alchemyWithBudget(chain);
  if (provider) {
    const base = {
      category: ["erc20"],
      contractAddresses: [token],
      order: "desc",
      excludeZeroValue: true,
      withMetadata: false,
      maxCount: `0x${RECENT_TRANSFERS.toString(16)}`,
    };
    const pages = await Promise.all([
      assetTransfersPage(provider, { ...base, fromAddress: holder }),
      assetTransfersPage(provider, { ...base, toAddress: holder }),
    ]);
    const list = pages
      .flatMap((p) => p.transfers)
      .map((t) => t as { hash?: unknown; blockNum?: unknown })
      .filter((t) => typeof t.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(t.hash))
      .sort((a, b) => Number.parseInt(String(b.blockNum), 16) - Number.parseInt(String(a.blockNum), 16));
    return [...new Set(list.map((t) => String(t.hash)))];
  }
  const client = logsClient(chain);
  const head = await client.getBlockNumber();
  const range = { fromBlock: `0x${(head > LOG_BLOCKS ? head - LOG_BLOCKS : 0n).toString(16)}`, toBlock: "latest" };
  const pm = pad(getAddress(holder) as Hex);
  const sides = await Promise.all(
    [
      [TRANSFER_TOPIC, pm, null],
      [TRANSFER_TOPIC, null, pm],
    ].map(
      (topics) =>
        client.request({
          method: "eth_getLogs",
          params: [{ address: getAddress(token), ...range, topics } as never],
        }) as Promise<{ transactionHash: string; blockNumber: string }[]>,
    ),
  );
  return [
    ...new Set(
      sides
        .flat()
        .sort((a, b) => Number.parseInt(b.blockNumber, 16) - Number.parseInt(a.blockNumber, 16))
        .map((l) => l.transactionHash),
    ),
  ];
}
