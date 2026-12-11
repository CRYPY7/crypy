/**
 * CRYPY plans (owner decision 2026-12-03): three levels, the same rules everywhere.
 *
 *  - visitor: no account; daily counts per visitor (IP-based key, never stored as an address);
 *  - free:    signed in with a wallet (no email, no money); higher limits;
 *  - pro:     $6 a month or $49 a year; very high limits.
 *
 * Owner decision 2026-12-05 (plan "CRYPY — Free vs Pro limits"): free users get a daily allowance of deep checks
 * (address, transaction and token pages read live), Ethereum and BNB Chain only (a signed-in free account may add one
 * network), shorter token, transaction and activity views, and no exports; Pro removes the allowance. Never limited:
 * single revokes, a token's serious warnings, look-alike address warnings, calculators and browser-only tools.
 * Paying never changes what a check says.
 *
 * Owner decision 2026-12-11: generous limits for visitors and free accounts while the site grows, to be tightened when
 * traffic does. How often and how much went up; what only Pro has (exports, full history, full holder
 * lists, 12-month statements, fast alerts) stays Pro. All 8 networks are open to everyone (owner, same day); the daily limits still apply. The
 * code for fewer networks (`extraChains`) stays, for when the limits are tightened. Texts that name a number: tests/unit/plan-claims.test.ts.
 * Pure and browser-safe: pages show the limits, the server enforces them.
 */
export type Tier = "visitor" | "free" | "pro";

/** Networks every plan includes (owner decision 2026-12-05). */
export const FREE_CHAINS: readonly string[] = ["ethereum", "bsc"];

/** How much of a token page a plan shows: key warnings only, all findings, or everything (holders, market…). */
export type TokenView = "warnings" | "findings" | "full";
/** How much of a token's market a plan shows. */
export type MarketView = "price" | "liquidity" | "full";

export interface Limits {
  /** Address, transaction and token pages read live, per UTC day (a page counts once a day however often it opens). */
  deepChecksPerDay: number;
  /** Networks a visitor may add to FREE_CHAINS on address pages and Portfolio (Infinity = every network). */
  extraChains: number;
  /** Address Activity: rows shown (newest first). */
  activityRows: number;
  /** Address Activity and transaction page: the full explanation (decoded calls, app names, internal transfers). */
  fullDetails: boolean;
  /** Token page. */
  tokenView: TokenView;
  marketView: MarketView;
  /** Look-alike tokens listed by the scam-clone check (Infinity = all). */
  scamClones: number;
  /** Safe multisig: pending and past transactions (owners and threshold are shown to everyone). Pro only. */
  safeTransactions: boolean;
  /** Top holders shown on a token page (Infinity = the full list). */
  topHolders: number;
  /** Token page, Market tab (F-125): largest recent transfers listed (Pro also reads 3 pages of transfers, not 1). */
  largeTransfers: number;
  /** Token page, Market tab (F-105): pools listed per design (Uniswap v4, Curve, Balancer). */
  morePools: number;
  /** Daily caps of single lookups that read the blockchain or a data service. */
  /**
   * Contract Reader reads a person starts (owner decision 2026-12-08: 10 visitors, 25 signed in, Pro no cap). Loading a
   * contract and the no-input reads made when it opens don't count.
   */
  contractReadsPerDay: number;
  /** Contract Reader: reads at a past block or date (archive node, Alchemy Pay As You Go), per UTC day. Pro only. */
  pastReadsPerDay: number;
  /** Contract Reader Write tab: tests of a transaction before sending (the send itself is never limited). */
  writeTestsPerDay: number;
  /** Contract Reader, Events tab: any block range, address filter and CSV (others: newest 50 of the last 5,000 blocks). */
  fullContractEvents: boolean;
  blockLookupsPerDay: number;
  siteChecksPerDay: number;
  txPreviewsPerDay: number;
  /** Token watchlist kept in the browser. */
  tokenWatchItems: number;
  /** Watched tokens with the large-transfer alert on (F-126: each is searched every round; Pro only). */
  largeTransferAlerts: number;
  /** How often watched wallets are checked, in minutes. */
  watchEveryMinutes: number;
  /** Bulk scan on CRYPY's servers: wallets per scan and scans per UTC day. */
  serverScanWallets: number;
  serverScansPerDay: number;
  /** Bulk scan in the visitor's browser (a soft limit: the code runs on their computer). */
  browserScanWallets: number;
  /** Every export (CSV, Excel, JSON, reports) on every tool: Pro only (owner decision 2026-12-05). */
  richExports: boolean;
  /** Portfolio wallets. */
  portfolioWallets: number;
  /** Portfolio history (F-095): the longest period shown, in days (free plans: the last 7 days as a preview). */
  portfolioHistoryDays: number;
  /** Realized profit and loss (F-097): the longest period, in days (free plans: the last 7 days as a preview). */
  realizedPnlDays: number;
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
  /** Approval histories a day. */
  approvalHistoriesPerDay: number;
  /** Wallet Statement (owner-approved plan, 2026-12-10): statements a day. */
  statementsPerDay: number;
  /** Wallet Statement: longest period, in days. */
  statementDays: number;
  /** Wallet Statement: rows shown, newest first. Totals and the balance check always cover the whole period. */
  statementRows: number;
  /**
   * Approvals list: also search the wallet's whole approval history (Alchemy eth_getLogs; owner decision 2026-12-08,
   * Pro only). Others get GoPlus, popular apps and the last few hours' events. Enforced on the server.
   */
  fullApprovalHistory: boolean;
  /** Full holder lists without spending credits (others see the 50 largest holders, or unlock with credits). */
  fullHolderLists: boolean;
}

