import "server-only";
import { getAddress } from "viem";
import { getChain } from "@/config/chains";
import { knownContract } from "@/config/known-contracts";
import { STATEMENT_MAX_ROWS } from "@/lib/plans/plans";
import { daysBetween, utcDay } from "@/lib/prices/days";
import {
  type StatementProblem,
  type StatementView,
  dailyBalances,
  isZeroRow,
  mainParties,
  newestRows,
  usdValue,
} from "@/lib/statement/view";
import { runForStatement } from "@/server/background";
import { AlchemyBusyError } from "@/server/chains/evm/alchemy-pace";
import { BudgetExhaustedError, statementShareUsedUp } from "@/server/chains/evm/providers";
import { NATIVE, dailyPrices } from "@/server/services/daily-prices";
import { cachedTokenLookup } from "@/server/services/lookups";
import { walletStatement } from "@/server/services/wallet-statement";
import type { JobControl, JobOutcome } from "./jobs";

export interface StatementRequest {
  chain: string;
  wallet: string;
  token: string | null;
  from: string;
  to: string;
}

/** New price days read for one statement; the prices are saved and shared, so later statements need fewer. */
const MAX_PRICE_DAYS = { limited: 31, full: 120 } as const;

/** What to tell the person when reading failed: the day's data is used up, a source didn't answer, or our own fault. */
export function problemOf(error: unknown): StatementProblem {
  if (error instanceof BudgetExhaustedError) return "budget";
  const sourceFailed =
    error instanceof AlchemyBusyError ||
    (error instanceof Error &&
      (/^(Timeout|Abort)Error$/.test(error.name) || /provider|fetch failed/i.test(error.message)));
  return sourceFailed ? "no-data" : "error";
}

/** Makes one statement: the numbers (services/wallet-statement.ts), names, dollar values and the plan's view of it. */
export async function makeStatement(
  request: StatementRequest,
  plan: { full: boolean; rows: number },
  control: JobControl,
): Promise<JobOutcome> {
  if (statementShareUsedUp()) return { problem: "budget" };
  return runForStatement(async () => {
    const chain = getChain(request.chain);
    if (!chain) return { problem: "unsupported" };
    let info = { symbol: chain.nativeSymbol as string | null, name: null as string | null, decimals: 18 };
    if (request.token) {
      const lookup = await cachedTokenLookup(chain.key, request.token).catch(() => null);
      if (!lookup) return { problem: "no-data" };
      if (lookup.kind !== "token" || !lookup.token || lookup.token.decimals === null) return { problem: "not-token" };
      info = { symbol: lookup.token.symbol, name: lookup.token.name, decimals: lookup.token.decimals };
    }
    control.signal.throwIfAborted();
    const answer = await walletStatement(
      chain.key,
      request.wallet,
      request.token,
      { from: request.from, to: request.to },
      {
        maxTransfers: plan.full ? STATEMENT_MAX_ROWS.full : STATEMENT_MAX_ROWS.free,
        signal: control.signal,
        onStep: control.step,
      },
    );
    if (answer.status === "too-large") return { problem: "too-large", transactions: answer.transactions };
    if (answer.status !== "ok") return { problem: answer.status };
    const { statement } = answer;
    // A free statement never shows part of a busy wallet as if it were the period: it says the wallet is too busy.
    if (answer.cut && !plan.full) return { problem: "too-large", transactions: STATEMENT_MAX_ROWS.free };

    const shown = newestRows(statement.rows, plan.rows);
    const dayOf = (time: number | null) => (time === null ? null : utcDay(time * 1000));
    const valued = shown.rows.filter((r) => !isZeroRow(r));
    const days = [...new Set(valued.map((r) => dayOf(r.time)).filter((d): d is string => d !== null))];
    control.step("prices");
    control.signal.throwIfAborted();
    const prices = await dailyPrices(
      chain.key,
      request.token ? [{ address: request.token, decimals: info.decimals }] : [],
      days,
      { maxReads: plan.full ? MAX_PRICE_DAYS.full : MAX_PRICE_DAYS.limited },
    ).catch(() => null);
    const priceKey = request.token?.toLowerCase() ?? NATIVE;
    const priceOn = (day: string | null) => (day ? (prices?.prices.get(day)?.get(priceKey)?.usd ?? null) : null);

    const nameOf = (address: string) => knownContract(chain.key, address)?.name ?? null;
    const moved = statement.rows.filter((r) => !isZeroRow(r));
    const last = statement.rows.at(-1)?.time;
    const coveredTo = answer.cut && last ? utcDay(last * 1000) : request.to;
    const text = (v: bigint | null) => (v === null ? null : v.toString());
    const view: StatementView = {
      chain: chain.key,
      wallet: getAddress(request.wallet.toLowerCase()),
      token: request.token
        ? { address: getAddress(request.token.toLowerCase()), symbol: info.symbol, name: info.name }
        : null,
      symbol: info.symbol ?? "?",
      decimals: info.decimals,
      from: request.from,
      to: request.to,
      coveredTo,
      cut: answer.cut,
      fromBlock: answer.fromBlock.toString(),
      toBlock: answer.toBlock.toString(),
      status: statement.status,
      opening: text(statement.opening),
      closing: text(statement.closing),
      totalIn: statement.totalIn.toString(),
      totalOut: statement.totalOut.toString(),
      fees: statement.fees.toString(),
      feesUnread: statement.feesUnread,
      unexplained: text(statement.unexplained),
      chart: dailyBalances(statement, daysBetween(request.from, coveredTo)),
      cameFrom: mainParties(statement.rows, "in", nameOf),
      wentTo: mainParties(statement.rows, "out", nameOf),
      counts: {
        all: moved.length,
        received: moved.filter((r) => r.in > 0n).length,
        sent: moved.filter((r) => r.out > 0n).length,
        fees: moved.filter((r) => r.kind === "fee" || r.kind === "failed").length,
        zero: statement.rows.length - moved.length,
      },
      rows: shown.rows.map((r) => ({
        id: r.id,
        hash: r.hash,
        block: r.block,
        time: r.time,
        kind: r.kind,
        who: r.counterparty,
        name: r.counterparty ? nameOf(r.counterparty) : null,
        in: r.in.toString(),
        out: r.out.toString(),
        fee: text(r.fee),
        balance: text(r.balance),
        usd: usdValue(r.in > 0n ? r.in : r.out, info.decimals, priceOn(dayOf(r.time))),
        zero: isZeroRow(r),
      })),
      hiddenRows: shown.hidden,
      daysWithoutPrice: days.filter((d) => priceOn(d) === null).length,
      full: plan.full,
      createdAt: new Date().toISOString(),
    };
    return { view };
  });
}
