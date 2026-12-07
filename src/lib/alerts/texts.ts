import { createTranslator } from "next-intl";
import en from "../../../messages/en.json";

/**
 * Alert texts in the watcher's language (Telegram, browser notifications and the alert history). Built from the
 * `alertMessages` messages of a locale (English fills any gap); the risk names come from the same locale's Token
 * Security texts. Pure: the server loads the messages, tests use English.
 */
export type AlertValues = Record<string, string | number>;

export interface AlertTexts {
  locale: string;
  t: (key: string, values?: AlertValues) => string;
  /** A Token Security risk's short title, without placeholders. */
  risk: (id: string) => string;
}

type Tree = Record<string, unknown>;

export function alertTexts(locale: string, messages: Tree): AlertTexts {
  const translate = createTranslator({
    locale,
    messages: messages as never,
    namespace: "alertMessages" as never,
  }) as unknown as (key: string, values?: AlertValues) => string;
  const checks = ((messages.entity as Tree | undefined)?.tokenSecurity as Tree | undefined)?.checks as
    Record<string, { risk?: { title?: string } }> | undefined;
  return {
    locale,
    t: (key, values) => translate(key, values),
    risk: (id) =>
      (checks?.[id]?.risk?.title ?? id)
        .replace(/\{[^}]+\}/g, "")
        .replace(/\s+/g, " ")
        .trim(),
  };
}

export const englishAlerts: AlertTexts = alertTexts("en", en as Tree);
