/**
 * CRYPY plans (owner decision 2026-12-03): three levels, the same rules everywhere.
 *
 *  - visitor: no account; daily counts per visitor (IP-based key, never stored as an address);
 *  - free:    signed in with a wallet (no email, no money); higher limits;
 *  - pro:     $6 a month or $49 a year; very high limits.
 *
 * Basic safety is never limited: token checks, the approvals list, single revokes, the signature and website checks,
 * address and transaction pages, calculators and developer tools. Paying never changes what a check says.
 * Pure and browser-safe: pages show the limits, the server enforces them.
 */
export type Tier = "visitor" | "free" | "pro";

export interface Limits {
  /** Bulk scan on CRYPY's servers: wallets per scan and scans per UTC day. */
  serverScanWallets: number;
  serverScansPerDay: number;
  /** Bulk scan in the visitor's browser (a soft limit: the code runs on their computer). */
  browserScanWallets: number;
  /** Bulk scan exports besides CSV (Excel and JSON). */
  richExports: boolean;
  /** Portfolio wallets. */
  portfolioWallets: number;
  /** Watchlist items (alerts need an account). */
  watchItems: number;
  /** Activity: CSV export. */
  activityExport: boolean;
  /** Activity: "Load older" pages after the first one (Infinity = full history). */
  activityOlderPages: number;
  /** Batch revoke (many approvals in one confirmation) without the per-batch fee. */
  freeBatchRevoke: boolean;
  /** Saved scan lists with scheduled re-scans and change alerts (Bulk scan Pro, X-28). */
  savedLists: number;
  /** Batch Scanner token discovery: wallets looked through per run, and runs per UTC day. */
  discoverWallets: number;
  discoveriesPerDay: number;
  /** Server scans of balances at a past date or block (archive reads). */
  pastScans: boolean;
  /** Holder snapshots started per UTC day (each reads a token's whole transfer history). */
  snapshotsPerDay: number;
  /** Approval histories a day (free for everyone: basic safety). */
  approvalHistoriesPerDay: number;
  /** Full holder lists without spending credits (others see the 50 largest holders, or unlock with credits). */
  fullHolderLists: boolean;
}

export const LIMITS: Record<Tier, Limits> = {
  visitor: {
    serverScanWallets: 50,
    serverScansPerDay: 3,
    browserScanWallets: 100,
    richExports: false,
    portfolioWallets: 5,
    watchItems: 0,
    activityExport: false,
    activityOlderPages: 2,
    freeBatchRevoke: false,
    savedLists: 0,
    discoverWallets: 25,
    discoveriesPerDay: 3,
    pastScans: false,
    snapshotsPerDay: 2,
    approvalHistoriesPerDay: 3,
    fullHolderLists: false,
  },
  free: {
    serverScanWallets: 100,
    serverScansPerDay: 10,
    browserScanWallets: 200,
    richExports: false,
    portfolioWallets: 10,
    watchItems: 3,
    activityExport: true,
    activityOlderPages: 2,
    freeBatchRevoke: false,
    savedLists: 0,
    discoverWallets: 100,
    discoveriesPerDay: 10,
    pastScans: false,
    snapshotsPerDay: 5,
    approvalHistoriesPerDay: 10,
    fullHolderLists: false,
  },
  pro: {
    serverScanWallets: 10_000,
    serverScansPerDay: 50,
    browserScanWallets: 10_000,
    richExports: true,
    portfolioWallets: 50,
    watchItems: 50,
    activityExport: true,
    activityOlderPages: Infinity,
    freeBatchRevoke: true,
    savedLists: 20,
    discoverWallets: 500,
    discoveriesPerDay: 50,
    pastScans: true,
    snapshotsPerDay: 10,
    approvalHistoriesPerDay: 30,
    fullHolderLists: true,
  },
};

/** Largest scan anyone can run (Pro, or with prepaid scan credits). */
export const MAX_SCAN_WALLETS = 10_000;

/** What can be bought. Prices in US cents. */
export type ProductId = "pro-month" | "pro-year" | "scan-credits" | "batch-revoke";

export interface Product {
  id: ProductId;
  cents: number;
  /** Pro days added. */
  proDays?: number;
  /** Prepaid Bulk scan credits added (1 credit = 1 wallet above the plan's limit). */
  scanCredits?: number;
}

export const PRODUCTS: Record<ProductId, Product> = {
  "pro-month": { id: "pro-month", cents: 600, proDays: 30 },
  "pro-year": { id: "pro-year", cents: 4_900, proDays: 365 },
  "scan-credits": { id: "scan-credits", cents: 100, scanCredits: 5_000 },
  "batch-revoke": { id: "batch-revoke", cents: 100 },
};

/** Products bought on the Pro page (batch revoke is paid inside its own transaction, see the Approvals tab). */
export const SHOP_PRODUCTS: readonly ProductId[] = ["pro-month", "pro-year", "scan-credits"];

export function tierOf(user: { plan: string; planUntil: Date | string | null } | null, now: Date = new Date()): Tier {
  if (!user) return "visitor";
  const until = user.planUntil ? new Date(user.planUntil) : null;
  return user.plan === "pro" && until && until.getTime() > now.getTime() ? "pro" : "free";
}

/** JSON-safe limits (Infinity is sent as null). */
export function limitsJson(tier: Tier): Record<keyof Limits, number | boolean | null> {
  return Object.fromEntries(Object.entries(LIMITS[tier]).map(([k, v]) => [k, v === Infinity ? null : v])) as Record<
    keyof Limits,
    number | boolean | null
  >;
}

/**
 * What a server scan of `wallets` wallets costs (owner decision 2026-12-03, "fair credits"):
 *  - while today's free scans last, a scan is free up to the plan's wallets per scan, and each wallet above that
 *    costs 1 credit;
 *  - once today's free scans are used, a signed-in person can keep scanning on credits: every wallet costs 1 credit;
 *  - visitors have no credits: past their limits a scan is refused.
 * The page shows this before a scan starts; the server applies the same rule.
 */
export type ScanCost =
  | { ok: true; freeUse: boolean; credits: number }
  | { ok: false; reason: "plan-limit" | "daily-scans"; creditsNeeded: number };

export function scanCost(input: {
  limits: Limits;
  signedIn: boolean;
  usedToday: number;
  credits: number;
  wallets: number;
}): ScanCost {
  const { limits, signedIn, usedToday, credits, wallets } = input;
  if (usedToday < limits.serverScansPerDay) {
    const extra = Math.max(0, wallets - limits.serverScanWallets);
    if (extra === 0) return { ok: true, freeUse: true, credits: 0 };
    if (signedIn && credits >= extra) return { ok: true, freeUse: true, credits: extra };
    return { ok: false, reason: "plan-limit", creditsNeeded: extra };
  }
  if (signedIn && wallets > 0 && credits >= wallets) return { ok: true, freeUse: false, credits: wallets };
  return { ok: false, reason: "daily-scans", creditsNeeded: wallets };
}

/** The next 00:00 UTC, when daily uses start again. */
export function nextUtcMidnight(now: Date = new Date()): Date {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return next;
}
