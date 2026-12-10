import { tcToolStatus } from "@/config/token-creator";

/** Guide slugs only, without their text: small enough for the request proxy (404 for unknown guides). */
export const baseGuideSlugs: readonly string[] = [
  "check-token-scam",
  "honeypot-token",
  "liquidity-lock",
  "token-approvals",
  "unlimited-approvals",
  "address-poisoning",
  "seed-phrase-safety",
  "why-transaction-failed",
  "read-a-transaction",
  "gas-fees",
  "wei-gwei-ether",
  "checksum-addresses",
  "add-bnb-chain-to-metamask",
  "check-transaction-status",
  "find-token-holders",
  "crypto-wallet-statement",
];

/**
 * Guides written ahead of a launch (src/content/learn/prepared/): each is published by its tool's own switch, the
 * moment that tool is live on a main network (`tcToolStatus` in config/token-creator.ts: a main-network address in
 * `tokenCreatorDeployments`). Until then the hub, the sitemap, tool pages and `/learn/<slug>` don't know them (404).
 */
export const launchGuides: readonly { slug: string; contract: "factory" | "lock" }[] = [
  { slug: "create-a-token", contract: "factory" },
];

/** The launch guides published for these tool states (a parameter so tests can check both sides of the switch). */
export function launchedGuideSlugs(status: (contract: "factory" | "lock") => string = tcToolStatus): string[] {
  return launchGuides.filter((g) => status(g.contract) === "live").map((g) => g.slug);
}

/** Every guide on the site now. */
export const guideSlugs: readonly string[] = [...baseGuideSlugs, ...launchedGuideSlugs()];
