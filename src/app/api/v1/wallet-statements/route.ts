import { type NextRequest } from "next/server";
import { z } from "zod";
import { LIMITS, STATEMENT_PRO_ROWS_PER_DAY, nextUtcMidnight } from "@/lib/plans/plans";
import { daysBetween, isClosed, isDay } from "@/lib/prices/days";
import { sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { observe } from "@/server/outcomes/record";
import { requestAccess, returnUse, takeUse, usedToday } from "@/server/plans/access";
import {
  ROWS_FEATURE,
  addStatementRows,
  hasStatementPass,
  statementCredits,
  statementKey,
  useStatementCredit as spendStatementCredit,
} from "@/server/plans/statements";
import { clientKey, scanStartLimiter } from "@/server/rate-limit";
import { STATEMENT_CHAINS } from "@/server/services/wallet-statement";
import { switchOn } from "@/server/switches";
import { classifyStatement } from "@/lib/outcomes/classify";
import { type JobOutcome, statementJobs } from "@/server/wallet-statement/jobs";
import { type StatementRequest, makeStatement, problemOf } from "@/server/wallet-statement/make";

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const body = z.object({
  chain: z.string().max(32),
  wallet: address,
  token: address.nullable(),
  from: z.string().refine(isDay),
  to: z.string().refine(isDay),
  /** Use one single ($2.99) statement instead of the plan's daily one. */
  single: z.boolean().default(false),
});
const FEATURE = "wallet-statement";

/**
 * POST /api/v1/wallet-statements {chain, wallet, token, from, to, single?} — starts one statement and answers {id}.
 * Refusals are answers: "off" (paused by the owner), "active" (one at a time, with its id), "busy", "days" (longer than
 * the plan allows), "daily", "daily-rows" (Pro's day), "no-single" (none left). A failed or cancelled statement gives
 * the day's use back; a single one is used only when its statement was made.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = scanStartLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = body.safeParse(await readBodyJson(request, 2_000));
  if (!parsed.success) return fail("INVALID_INPUT");
  const { single, ...asked } = parsed.data;
  const wanted: StatementRequest = {
    ...asked,
    wallet: asked.wallet.toLowerCase(),
    token: asked.token?.toLowerCase() ?? null,
  };
  if (!STATEMENT_CHAINS.includes(wanted.chain) || wanted.from > wanted.to || !isClosed(wanted.to)) {
    return fail("INVALID_INPUT");
  }
  const refuse = (refused: string, extra: Record<string, unknown> = {}) => ok({ refused, ...extra }, { sources: [] });
  if (!(await switchOn("wallet-statement"))) return refuse("off");

  const access = await requestAccess(request);
  const { subject, userId, tier } = access;
  const active = statementJobs.activeOf(subject);
  if (active) return refuse("active", { id: active });
  if (statementJobs.full()) return refuse("busy");

  const paid = single && tier !== "pro";
  const limits = paid ? LIMITS.pro : access.limits;
  if (daysBetween(wanted.from, wanted.to).length > limits.statementDays) {
    return refuse("days", { days: limits.statementDays });
  }
  const key = statementKey(wanted);
  const startedAt = new Date();
  const resetsAt = nextUtcMidnight(startedAt).toISOString();
  let pass = false;
  try {
    if (paid) {
      if (!userId) return refuse("no-single");
      pass = await hasStatementPass(userId, key);
      if (!pass && (await statementCredits(userId)) < 1) return refuse("no-single");
    } else {
      if (tier === "pro" && (await usedToday(subject, ROWS_FEATURE)) >= STATEMENT_PRO_ROWS_PER_DAY) {
        return refuse("daily-rows", { rows: STATEMENT_PRO_ROWS_PER_DAY, resetsAt });
      }
      if (!(await takeUse(subject, FEATURE, limits.statementsPerDay))) {
        return refuse("daily", { perDay: limits.statementsPerDay, resetsAt });
      }
    }
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }

  const full = paid || tier === "pro";
  const id = statementJobs.start(
    subject,
    async (control) => {
      const outcome: JobOutcome = await observe(
        "wallet-statement",
        () =>
          makeStatement(wanted, { full, rows: limits.statementRows }, control).catch((error: unknown): JobOutcome => {
            // Cancelled by the person: not a fault, and nobody sees this answer.
            if (control.signal.aborted) return { problem: "period" };
            throw error;
          }),
        (o) => classifyStatement("view" in o ? o.view.status : o.problem, "view" in o && o.view.cut),
        // Outside `observe`, so the dashboard keeps the real reason while the person gets a plain one.
      ).catch((error: unknown): JobOutcome => ({ problem: problemOf(error) }));
      if (!("view" in outcome) || control.signal.aborted) return outcome;
      if (tier === "pro") await addStatementRows(subject, outcome.view.counts.all, { now: startedAt }).catch(() => {});
      // A single statement is used up only by one CRYPY could finish.
      const finished = outcome.view.cut || outcome.view.status === "matches" || outcome.view.status === "difference";
      if (paid && !pass && finished && !(await spendStatementCredit(userId!, key))) return { problem: "credit" };
      return outcome;
    },
    async () => {
      if (!paid) await returnUse(subject, FEATURE, { now: startedAt });
    },
  );
  return ok({ id }, { sources: [] });
}