export const LIMITS: Record<Tier, Limits> = {
  visitor: {
    serverScanWallets: 50,
    serverScansPerDay: 2,
    browserScanWallets: 100,
    richExports: false,
    portfolioWallets: 5,
    portfolioHistoryDays: 7,
    realizedPnlDays: 7,
    watchItems: 0,
    activityExport: false,
    activityOlderPages: 0,
    freeBatchRevoke: false,
    savedLists: 0,
    discoverWallets: 0,
    discoveriesPerDay: 0,
    pastScans: false,
    snapshotsPerDay: 0,
    approvalHistoriesPerDay: 2,
    statementsPerDay: 2,
    statementDays: 31,
    statementRows: 50,
    fullApprovalHistory: false,
    fullHolderLists: false,
    deepChecksPerDay: 15,
    extraChains: Infinity,
    activityRows: 25,
    fullDetails: false,
    tokenView: "findings",
    marketView: "liquidity",
    scamClones: 5,
    safeTransactions: false,
    topHolders: 50,
    largeTransfers: 5,
    morePools: 3,
    contractReadsPerDay: 25,
    pastReadsPerDay: 0,
    writeTestsPerDay: 25,
    fullContractEvents: false,
    blockLookupsPerDay: 10,
    siteChecksPerDay: 10,
    txPreviewsPerDay: 5,
    tokenWatchItems: 10,
    watchEveryMinutes: 60,
    largeTransferAlerts: 0,
  },
  free: {
    serverScanWallets: 200,
    serverScansPerDay: 5,
    browserScanWallets: 200,
    richExports: false,
    portfolioWallets: 10,
    portfolioHistoryDays: 7,
    realizedPnlDays: 7,
    watchItems: 5,
    activityExport: false,
    activityOlderPages: 0,
    freeBatchRevoke: false,
    savedLists: 0,
    discoverWallets: 25,
    discoveriesPerDay: 2,
    pastScans: false,
    snapshotsPerDay: 2,
    approvalHistoriesPerDay: 5,
    statementsPerDay: 5,
    statementDays: 31,
    statementRows: 200,
    fullApprovalHistory: false,
    fullHolderLists: false,
    deepChecksPerDay: 40,
    extraChains: Infinity,
    activityRows: 50,
    fullDetails: false,
    tokenView: "findings",
    marketView: "liquidity",
    scamClones: 20,
    safeTransactions: false,
    topHolders: 50,
    largeTransfers: 10,
    morePools: 5,
    contractReadsPerDay: 60,
    pastReadsPerDay: 0,
    writeTestsPerDay: 50,
    fullContractEvents: false,
    blockLookupsPerDay: 30,
    siteChecksPerDay: 40,
    txPreviewsPerDay: 15,
    tokenWatchItems: 25,
    watchEveryMinutes: 60,
    largeTransferAlerts: 0,
  },
  pro: {
    serverScanWallets: 10_000,
    serverScansPerDay: 50,
    browserScanWallets: 10_000,
    richExports: true,
    portfolioWallets: 50,
    portfolioHistoryDays: 365,
    realizedPnlDays: 90,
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
    statementsPerDay: 20,
    statementDays: 366,
    statementRows: 10_000,
    fullApprovalHistory: true,
    fullHolderLists: true,
    deepChecksPerDay: 1000,
    extraChains: Infinity,
    activityRows: Infinity,
    fullDetails: true,
    tokenView: "full",
    marketView: "full",
    scamClones: Infinity,
    safeTransactions: true,
    topHolders: Infinity,
    largeTransfers: 20,
    morePools: 10,
    contractReadsPerDay: Infinity,
    pastReadsPerDay: 200,
    writeTestsPerDay: Infinity,
    fullContractEvents: true,
    blockLookupsPerDay: Infinity,
    siteChecksPerDay: Infinity,
    txPreviewsPerDay: Infinity,
    tokenWatchItems: 100,
    watchEveryMinutes: 5,
    largeTransferAlerts: 10,
  },
};

