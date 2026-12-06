import type { Locale } from "@/i18n/locales";
import type { LearnGuideMeta, LearnGuideText } from "../types";
import createAToken from "./en/create-a-token.json";
import createATokenEs from "./es/create-a-token.json";
import createATokenPtBR from "./pt-BR/create-a-token.json";
import createATokenRu from "./ru/create-a-token.json";
import createATokenTr from "./tr/create-a-token.json";
import createATokenVi from "./vi/create-a-token.json";
import createATokenZhCN from "./zh-CN/create-a-token.json";

/**
 * Learn guides written ahead of a launch and kept off the site until then: they are not in `guideMetas`, so the hub,
 * the sitemap, tool pages and `/learn/<slug>` don't know them (the address answers 404).
 *
 * To publish one at launch: move each language's file to `src/content/learn/<locale>/` and register it in that
 * folder's `index.ts`, add its meta to `guideMetas` (and to its related guides' lists); `tests/unit/learn-content.test.ts`
 * then checks it like every other guide.
 */
export const preparedGuides: readonly {
  meta: LearnGuideMeta;
  text: LearnGuideText;
  translations: Partial<Record<Locale, LearnGuideText>>;
}[] = [
  {
    // Token Creator launch (prepared 2026-12-06; the in-tool beginner guide at /token-creator/guide is live).
    meta: {
      slug: "create-a-token",
      topic: "token-scams",
      tool: "token-creator",
      related: ["liquidity-lock", "honeypot-token", "check-token-scam"],
      published: "",
      updated: "",
    },
    text: createAToken as LearnGuideText,
    translations: {
      es: createATokenEs as LearnGuideText,
      "pt-BR": createATokenPtBR as LearnGuideText,
      ru: createATokenRu as LearnGuideText,
      tr: createATokenTr as LearnGuideText,
      vi: createATokenVi as LearnGuideText,
      "zh-CN": createATokenZhCN as LearnGuideText,
    },
  },
];
