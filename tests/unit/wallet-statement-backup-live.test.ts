/**
 * Wallet Statement backup live (LIVE=1 with ALCHEMY_API_KEY and an Ankr key loaded, e.g. `node --env-file=.env.local`):
 * with Alchemy's transfer index refusing every request, a token statement comes from Ankr's index and must add up to
 * the blockchain's balance just the same. Public, well-known wallets only.
 */
import { appendFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

process.env.PGLITE_DIR = "memory";
const off = vi.hoisted(() => ({ alchemy: false }));
vi.mock("@/server/chains/evm/alchemy-transfers", async (original) => {
  const real = await original<typeof import("@/server/chains/evm/alchemy-transfers")>();
  return {
    ...real,
    assetTransfersPage: (...args: Parameters<typeof real.assetTransfersPage>) =>
      off.alchemy ? Promise.reject(new Error("Transfers provider responded 503")) : real.assetTransfersPage(...args),
  };
});

const WALLETS = (
  process.env.STATEMENT_WALLETS_LIST ??
  "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045,0x742d35Cc6634C0532925a3b844Bc454e4438f44e"
).split(",");
const TOKENS = {
  bsc: ["0x55d398326f99059fF775485246999027B3197955", "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"],
  ethereum: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"],
};
const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(process.env.LIVE !== "1")("wallet statement from the backup index (live)", () => {
  for (const [chain, tokens] of Object.entries(TOKENS))
    it(`${chain}: the same statement without Alchemy's index`, async () => {
      const { walletStatement } = await import("@/server/services/wallet-statement");
      const make = (wallet: string, token: string) =>
        walletStatement(chain, wallet, token, { from: day(7), to: day(1) }, { maxTransfers: 1_000 });
      for (const wallet of WALLETS)
        for (const token of tokens) {
          off.alchemy = false;
          const usual = await make(wallet, token);
          off.alchemy = true;
          const backup = await make(wallet, token).catch((e: Error) => ({ status: e.message }) as const);
          const short = (a: typeof usual | typeof backup) =>
            "statement" in a
              ? `${a.statement.status} rows ${a.statement.rows.length} in ${a.statement.totalIn} out ${a.statement.totalOut} fees ${a.statement.fees}`
              : a.status;
          const line = `${chain} ${token.slice(0, 6)} | ${short(usual)} | ${short(backup)}`;
          if (process.env.STATEMENT_LOG) appendFileSync(process.env.STATEMENT_LOG, `${line}\n`);
          if ("statement" in usual && "statement" in backup) expect(short(backup)).toBe(short(usual));
        }
    }, 300_000);
});
