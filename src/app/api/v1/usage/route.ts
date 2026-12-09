import type { NextRequest } from "next/server";
import { z } from "zod";
import { currentUser, sameOrigin } from "@/server/auth/request";
import { readBodyJson } from "@/server/http/body";
import { fail, ok } from "@/server/http/response";
import { recentPayments } from "@/server/payments/service";
import { TODAY_COUNTERS } from "@/lib/plans/today";
import { recordUsage, usageHistory } from "@/server/plans/usage";
import { requestAccess, usedTodayMany } from "@/server/plans/access";
import { browserCount } from "@/server/push/store";
import { alertSettings } from "@/server/services/telegram";
import { listWatchItems } from "@/server/services/watchlist";
import { accountLimiter, clientKey } from "@/server/rate-limit";

/**
 * GET /api/v1/usage — the signed-in person's "Plan and usage" page: usage history, payments, today's count of every
 * daily-limited feature (real counters only), and where alerts go (Telegram, browsers, watched items).
 */
export async function GET(request: NextRequest) {
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  let user;
  try {
    user = await currentUser(request);
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
  if (!user) return fail("UNAUTHORIZED");
  try {
    const access = await requestAccess(request);
    const [events, payments, today, settings, browsers, items] = await Promise.all([
      usageHistory(user.userId),
      recentPayments(user.userId, { limit: 100 }),
      usedTodayMany(
        access.subject,
        TODAY_COUNTERS.map((c) => c.feature),
      ).catch(() => null),
      alertSettings(user.userId).catch(() => null),
      browserCount(user.userId).catch(() => null),
      listWatchItems(user.userId).catch(() => null),
    ]);
    return ok(
      {
        events,
        payments,
        today,
        connections: {
          telegram: settings ? { connected: settings.telegram.connected, username: settings.telegram.username } : null,
          browsers,
          watchItems: items?.length ?? null,
          activeAlerts: items ? items.filter((i) => !i.muted).length : null,
        },
      },
      { sources: [] },
    );
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}

const pro = z.object({ kind: z.literal("batch-revoke"), revokes: z.number().int().min(2).max(20) });

/**
 * POST /api/v1/usage {kind: "batch-revoke", revokes} — a Pro member's fee-free batch revoke, for their own history
 * (paid batches are recorded when their fee is reported).
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request).ok) return fail("FORBIDDEN");
  const limit = accountLimiter(clientKey(request.headers));
  if (!limit.allowed) return fail("RATE_LIMITED", { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = pro.safeParse(await readBodyJson(request, 500));
  if (!parsed.success) return fail("INVALID_INPUT");
  try {
    const user = await currentUser(request);
    if (!user) return fail("UNAUTHORIZED");
    await recordUsage(user.userId, {
      kind: "batch-revoke",
      wallets: parsed.data.revokes,
      chains: 1,
      freeUse: true,
      credits: 0,
    });
    return ok({ recorded: true }, { sources: [] });
  } catch {
    return fail("UPSTREAM_UNAVAILABLE");
  }
}
