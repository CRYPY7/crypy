import "server-only";
import { getChain } from "@/config/chains";
import { type StatementResult, buildStatement } from "@/lib/statement/compute";
import { daysBetween, isClosed, isDay } from "@/lib/prices/days";
import type { StatementLimits } from "@/lib/chains/types";
import { registry } from "@/server/chains/registry";
import { dayCloseBlocks } from "./daily-prices";

/**
 * Wallet Statement (step 1: the numbers, without a page): one wallet, one coin or token, whole closed UTC days.
 * The method and its balance check are in lib/statement/compute.ts; reading is the chain adapter's.
 *
 * Nothing is saved except the shared day-to-block table; wallet addresses are never saved or logged here.
 */
/** Networks whose coin and token statements passed the balance check on real wallets. */
export const STATEMENT_CHAINS: readonly string[] = ["ethereum", "bsc"];
export const STATEMENT_MAX_DAYS = 366;
/** Each unlisted (failed) transaction takes about 20 old-state reads to find, so their number is limited. */
export const STATEMENT_MAX_RECOVERED = 50;

export interface StatementPeriod {
  /** UTC days, both included. */
  from: string;
  to: string;
}

export type StatementAnswer =
  | ({ status: "ok"; chain: string; token: string | null; fromBlock: bigint; toBlock: bigint; cut: boolean } & {
      statement: StatementResult;
    })
  /** The wallet sent more transactions than the limit: choose a shorter period. */
  | { status: "too-large"; transactions: number }
  | { status: "unsupported" | "period" | "no-data" };

export async function walletStatement(
  chainKey: string,
  wallet: string,
  token: string | null,
  period: StatementPeriod,
  limits: Pick<StatementLimits, "maxTransfers"> & Partial<StatementLimits>,
  now = Date.now(),
): Promise<StatementAnswer> {
  const chain = getChain(chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  if (!chain || !STATEMENT_CHAINS.includes(chainKey) || !adapter?.getStatementData) return { status: "unsupported" };
  const { from, to } = period;
  if (!isDay(from) || !isDay(to) || from > to || !isClosed(to, now)) return { status: "period" };
  if (daysBetween(from, to).length > STATEMENT_MAX_DAYS) return { status: "period" };

  const before = new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const blocks = await dayCloseBlocks(chainKey, [before, to], { now });
  const last = blocks.get(to);
  const previous = blocks.get(before);
  // `null` is a day before the network existed; `undefined` is a day that couldn't be read.
  if (last === null) return { status: "period" };
  if (last === undefined || previous === undefined) return { status: "no-data" };
  const fromBlock = (previous ?? 0n) + 1n;

  const data = await adapter.getStatementData(chain, wallet, token, fromBlock, last, {
    maxTransfers: limits.maxTransfers,
    maxRecovered: limits.maxRecovered ?? STATEMENT_MAX_RECOVERED,
    signal: limits.signal,
    onStep: limits.onStep,
  });
  if (!data) return { status: "no-data" };
  if ("tooLarge" in data) return { status: "too-large", transactions: data.tooLarge };
  const statement = buildStatement({ native: token === null, ...data });
  return {
    status: "ok",
    chain: chainKey,
    token: token?.toLowerCase() ?? null,
    fromBlock,
    toBlock: data.coveredTo,
    cut: data.coveredTo < last,
    statement,
  };
}
