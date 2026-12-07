import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { siteUrl } from "@/config/env";
import { BASE64URL, isPushEndpoint } from "@/lib/push/endpoint";
import { getDb, type Db } from "@/server/db/client";
import { pushSubscriptions } from "@/server/db/schema";
import { serverEnv } from "@/server/env";
import type { PushTarget, VapidKeys } from "./webpush";

/** Browsers per account that can receive alerts (a phone, a laptop, a work computer…). */
export const MAX_BROWSERS = 10;

/** The server's VAPID keys, or null when browser notifications aren't set up (both keys needed). */
export function pushKeys(): VapidKeys | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT } = serverEnv;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: VAPID_SUBJECT ?? siteUrl.origin };
}

/** A subscription as the browser gives it (PushSubscription.toJSON()), checked; null when unusable. */
export function parseSubscription(raw: unknown): PushTarget | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof r.endpoint !== "string" || !isPushEndpoint(r.endpoint)) return null;
  const p256dh = r.keys?.p256dh;
  const auth = r.keys?.auth;
  if (typeof p256dh !== "string" || !BASE64URL.test(p256dh) || Buffer.from(p256dh, "base64url").length !== 65)
    return null;
  if (typeof auth !== "string" || !BASE64URL.test(auth) || Buffer.from(auth, "base64url").length !== 16) return null;
  return { endpoint: r.endpoint, p256dh, auth };
}

export async function subscriptionsOf(userId: string, db?: Db) {
  const database = db ?? (await getDb());
  return database.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

export async function browserCount(userId: string, db?: Db): Promise<number> {
  const database = db ?? (await getDb());
  const [row] = await database
    .select({ n: sql<number>`count(*)::int` })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return row?.n ?? 0;
}

/**
 * Saves this browser for the account. A browser that was signed in to another account moves to this one (one
 * browser, one account's alerts). "full" when the account already has MAX_BROWSERS others.
 */
export async function addSubscription(userId: string, target: PushTarget, db?: Db): Promise<"ok" | "full"> {
  const database = db ?? (await getDb());
  const existing = await subscriptionsOf(userId, database);
  if (!existing.some((s) => s.endpoint === target.endpoint) && existing.length >= MAX_BROWSERS) return "full";
  await database
    .insert(pushSubscriptions)
    .values({ userId, endpoint: target.endpoint, p256dh: target.p256dh, auth: target.auth })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { userId, p256dh: target.p256dh, auth: target.auth },
    });
  return "ok";
}

export async function removeSubscription(userId: string, endpoint: string, db?: Db): Promise<void> {
  const database = db ?? (await getDb());
  await database
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function forgetSubscriptions(ids: string[], db?: Db): Promise<void> {
  if (ids.length === 0) return;
  const database = db ?? (await getDb());
  await database.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, ids));
}

export async function noteSent(ids: string[], at: Date, db?: Db): Promise<void> {
  if (ids.length === 0) return;
  const database = db ?? (await getDb());
  await database.update(pushSubscriptions).set({ lastSentAt: at }).where(inArray(pushSubscriptions.id, ids));
}
