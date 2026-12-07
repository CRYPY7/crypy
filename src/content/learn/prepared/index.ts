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
 * Learn guides written ahead of a launch and kept off the site until then. Each one is published automatically when
 * its tool goes live on a main network (`launchGuides` in ../slugs.ts, switched by `tcToolStatus`): then it joins
 * `guideMetas`, the hub, the sitemap, its tools' "Learn more" lists and `/learn/<slug>`. Before that the address
 * answers 404. `tests/unit/learn-prepared.test.ts` holds them to the published guides' rules in every site language.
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
      alsoTools: ["token-lock", "add-liquidity"],
      related: ["liquidity-lock", "honeypot-token", "check-token-scam"],
      // The text's date (written 2026-12-06, last revised 2026-12-07).
      published: "2026-12-07",
      updated: "2026-12-07",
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