/**
 * Wallet Statement sizes (owner-approved plan, 2026-12-10). Free statements cover wallets with up to 1,000 movements in
 * the period; Pro and single statements up to 10,000, then they are cut at the last full day read.
 */
export const STATEMENT_MAX_ROWS = { free: 1_000, full: 10_000 } as const;
/** Pro: movements read by statements per UTC day. */
export const STATEMENT_PRO_ROWS_PER_DAY = 20_000;
/** Length of a single ($2.99) statement, in days. */
export const STATEMENT_SINGLE_DAYS = LIMITS.pro.statementDays;

/** Largest scan anyone can run (Pro, or with prepaid scan credits). */
export const MAX_SCAN_WALLETS = 10_000;

/** What can be bought. Prices in US cents. */
export type ProductId = "statement" | "pro-month" | "pro-year" | "scan-credits" | "batch-revoke";

export interface Product {
  id: ProductId;
  cents: number;
  /** Pro days added. */
  proDays?: number;
  /** Prepaid Bulk scan credits added (1 credit = 1 wallet above the plan's limit). */
  scanCredits?: number;
  /** Single wallet statements added (the full one: 12 months, every row, downloads). */
  statements?: number;
}

export const PRODUCTS: Record<ProductId, Product> = {
  "pro-month": { id: "pro-month", cents: 600, proDays: 30 },
  "pro-year": { id: "pro-year", cents: 4_900, proDays: 365 },
  "scan-credits": { id: "scan-credits", cents: 100, scanCredits: 5_000 },
  "batch-revoke": { id: "batch-revoke", cents: 100 },
  statement: { id: "statement", cents: 299, statements: 1 },
};

/** Products bought on the Pro page (batch revoke is paid inside its own transaction, see the Approvals tab). */
export const SHOP_PRODUCTS: readonly ProductId[] = ["pro-month", "pro-year", "scan-credits", "statement"];

export function tierOf(user: { plan: string; planUntil: Date | string | null } | null, now: Date = new Date()): Tier {
  if (!user) return "visitor";
  const until = user.planUntil ? new Date(user.planUntil) : null;
  return user.plan === "pro" && until && until.getTime() > now.getTime() ? "pro" : "free";
}

/**
 * The networks a plan may read for an address: every network for signed-in accounts; otherwise FREE_CHAINS plus up to
 * `extraChains` of the ones the visitor picked, in the order picked. `capable`: networks the tool supports.
 */
export function planChains(limits: Limits, capable: readonly string[], picked: readonly string[] = []): string[] {
  if (limits.extraChains === Infinity) return [...capable];
  const extra = picked.filter((c) => capable.includes(c) && !FREE_CHAINS.includes(c)).slice(0, limits.extraChains);
  return capable.filter((c) => FREE_CHAINS.includes(c) || extra.includes(c));
}

/** Networks added in Portfolio ("base,polygon"), without the ones every plan has and without repeats. */
export function extraList(extra: string | null | undefined): string[] {
  return [...new Set((extra ?? "").split(","))].filter((c) => c !== "" && !FREE_CHAINS.includes(c));
}

/**
 * Portfolio's chain choice as a `?chains=` value: signed-in accounts read the networks each wallet uses; visitors read Ethereum and
 * BNB Chain, plus the networks the person added (`extra`, comma-separated), up to the plan's `extraChains`.
 */
export function portfolioChains(limits: Limits, extra: string | null): string {
  if (limits.extraChains === Infinity) return "used";
  const added = extraList(extra).slice(0, limits.extraChains);
  return [...FREE_CHAINS, ...added].join(",");
}

/** JSON-safe limits (Infinity is sent as null). */
export function limitsJson(tier: Tier): Record<keyof Limits, number | boolean | string | null> {
  return Object.fromEntries(Object.entries(LIMITS[tier]).map(([k, v]) => [k, v === Infinity ? null : v])) as Record<
    keyof Limits,
    number | boolean | string | null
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
