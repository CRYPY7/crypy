import "server-only";
import { and, asc, eq, inArray, max } from "drizzle-orm";
import { siteUrl } from "@/config/env";
import {
  MAX_SINGLE,
  pushAlert,
  pushDigest,
  telegramAlert,
  telegramDigest,
  type AlertRecord,
} from "@/lib/alerts/format";
import { isQuietNow } from "@/lib/alerts/quiet";
import { textsFor } from "./texts";
import { LIMITS, tierOf } from "@/lib/plans/plans";
import { getDb, type Db } from "@/server/db/client";
import { alerts, users, watchItems } from "@/server/db/schema";
import { type PushSend, defaultPushSend, pushToUser } from "@/server/push/deliver";
import { browserCount } from "@/server/push/store";
import { unlinkTelegramUser } from "@/server/services/telegram";
import {
  TelegramBlockedError,
  sendTelegramMessage,
  telegramConfigured,
  type InlineButton,
} from "@/server/telegram/api";

/** A waiting alert that still can't be sent after this long is marked failed (it stays in the history). */
const GIVE_UP_MS = 24 * 60 * 60_000;
/** Telegram allows about one message a second per chat. */
const PER_CHAT_GAP_MS = 1_100;

type Send = (chatId: string, html: string, buttons: InlineButton[][]) => Promise<void>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends waiting alerts to Telegram and to the browsers the person turned on (F-225). Per person: nothing during quiet
 * hours (they wait); muted items are skipped; more than MAX_SINGLE waiting alerts go out as one summary; with neither
 * channel they stay in the history only. An alert counts as sent when at least one channel took it.
 * Free accounts (owner decision 2026-12-05): at most one round of messages per `watchEveryMinutes` (hourly); alerts
 * found in between wait and go out together. Pro: as soon as found.
 */
export async function deliverQueued(
  now = new Date(),
  db?: Db,
  send: Send = sendTelegramMessage,
  gapMs = PER_CHAT_GAP_MS,
  push: PushSend | null = defaultPushSend(),
): Promise<{ sent: number; held: number }> {
  const database = db ?? (await getDb());
  const queued = await database
    .select({ alert: alerts, user: users, muted: watchItems.muted })
    .from(alerts)
    .innerJoin(users, eq(alerts.userId, users.id))
    .leftJoin(watchItems, eq(alerts.itemId, watchItems.id))
    .where(eq(alerts.status, "queued"))
    .orderBy(asc(alerts.createdAt))
    .limit(500);
  const mark = async (ids: string[], status: string) => {
    if (ids.length)
      await database
        .update(alerts)
        .set({ status, ...(status === "sent" ? { sentAt: now } : {}) })
        .where(inArray(alerts.id, ids));
  };

  const byUser = new Map<string, typeof queued>();
  for (const row of queued) byUser.set(row.user.id, [...(byUser.get(row.user.id) ?? []), row]);

  let sent = 0;
  let held = 0;
  for (const rows of byUser.values()) {
    const user = rows[0]!.user;
    const mutedIds = rows.filter((r) => r.muted).map((r) => r.alert.id);
    await mark(mutedIds, "muted");
    const live = rows.filter((r) => !r.muted);
    if (live.length === 0) continue;
    const hasTelegram = Boolean(user.telegramChatId) && telegramConfigured();
    const hasBrowser = push !== null && (await browserCount(user.id, database)) > 0;
    if (!hasTelegram && !hasBrowser) {
      await mark(
        live.map((r) => r.alert.id),
        "no-channel",
      );
      continue;
    }
    const quiet = { on: user.quietOn, start: user.quietStart, end: user.quietEnd, timeZone: user.timeZone };
    if (isQuietNow(quiet, now)) {
      held += live.length;
      continue;
    }
    const tier = tierOf(user, now);
    if (tier !== "pro") {
      const [{ last } = { last: null }] = await database
        .select({ last: max(alerts.sentAt) })
        .from(alerts)
        .where(and(eq(alerts.userId, user.id), eq(alerts.status, "sent")));
      const since = last ? now.getTime() - new Date(last).getTime() : Infinity;
      if (since >= 0 && since < LIMITS[tier].watchEveryMinutes * 60_000) {
        held += live.length;
        continue;
      }
    }
    const texts = await textsFor(user.locale);
    const records: AlertRecord[] = live.map((r) => ({
      kind: r.alert.kind as AlertRecord["kind"],
      severity: r.alert.severity as AlertRecord["severity"],
      title: r.alert.title,
      details: r.alert.details as unknown as AlertRecord["details"],
    }));
    // Browsers first: one notification per alert, or one summary.
    const pushed = hasBrowser
      ? await pushToUser(
          user.id,
          records.length > MAX_SINGLE
            ? [{ message: pushDigest(records, texts), urgency: "normal" as const }]
            : records.map((r) => ({
                message: pushAlert(r, texts.locale),
                urgency: r.severity === "danger" ? ("high" as const) : ("normal" as const),
              })),
          database,
          now,
          push,
        )
      : "none";
    if (!hasTelegram) {
      if (pushed === "sent") {
        await mark(
          live.map((r) => r.alert.id),
          "sent",
        );
        sent += live.length;
      } else if (pushed === "none") {
        await mark(
          live.map((r) => r.alert.id),
          "no-channel",
        );
      } else {
        // Push services unreachable: try again next round, until the alert is a day old.
        const stale = live
          .filter((r) => now.getTime() - r.alert.createdAt.getTime() > GIVE_UP_MS)
          .map((r) => r.alert.id);
        await mark(stale, "failed");
      }
      continue;
    }
    try {
      if (records.length > MAX_SINGLE) {
        const digest = telegramDigest(records, siteUrl, texts);
        await send(user.telegramChatId!, digest.html, digest.buttons);
        await mark(
          live.map((r) => r.alert.id),
          "sent",
        );
        sent += live.length;
        continue;
      }
      for (const [i, record] of records.entries()) {
        const message = telegramAlert(record, siteUrl, texts);
        await send(user.telegramChatId!, message.html, message.buttons);
        await mark([live[i]!.alert.id], "sent");
        sent += 1;
        if (i < records.length - 1) await sleep(gapMs);
      }
    } catch (error) {
      if (error instanceof TelegramBlockedError) {
        // The person blocked the bot or deleted the chat: stop trying; the page shows Telegram as not connected.
        await unlinkTelegramUser(user.id, database);
        await mark(
          live.map((r) => r.alert.id),
          pushed === "sent" ? "sent" : "no-channel",
        );
      } else if (pushed === "sent") {
        // A browser has them: don't send them to the browsers again next round.
        await mark(
          live.filter((r) => r.alert.status === "queued").map((r) => r.alert.id),
          "sent",
        );
      } else {
        // Telegram unreachable: try again next round, until the alert is a day old.
        const stale = live
          .filter((r) => now.getTime() - r.alert.createdAt.getTime() > GIVE_UP_MS)
          .map((r) => r.alert.id);
        await mark(stale, "failed");
      }
    }
  }
  return { sent, held };
}
