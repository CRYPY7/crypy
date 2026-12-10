/**
 * Wallet Statement live (LIVE=1 with ALCHEMY_API_KEY loaded, e.g. `node --env-file=.env.local`): real wallets picked
 * from recent blocks on Ethereum and BNB Chain; each statement's calculated closing balance must equal the balance
 * read from the blockchain. Prints one line per statement, without addresses.
 */
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";

process.env.PGLITE_DIR = "memory";
const WALLETS = Number(process.env.STATEMENT_WALLETS ?? 6);
const DAYS = Number(process.env.STATEMENT_DAYS ?? 7);
/** any (default) | wrapped | failed: which wallets to look for. */
const PICK = process.env.STATEMENT_PICK ?? "any";
const WRAPPED: Record<string, string> = {
  ethereum: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  bsc: "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c",
};
const SHOW = process.env.STATEMENT_SHOW === "1";
/** Vitest hides the output of passing tests, so results can also go to a file. */
const say = (...parts: unknown[]) => {
  console.log(...parts);
  if (process.env.STATEMENT_LOG) appendFileSync(process.env.STATEMENT_LOG, `${parts.join(" ")}\n`);
};
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(process.env.LIVE !== "1")("wallet statement (live)", () => {
  for (const chainKey of (process.env.STATEMENT_CHAIN ?? "ethereum,bsc").split(","))
    it(`${chainKey}: statements add up to the blockchain's balances`, async () => {
      const { walletStatement } = await import("@/server/services/wallet-statement");
      const { getEvmClient, alchemyProvider, usageSnapshot } = await import("@/server/chains/evm/providers");
      const { assetTransfersPage } = await import("@/server/chains/evm/alchemy-transfers");
      const { dayCloseBlocks } = await import("@/server/services/daily-prices");
      const chain = getChain(chainKey)!;
      const client = getEvmClient(chain);
      const period = { from: day(DAYS), to: day(1) };
      const last = (await dayCloseBlocks(chainKey, [period.to])).get(period.to)!;
      const units = () => usageSnapshot().find((p) => p.provider === "alchemy")?.units ?? 0;

      // Ordinary wallets that sent something near the end of the period, from a few different blocks.
      const wallets = new Set<string>(process.env.STATEMENT_WALLET ? [process.env.STATEMENT_WALLET] : []);
      for (let i = 0; wallets.size < WALLETS && i < 200; i++) {
        const block = await client.getBlock({ blockNumber: last! - BigInt(i * 997), includeTransactions: true });
        const wanted = block.transactions.filter((t) => t.from !== block.miner && t.gasPrice !== 0n);
        if (PICK === "wrapped") {
          // Wallets that used the wrapped-coin contract directly: the token statement needs wraps and unwraps.
          for (const t of wanted) if (t.to?.toLowerCase() === WRAPPED[chainKey]) wallets.add(t.from.toLowerCase());
        } else if (PICK === "failed") {
          const receipts = (await client.request({
            method: "eth_getBlockReceipts" as never,
            params: [`0x${block.number.toString(16)}`] as never,
          })) as { from: string; status: string }[];
          for (const r of receipts.filter((x) => x.status === "0x0").slice(0, 1)) wallets.add(r.from.toLowerCase());
        } else {
          const tx = wanted[Math.floor(wanted.length / 2)];
          if (tx) wallets.add(tx.from.toLowerCase());
        }
      }
      const provider = alchemyProvider(chain)!;
      const tally: Record<string, number> = {};
      const show = async (wallet: string, token: string | null, n: number) => {
        const before = units();
        const started = Date.now();
        const a = await walletStatement(chainKey, wallet, token, period, { maxTransfers: 10_000 });
        if (a.status !== "ok") return say(chainKey, n, a.status);
        const s = a.statement;
        const key = `${token ? "token" : "coin"}:${s.status}${a.cut ? ":cut" : ""}`;
        tally[key] = (tally[key] ?? 0) + 1;
        const failed = s.rows.filter((r) => r.kind === "failed").length;
        say(
          `${chainKey} #${n} ${token ?? "coin"} ${s.status}${a.cut ? " (cut)" : ""} rows ${s.rows.length} failed ${failed} unread ${s.feesUnread} unexplained ${s.unexplained} noTime ${s.rows.filter((r) => r.time === null).length} units ${units() - before} ms ${Date.now() - started}${SHOW ? ` ${wallet}` : ""}`,
        );
        return s;
      };
      let n = 0;
      for (const wallet of [...wallets].slice(0, WALLETS)) {
        n++;
        if (PICK === "wrapped") await show(wallet, WRAPPED[chainKey]!, n);
        await show(wallet, null, n);
        const page = await assetTransfersPage(provider, {
          fromBlock: `0x${(last! - 200_000n).toString(16)}`,
          toBlock: `0x${last!.toString(16)}`,
          category: ["erc20"],
          [n % 2 ? "fromAddress" : "toAddress"]: wallet,
          maxCount: "0x64",
          order: "desc",
        });
        const counts = new Map<string, number>();
        for (const t of page.transfers as { rawContract: { address: string } }[])
          counts.set(t.rawContract.address, (counts.get(t.rawContract.address) ?? 0) + 1);
        for (const [token] of [...counts].sort((x, y) => y[1] - x[1]).slice(0, 2)) await show(wallet, token, n);
      }
      say(chainKey, JSON.stringify(tally));
      expect(Object.keys(tally).length).toBeGreaterThan(0);
      // A token can change by itself (or lie); the network's coin can't.
      expect(tally["coin:difference"]).toBeUndefined();
    }, 1_800_000);
});
