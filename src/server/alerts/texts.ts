import "server-only";
import { isLocale } from "@/i18n/locales";
import { loadMessages } from "@/i18n/messages";
import { type AlertTexts, alertTexts, englishAlerts } from "@/lib/alerts/texts";

/** Alert texts per site language, loaded once (English fills missing keys; an unknown language is English). */
const cache = new Map<string, Promise<AlertTexts>>();

export function textsFor(locale: string | null | undefined): Promise<AlertTexts> {
  const code = locale && isLocale(locale) ? locale : "en";
  if (code === "en") return Promise.resolve(englishAlerts);
  let hit = cache.get(code);
  if (!hit) {
    hit = loadMessages(code)
      .then((messages) => alertTexts(code, messages as Record<string, unknown>))
      .catch(() => englishAlerts);
    cache.set(code, hit);
  }
  return hit;
}
