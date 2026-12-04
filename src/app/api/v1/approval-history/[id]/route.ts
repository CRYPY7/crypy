import { type NextRequest } from "next/server";
import { claimHistoryRefund, historyFor } from "@/server/approval-history/service";
import { fail, ok } from "@/server/http/response";
import { requestAccess, returnUse } from "@/server/plans/access";
import { clientKey, scanPollLimiter } from "@/server/rate-limit";

/**
 * GET /api/v1/approval-history/{id} — progress per network while running, then every (token, spender) history with
 * today's status. Only the people who started or joined the job can read it.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limit = scanPollLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return fail("INVALID_INPUT");
  const access = await requestAccess(request);
  const job = historyFor(id, access.subject);
  if (!job) return fail("NOT_FOUND");
  if (claimHistoryRefund(job, access.subject)) await returnUse(access.subject, "approval-history").catch(() => {});
  return ok(
    { id: job.id, owner: job.owner, status: job.status, chains: job.chains, finishedAt: job.finishedAt },
    { sources: job.status === "done" ? ["alchemy-transfers", "rpc"] : [] },
  );
}
