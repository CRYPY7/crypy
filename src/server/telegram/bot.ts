import "server-only";
import { isWorkerOwner } from "@/server/worker-owner";
import { and, eq } from "drizzle-orm";
import { siteUrl } from "@/config/env";
import { alertLink, escapeHtml } from "@/lib/alerts/format";
import { getDb, type Db } from "@/server/db/client";
import { watchItems } from "@/server/db/schema";
import { createRateLimiter } from "@/server/rate-limit";
import { redactKeys } from "@/server/redact";
import { linkTelegramChat, unlinkTelegramChat, userByChat } from "@/server/services/telegram";
import { locales } from "@/i18n/locales";
import type { AlertTexts } from "@/lib/alerts/texts";
import { textsFor } from "@/server/alerts/texts";
import { users } from "@/server/db/schema";
import {
  TelegramConflictError,
  getBot,
  sendTelegramMessage,
  telegramCall,
  telegramConfigured,
  type TelegramUpdate,
} from "./api";

/**
 * The CRYPY alerts bot. It reads its messages by asking Telegram (long polling), so it works on any server without a
 * public web address. It only links chats, mutes items and stops; it never asks for anything (no wallet connection, no
 * signature, no personal data).
 */

const watchPage = (locale: string) => alertLink(siteUrl, "/tools/watchlist", locale);

const HELP = ({ t, locale }: AlertTexts) =>
  [
    `<b>${escapeHtml(t("botTitle"))}</b>`,
    escapeHtml(t("botAbout")),
    escapeHtml(t("botConnect", { url: watchPage(locale) })),
    escapeHtml(t("botStop")),
    escapeHtml(t("botNeverAsks")),
  ].join("\n");

/**
 * The bot answers in the linked account's site language; in a chat not linked yet, in the language of the person's
 * Telegram app when CRYPY has it (English otherwise).
 */
export function telegramLocale(code: string | undefined): string | null {
  if (!code) return null;
  const lower = code.toLowerCase();
  return (
    locales.find((l) => l.toLowerCase() === lower) ??
    locales.find((l) => l.split("-")[0] === lower.split("-")[0]) ??
    null
  );
}

async function chatTexts(chatId: string, code: string | undefined, database: Db): Promise<AlertTexts> {
  const user = await userByChat(chatId, database);
  return textsFor(user?.locale ?? telegramLocale(code));
}

type Reply = (chatId: string, html: string) => Promise<void>;

/** Security review (M9): at most 10 "/start CODE" tries per chat in 10 minutes. */
const startAttempts = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const reply: Reply = (chatId, html) => sendTelegramMessage(chatId, html);

/** One incoming update. Exported for tests. */
export async function handleUpdate(update: TelegramUpdate, db?: Db, send: Reply = reply, now = new Date()) {
  const database = db ?? (await getDb());

  // The person blocked the bot or deleted the chat.
  if (update.my_chat_member) {
    const status = update.my_chat_member.new_chat_member.status;
    if (status === "kicked" || status === "left")
      await unlinkTelegramChat(String(update.my_chat_member.chat.id), database);
    return;
  }

  if (update.callback_query) {
    const query = update.callback_query;
    const chatId = query.message ? String(query.message.chat.id) : String(query.from.id);
    const match = /^(mute|unmute):([0-9a-f-]{36})$/.exec(query.data ?? "");
    const user = await userByChat(chatId, database);
    const { t } = await textsFor(user?.locale ?? telegramLocale(query.from.language_code));
    let text = t("botExpired");
    if (match) {
      if (user) {
        const muted = match[1] === "mute";
        const updated = await database
          .update(watchItems)
          .set({ muted })
          .where(and(eq(watchItems.id, match[2]!), eq(watchItems.userId, user.id)))
          .returning({ id: watchItems.id });
        if (updated.length) text = muted ? t("botMuted") : t("botUnmuted");
      }
    }
    await telegramCall("answerCallbackQuery", { callback_query_id: query.id, text }).catch(() => undefined);
    return;
  }

  const message = update.message;
  if (!message?.text || message.chat.type !== "private") return;
  const chatId = String(message.chat.id);
  const [command, argument = ""] = message.text.trim().split(/\s+/, 2);
  const texts = await chatTexts(chatId, message.from?.language_code, database);
  const { t } = texts;

  if (command === "/start" && argument) {
    // Codes can't be guessed in practice (8 characters, 10 minutes), and this keeps it that way.
    if (!startAttempts(chatId, now.getTime()).allowed) {
      await send(chatId, escapeHtml(t("botTooMany")));
      return;
    }
    const result = await linkTelegramChat(argument, chatId, message.from?.username ?? null, now, database);
    if (result.ok) {
      // Now linked: the account's own language.
      const [linked] = await database.select({ locale: users.locale }).from(users).where(eq(users.id, result.userId));
      const own = linked ? await textsFor(linked.locale) : texts;
      await send(
        chatId,
        [
          `<b>${escapeHtml(own.t("botConnectedTitle"))}</b>`,
          escapeHtml(own.t("botConnectedLine")),
          escapeHtml(own.t("botConnectedSettings")),
          escapeHtml(own.t("botNeverAsks")),
        ].join("\n"),
      );
    } else {
      await send(chatId, escapeHtml(t(result.reason === "expired" ? "botCodeExpired" : "botCodeInvalid")));
    }
    return;
  }
  if (command === "/stop") {
    const was = await unlinkTelegramChat(chatId, database);
    await send(chatId, escapeHtml(t(was ? "botDisconnected" : "botNotConnected")));
    return;
  }
  await send(chatId, HELP(texts));
}

