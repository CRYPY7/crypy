/**
 * Alert records and how they look in Telegram (approved board 40, step 4). Pure: tested without Telegram.
 *
 * Every message links only to CRYPY's own pages and never asks to connect a wallet or sign anything, so a fake
 * "CRYPY" bot asking for either is easy to spot (said on the page too).
 */
import { type AlertTexts, englishAlerts } from "./texts";

export type AlertKind =
  | "sent"
  | "received"
  | "moved"
  | "approval"
  | "value-drop"
  | "security"
  | "liquidity"
  | "poisoning"
  | "mint"
  | "large-transfer";
export type AlertSeverity = "info" | "good" | "warn" | "danger";

export interface AlertDetails {
  /** One line under the title (Recent alerts on the page). */
  summary: string;
  /** More lines in the Telegram message. */
  lines: string[];
  /** CRYPY page for "Open in CRYPY", without the language prefix (e.g. "/tx/0x…?chain=bsc"). */
  path: string;
  /** The watched item "Mute this wallet" mutes; null when the alert isn't about one item. */
  muteItemId: string | null;
}

export interface AlertRecord {
  kind: AlertKind;
  severity: AlertSeverity;
  title: string;
  details: AlertDetails;
}

export interface TelegramButton {
  text: string;
  url?: string;
  callback_data?: string;
}

const ICON: Record<AlertKind, string> = {
  sent: "🔴",
  received: "🟢",
  moved: "🔁",
  approval: "🟠",
  "value-drop": "📉",
  security: "⚠️",
  liquidity: "⚠️",
  poisoning: "🚩",
  mint: "🪙",
  "large-transfer": "🐋",
};

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Telegram only accepts link buttons to public https sites; on a local test server the link goes in the text. */
export function isPublicSite(site: URL): boolean {
  return site.protocol === "https:" && !/^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(site.hostname);
}

/** A CRYPY page in the given language (English by default). */
export function alertLink(site: URL, path: string, locale = "en"): string {
  return new URL(`/${locale}${path}`, site).toString();
}

export function telegramAlert(
  alert: AlertRecord,
  site: URL,
  texts: AlertTexts = englishAlerts,
): { html: string; buttons: TelegramButton[][] } {
  const { t } = texts;
  const link = alertLink(site, alert.details.path, texts.locale);
  const lines = [`<b>${ICON[alert.kind]} ${escapeHtml(alert.title)}</b>`, ...alert.details.lines.map(escapeHtml)];
  const row: TelegramButton[] = [];
  if (isPublicSite(site)) row.push({ text: t("open"), url: link });
  else lines.push(escapeHtml(t("openText", { link })));
  if (alert.details.muteItemId) row.push({ text: t("mute"), callback_data: `mute:${alert.details.muteItemId}` });
  return { html: lines.join("\n"), buttons: row.length ? [row] : [] };
}

/** After quiet hours or a burst: more than MAX_SINGLE waiting alerts for one person go out as one summary message. */
export const MAX_SINGLE = 5;

export function telegramDigest(
  alerts: AlertRecord[],
  site: URL,
  texts: AlertTexts = englishAlerts,
): { html: string; buttons: TelegramButton[][] } {
  const { t } = texts;
  const shown = alerts.slice(0, MAX_SINGLE);
  const lines = [
    `<b>🔔 ${escapeHtml(t("digestTitle", { count: String(alerts.length) }))}</b>`,
    ...shown.map((a) => `${ICON[a.kind]} ${escapeHtml(a.title)}`),
  ];
  if (alerts.length > shown.length)
    lines.push(escapeHtml(t("digestMore", { count: String(alerts.length - shown.length) })));
  const link = alertLink(site, "/tools/watchlist", texts.locale);
  if (isPublicSite(site)) return { html: lines.join("\n"), buttons: [[{ text: t("seeAll"), url: link }]] };
  lines.push(escapeHtml(t("seeAllText", { link })));
  return { html: lines.join("\n"), buttons: [] };
}

/** The "Send test" button on the page. */
export function telegramTest(
  site: URL,
  texts: AlertTexts = englishAlerts,
): { html: string; buttons: TelegramButton[][] } {
  const { t } = texts;
  return telegramAlert(
    {
      kind: "received",
      severity: "info",
      title: t("testTitle"),
      details: {
        summary: "",
        lines: [t("testLine"), t("testNoSign")],
        path: "/tools/watchlist",
        muteItemId: null,
      },
    },
    site,
    texts,
  );
}

/**
 * Browser notifications (F-225): the same alert as a short title and body, and a link on CRYPY's own site (the service
 * worker opens only same-site paths), in the person's language like the Telegram messages.
 */
export interface PushMessage {
  title: string;
  body: string;
  /** Path on CRYPY, with the language prefix. */
  url: string;
  /** Same tag: a newer notification replaces the older one in the browser's list. */
  tag: string;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function pushAlert(alert: AlertRecord, locale = "en"): PushMessage {
  return {
    title: clip(`${ICON[alert.kind]} ${alert.title}`, 120),
    body: clip(alert.details.summary || alert.details.lines[0] || "", 240),
    url: `/${locale}${alert.details.path}`,
    tag: `crypy-${alert.kind}-${alert.details.path}`.slice(0, 120),
  };
}

export function pushDigest(alerts: AlertRecord[], texts: AlertTexts = englishAlerts): PushMessage {
  const { t } = texts;
  const shown = alerts.slice(0, 3).map((a) => a.title);
  const more = alerts.length - shown.length;
  return {
    title: `🔔 ${t("digestTitle", { count: String(alerts.length) })}`,
    body: clip(
      more > 0 ? `${shown.join(" · ")} · ${t("digestMore", { count: String(more) })}` : shown.join(" · "),
      240,
    ),
    url: `/${texts.locale}/tools/watchlist`,
    tag: "crypy-digest",
  };
}

export function pushTest(texts: AlertTexts = englishAlerts): PushMessage {
  return {
    title: texts.t("testTitle"),
    body: texts.t("pushTestBody"),
    url: `/${texts.locale}/tools/watchlist`,
    tag: "crypy-test",
  };
}
