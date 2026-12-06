import type { LearnGuideMeta, LearnGuideText } from "../types";
import createAToken from "./en/create-a-token.json";

/**
 * Learn guides written ahead of a launch and kept off the site until then: they are not in `guideMetas`, so the hub,
 * the sitemap, tool pages and `/learn/<slug>` don't know them (the address answers 404).
 *
 * To publish one at launch: move its English file to `src/content/learn/en/` and register it there, add its meta to
 * `guideMetas` (and its related guides' lists), and add the translations; `tests/unit/learn-content.test.ts` then
 * checks it like every other guide.
 */
export const preparedGuides: readonly { meta: LearnGuideMeta; text: LearnGuideText }[] = [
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
  },
];