// ---- Polling loop ----------------------------------------------------------------------------------------------------

interface BotState {
  running: boolean;
  offset: number;
  conflictLogged: boolean;
  /** Last time Telegram answered (for the health checks). */
  lastOkAt?: number;
  /** Another server reads this bot's messages (alerts can't be linked here). */
  conflict?: boolean;
}
const stateKey = Symbol.for("crypy.telegramBot");
const store = globalThis as typeof globalThis & { [stateKey]?: BotState };

/** For the health checks: null when no bot is set up on this server. */
export function botHealth(): { running: boolean; lastOkAt: number | null; conflict: boolean } | null {
  if (!telegramConfigured()) return null;
  const state = store[stateKey];
  return { running: state?.running ?? false, lastOkAt: state?.lastOkAt ?? null, conflict: state?.conflict ?? false };
}

/** Starts reading the bot's messages (once per server process). Does nothing without a token. */
export function startTelegramBot(): void {
  if (!telegramConfigured()) return;
  const state = (store[stateKey] ??= { running: false, offset: 0, conflictLogged: false });
  if (state.running) return;
  state.running = true;
  void (async () => {
    try {
      const bot = await getBot();
      console.log(`[crypy] Telegram bot @${bot.username} is running`);
    } catch (error) {
      console.warn(`[crypy] Telegram bot couldn't start: ${redactKeys((error as Error).message)}`);
    }
    for (;;) {
      // During an update's switch, only the process that owns the background work reads the bot (worker-owner.ts).
      if (!isWorkerOwner()) {
        await new Promise((resolve) => setTimeout(resolve, 5_000));
        continue;
      }
      try {
        const updates = await telegramCall<TelegramUpdate[]>(
          "getUpdates",
          { offset: state.offset, timeout: 25, allowed_updates: ["message", "callback_query", "my_chat_member"] },
          35_000,
        );
        for (const update of updates) {
          state.offset = update.update_id + 1;
          await handleUpdate(update).catch((error: unknown) =>
            console.warn(`[crypy] Telegram update not handled: ${redactKeys((error as Error).message)}`),
          );
        }
        state.conflictLogged = false;
        state.conflict = false;
        state.lastOkAt = Date.now();
      } catch (error) {
        if (error instanceof TelegramConflictError) {
          if (!state.conflictLogged)
            console.warn("[crypy] Another server is reading this Telegram bot's messages; retrying in a minute.");
          state.conflictLogged = true;
          state.conflict = true;
          await new Promise((resolve) => setTimeout(resolve, 60_000));
        } else {
          await new Promise((resolve) => setTimeout(resolve, 5_000));
        }
      }
    }
  })();
}
