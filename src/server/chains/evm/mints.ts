import "server-only";
import { getAddress } from "viem";
import type { ChainConfig } from "@/config/chains";
import type { Mint, MintHistory } from "@/lib/security/mints";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyWithBudget, getEvmClient, logsClient } from "./providers";

/**
 * Mints of a token (F-064): Transfer events from the zero address. Alchemy's Transfers API lists them newest first
 * (one page, MAX_MINTS); without Alchemy, the last RECENT_BLOCKS blocks' events from free nodes.
 */
export const MAX_MINTS = 100;
export const RECENT_BLOCKS = 5_000;
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = `0x${"0".repeat(64)}`;

/** One Alchemy transfer → a mint, or null when malformed or not this token's mint. Exported for tests. */
export function parseMintTransfer(raw: unknown, token: string): Mint | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    hash?: unknown;
    blockNum?: unknown;
    from?: unknown;
    to?: unknown;
    rawContract?: { address?: unknown; value?: unknown };
    metadata?: { blockTimestamp?: unknown };
  };
  const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");
  const [from, to, contract, hash] = [lower(r.from), lower(r.to), lower(r.rawContract?.address), lower(r.hash)];
  if (from !== "0x0000000000000000000000000000000000000000" || contract !== token.toLowerCase()) return null;
  if (!/^0x[0-9a-f]{64}$/.test(hash) || !/^0x[0-9a-f]{40}$/.test(to)) return null;
  const value = r.rawContract?.value;
  const blockNum = r.blockNum;
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value)) return null;
  if (typeof blockNum !== "string" || !/^0x[0-9a-fA-F]{1,16}$/.test(blockNum)) return null;
  const parsed = typeof r.metadata?.blockTimestamp === "string" ? Date.parse(r.metadata.blockTimestamp) : NaN;
  return {
    block: Number(BigInt(blockNum)),
    time: Number.isNaN(parsed) ? null : Math.floor(parsed / 1000),
    to,
    amount: BigInt(value).toString(),
    tx: hash,
  };
}

export async function getEvmMints(chain: ChainConfig, address: string): Promise<MintHistory> {
  const token = getAddress(address.toLowerCase());
  const base = { chain: chain.key, address: token.toLowerCase(), checkedAt: Date.now() };
  const provider = alchemyWithBudget(chain);
  if (provider) {
    const page = await assetTransfersPage(provider, {
      fromBlock: "0x0",
      toBlock: "latest",
      order: "desc",
      category: ["erc20"],
      contractAddresses: [token],
      fromAddress: "0x0000000000000000000000000000000000000000",
      withMetadata: true,
      excludeZeroValue: false,
      maxCount: `0x${MAX_MINTS.toString(16)}`,
    });
    const mints = page.transfers.map((t) => parseMintTransfer(t, token)).filter((m): m is Mint => m !== null);
    return { ...base, mints, coverage: page.pageKey ? "more" : "full" };
  }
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
        topics: [TRANSFER, ZERO_TOPIC],
      },
    ],
  } as never)) as { topics: string[]; data: string; transactionHash: string; blockNumber: string }[];
  const times = new Map<number, number>();
  const blocks = [...new Set(logs.map((l) => Number(BigInt(l.blockNumber))))].slice(-20);
  await Promise.all(
    blocks.map(async (b) => {
      const block = await client.getBlock({ blockNumber: BigInt(b) }).catch(() => null);
      if (block) times.set(b, Number(block.timestamp));
    }),
  );
  const mints: Mint[] = logs
    .filter((l) => l.topics.length === 3 && /^0x[0-9a-fA-F]{1,64}$/.test(l.data))
    .map((l) => {
      const block = Number(BigInt(l.blockNumber));
      return {
        block,
        time: times.get(block) ?? null,
        to: `0x${l.topics[2]!.slice(26)}`.toLowerCase(),
        amount: BigInt(l.data).toString(),
        tx: l.transactionHash.toLowerCase(),
      };
    })
    .sort((a, b) => b.block - a.block)
    .slice(0, MAX_MINTS);
  return { ...base, mints, coverage: "recent", recentBlocks: RECENT_BLOCKS };
}
