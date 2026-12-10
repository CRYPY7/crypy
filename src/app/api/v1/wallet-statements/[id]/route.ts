import { type NextRequest } from "next/server";
import { sameOrigin } from "@/server/auth/request";
import { fail, ok } from "@/server/http/response";
import { clientKey, scanPollLimiter } from "@/server/rate-limit";
import { statementJobs } from "@/server/wallet-statement/jobs";

type Context = { params: Promise<{ id: string }> };
const ID = /^[0-9a-f]{32}$/;

/** GET /api/v1/wallet-statements/{id} — the step it is on, then the finished statement. Only its maker has the id. */
export async function GET(request: NextRequest, { params }: Context) {
  const limit = scanPollLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const { id } = await params;
  if (!ID.test(id)) return fail("INVALID_INPUT");
  const job = statementJobs.answer(id);
  if (!job) return fail("NOT_FOUND");
  return ok(job, { sources: job.view ? ["alchemy-transfers", "rpc"] : [] });
}

/** DELETE /api/v1/wallet-statements/{id} — cancels it; the day's use is given back. */
export async function DELETE(request: NextRequest, { params }: Context) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const { id } = await params;
  if (!ID.test(id)) return fail("INVALID_INPUT");
  return ok({ cancelled: statementJobs.cancel(id) }, { sources: [] });
}
