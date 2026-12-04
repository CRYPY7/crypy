/**
 * Approval history against real chain data, without Alchemy: recent Approval events of a busy token, read from free
 * nodes, then the same transactions' receipts read the way the service reads them and decoded by
 * lib/approvals/history.ts. Run with:  LIVE=1 pnpm test tests/unit/approval-history-live.test.ts
 */
import { describe, expect, it, vi } from "vitest";
import { parseAbiItem } from "viem";
import { getChain } from "@/config/chains";
import { PERMIT2_CONTRACTS } from "@/config/known-contracts";
import { type RawLog, readApprovalLogs } from "@/lib/approvals/history";
import { getEvmClient } from "@/server/chains/evm/providers";

vi.mock("next/cache", () => ({ cacheLife: () => {} }));

const live = process.env.LIVE === "1";
const approval = parseAbiItem("event Approval(address indexed owner, address indexed spender, uint256 value)");

const CASES = [
  { chain: "ethereum", token: "0xdAC17F958D2ee523a2206206994597C13D831ec7", blocks: 30n },
  { chain: "bsc", token: "0x55d398326f99059fF775485246999027B3197955", blocks: 200n },
] as const;

describe.skipIf(!live)("approval history decoding on real receipts", () => {
  for (const c of CASES) {
    it(`${c.chain}: every Approval of the owner found in its transaction's receipt`, async () => {
      const client = getEvmClient(getChain(c.chain)!);
      const head = await client.getBlockNumber();
      const logs = await client.getLogs({
        address: c.token,
        event: approval,
        fromBlock: head - c.blocks,
        toBlock: head,
      });
      expect(logs.length, "approvals in the window").toBeGreaterThan(0);
      for (const log of logs.slice(0, 5)) {
        const receipt = (await client.request({
          method: "eth_getTransactionReceipt",
          params: [log.transactionHash!],
        })) as { logs: { address: string; topics: string[]; data: string; logIndex: string }[] };
        const raw: RawLog[] = receipt.logs.map((l) => ({ ...l, logIndex: Number(l.logIndex) }));
        const events = readApprovalLogs(
          raw,
          log.args.owner!,
          { chain: c.chain, tx: log.transactionHash!, block: Number(log.blockNumber), time: null, ownTx: true },
          [...PERMIT2_CONTRACTS],
        );
        const match = events.find((e) => e.logIndex === log.logIndex && e.kind === "token");
        expect(match, log.transactionHash!).toBeTruthy();
        expect(match!.token).toBe(c.token.toLowerCase());
        expect(match!.spender).toBe(log.args.spender!.toLowerCase());
        expect(match!.amount).toBe(log.args.value!.toString());
      }
    }, 90_000);
  }
});
