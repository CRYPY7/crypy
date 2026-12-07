import "server-only";
import { erc20Abi, getAddress, parseAbi } from "viem";
import type { ChainConfig } from "@/config/chains";
import type { BalancesAtBlock, MovedToken } from "@/lib/chains/types";
import { assetTransfersPage } from "./alchemy-transfers";
import { alchemyProvider, oldStateClient } from "./providers";

/**
 * Portfolio history (F-095), EVM part: a wallet's balances at a past block (one multicall on the old-state node: the
 * coin through Multicall3 and each token's balanceOf), and the tokens it moved since a block (Alchemy's transfer index,
 * one page each way), so tokens sold during the period are counted on the days they were held.
 */
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;
const multicallAbi = parseAbi(["function getEthBalance(address addr) view returns (uint256 balance)"]);
const PAGE = 1_000;

export async function evmBalancesAtBlock(
  chain: ChainConfig,
  wallet: string,
  tokens: string[],
  block: bigint,
): Promise<BalancesAtBlock | null> {
  const client = await oldStateClient(chain);
  if (!client) return null;
  const owner = getAddress(wallet.toLowerCase());
  // One request for the coin and every token (mixed ABIs, so the result is read loosely below).
  const results = (await client.multicall({
    blockNumber: block,
    allowFailure: true,
    contracts: [
      { address: MULTICALL3, abi: multicallAbi, functionName: "getEthBalance" as const, args: [owner] as const },
      ...tokens.map((t) => ({
        address: getAddress(t.toLowerCase()),
        abi: erc20Abi,
        functionName: "balanceOf" as const,
        args: [owner] as const,
      })),
    ] as never,
  })) as { status: "success" | "failure"; result?: unknown }[];
  const out = new Map<string, bigint>();
  tokens.forEach((t, i) => {
    const r = results[i + 1];
    // A token that didn't exist yet at that block fails the call: nothing held.
    if (r?.status === "success" && typeof r.result === "bigint" && r.result > 0n) out.set(t.toLowerCase(), r.result);
  });
  const native = results[0];
  return {
    native: native?.status === "success" && typeof native.result === "bigint" ? native.result : null,
    tokens: out,
  };
}

/** Tokens the wallet sent or received since `fromBlock`; null without the transfer index. */
export async function evmTokensMovedSince(
  chain: ChainConfig,
  wallet: string,
  fromBlock: bigint,
): Promise<{ tokens: MovedToken[]; complete: boolean } | null> {
  const provider = alchemyProvider(chain);
  if (!provider) return null;
  const owner = getAddress(wallet.toLowerCase());
  const base = {
    fromBlock: `0x${fromBlock.toString(16)}`,
    toBlock: "latest",
    category: ["erc20"],
    excludeZeroValue: true,
    withMetadata: false,
    maxCount: `0x${PAGE.toString(16)}`,
  };
  const [sent, received] = await Promise.all([
    assetTransfersPage(provider, { ...base, fromAddress: owner }),
    assetTransfersPage(provider, { ...base, toAddress: owner }),
  ]);
  const found = new Map<string, number | null>();
  for (const raw of [...sent.transfers, ...received.transfers]) {
    const r = raw as { rawContract?: { address?: unknown; decimal?: unknown } };
    const address = typeof r.rawContract?.address === "string" ? r.rawContract.address.toLowerCase() : "";
    if (!/^0x[0-9a-f]{40}$/.test(address)) continue;
    const d = r.rawContract?.decimal;
    const decimals =
      typeof d === "string" && /^0x[0-9a-fA-F]{1,4}$/.test(d) && Number(BigInt(d)) <= 36 ? Number(BigInt(d)) : null;
    if (!found.has(address) || found.get(address) === null) found.set(address, decimals);
  }
  return {
    tokens: [...found].map(([address, decimals]) => ({ address, decimals })),
    complete: !sent.pageKey && !received.pageKey,
  };
}
