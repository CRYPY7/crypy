import "server-only";
import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { nextUtcMidnight } from "@/lib/plans/plans";
import { SESSION_COOKIE, sessionUser } from "@/server/auth/session";
import { clientKey } from "@/server/rate-limit";
import { type Access, accessFor, returnUse, takeUse, withTestPlan } from "./access";
import { dailyCapsOff } from "./daily";

/**
 * The plan level for a page (server components have no NextRequest): the session cookie and the visitor's network
 * address, as `requestAccess` reads them for the APIs. Once per request. A database problem counts the person as a
 * visitor (never as Pro).
 */
export const pagePlan = cache(async (): Promise<Access> => {
  const [list, jar] = await Promise.all([headers(), cookies()]);
  const key = clientKey(list);
  try {
    const user = await sessionUser(jar.get(SESSION_COOKIE)?.value);
    return withTestPlan(await accessFor(user ? { userId: user.userId, address: user.address } : null, key), list);
  } catch {
    return withTestPlan(await accessFor(null, key), list);
  }
});

export type DeepCheck = { ok: true } | { ok: false; perDay: number; hours: number; tier: Access["tier"] };

const DEEP = "deep-checks";

/** The usage key of one page's subject (an address, a transaction, a token), hashed so the table holds no ids. */
function seenFeature(entity: string): string {
  return `seen:${createHash("sha256").update(entity.toLowerCase()).digest("hex").slice(0, 24)}`;
}

/**
 * Owner decision 2026-12-05: a deep check is an address, transaction or token page read live. Each page subject
 * counts once per UTC day, whichever tab or however often it is opened (reloads, other tabs and "still reading"
 * refreshes are free). A counting problem lets the page through: a database hiccup must not lock people out.
 */
export async function takeDeepCheck(access: Access, entity: string): Promise<DeepCheck> {
  const perDay = access.limits.deepChecksPerDay;
  if (dailyCapsOff()) return { ok: true };
  try {
    const seen = seenFeature(entity);
    if (!(await takeUse(access.subject, seen, 1))) return { ok: true }; // already counted today
    if (await takeUse(access.subject, DEEP, perDay)) return { ok: true };
    await returnUse(access.subject, seen).catch(() => {});
    const hours = Math.max(1, Math.ceil((nextUtcMidnight().getTime() - Date.now()) / 3_600_000));
    return { ok: false, perDay, hours, tier: access.tier };
  } catch {
    return { ok: true };
  }
}

/** Page shortcut: the plan, then one deep check of `entity`. */
export async function pageDeepCheck(entity: string): Promise<{ access: Access; check: DeepCheck }> {
  const access = await pagePlan();
  return { access, check: await takeDeepCheck(access, entity) };
}

export const DEEP_CHECKS_FEATURE = DEEP;
