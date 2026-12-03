import "server-only";
import { and, eq, gt, isNotNull, lte } from "drizzle-orm";
import { siteUrl } from "@/config/env";
import { escapeHtml, isPublicSite } from "@/lib/alerts/format";
import { type Db, getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { redactKeys } from "@/server/redact";
import { sendTelegramMessage, telegramConfigured } from "@/server/telegram/api";

const DAY = 86_400_000;

/**
 * Which Pro-ending reminder is due, as "<days>:<end date>" (7 days and 1 day before), or null. `sent` is the last one
 * sent: each is sent once per end date, and the 7-day one is skipped once the 1-day one went out. Pure.
 */
export function reminderDue(planUntil: Date, now: Date, sent: string | null): string | null {
  const ms = planUntil.getTime() - now.getTime();
  if (ms <= 0 || ms > 7 * DAY) return null;
  const end = planUntil.toISOString().slice(0, 10);
  const stage = ms <= DAY ? 1 : 7;
  const key = `${stage}:${end}`;
  if (sent === key || sent === `1:${end}`) return null;
  return key;
}

/** The message (Telegram HTML, values escaped). Alerts and reminders are in English for now. Pure. */
export function reminderMessage(planUntil: Date, now: Date, site: URL): string {
  const days = Math.max(1, Math.ceil((planUntil.getTime() - now.getTime()) / DAY));
  const when = days === 1 ? "within a day" : `in ${days} days`;
  const link = new URL("/en/pro#buy", site).toString();
  return (
    `<b>CRYPY Pro</b>\nYour Pro ends ${escapeHtml(when)}, on ${escapeHtml(planUntil.toISOString().slice(0, 10))} ` +
    `(${escapeHtml(planUntil.toISOString().slice(11, 16))} UTC). It doesn't renew automatically: add more time on ` +
    `the Pro page to keep your limits.` +
    (isPublicSite(site) ? `\n${escapeHtml(link)}` : "")
  );
}

/**
 * Worker round (hourly): Telegram reminders 7 days and 1 day before Pro ends, to people who linked Telegram. Never
 * throws; each reminder is recorded only after it was sent.
 */
export async function runProReminders(
  options: { db?: Db; now?: Date; send?: (chat: string, html: string) => Promise<void> } = {},
): Promise<number> {
  const send = options.send ?? ((chat: string, html: string) => sendTelegramMessage(chat, html));
  if (!options.send && !telegramConfigured()) return 0;
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const rows = await db
    .select({ id: users.id, until: users.planUntil, chat: users.telegramChatId, sent: users.proReminder })
    .from(users)
    .where(
      and(
        eq(users.plan, "pro"),
        isNotNull(users.telegramChatId),
        gt(users.planUntil, now),
        lte(users.planUntil, new Date(now.getTime() + 7 * DAY)),
      ),
    );
  let sent = 0;
  for (const row of rows) {
    const key = reminderDue(row.until!, now, row.sent);
    if (!key) continue;
    try {
      await send(row.chat!, reminderMessage(row.until!, now, siteUrl));
      await db.update(users).set({ proReminder: key }).where(eq(users.id, row.id));
      sent += 1;
    } catch (error) {
      console.warn(`[crypy] Pro reminder not sent: ${redactKeys((error as Error)?.message ?? "failed")}`);
    }
  }
  return sent;
}
