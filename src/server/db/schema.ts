import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * CRYPY's database (M8). Kept deliberately small: who signed in (their wallet addresses), their sessions, the one-time
 * sign-in codes, and what they watch. No email, no password, no IP addresses. Deleting a user deletes everything
 * below it (ON DELETE CASCADE). Addresses are stored as CAIP-10 ids, so other chain families fit without changes.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** "free" or "pro" (Pro counts only while `planUntil` is in the future; lib/plans/plans.ts). */
  plan: text("plan").notNull().default("free"),
  planUntil: timestamp("plan_until", { withTimezone: true }),
  /** Prepaid Bulk scan credits: 1 credit = 1 wallet above the plan's per-scan limit. Never expire. */
  scanCredits: integer("scan_credits").notNull().default(0),
  /** Single wallet statements bought and not used yet. Never expire. */
  statementCredits: integer("statement_credits").notNull().default(0),
  /** Last Pro-ending reminder sent, as "<days>:<plan end ISO date>" (server/plans/reminders.ts), so each is sent once. */
  proReminder: text("pro_reminder"),
  /** Telegram chat that receives alerts (M8 Part 3). Set by the bot when the person presses Start with their code. */
  telegramChatId: text("telegram_chat_id").unique(),
  telegramUsername: text("telegram_username"),
  telegramLinkedAt: timestamp("telegram_linked_at", { withTimezone: true }),
  /** Quiet hours in minutes after midnight in `timeZone` (approved default 23:00–07:00): alerts wait until they end. */
  quietOn: boolean("quiet_on").notNull().default(true),
  quietStart: smallint("quiet_start").notNull().default(1380),
  quietEnd: smallint("quiet_end").notNull().default(420),
  /** IANA time zone from the person's browser, used only for quiet hours. */
  timeZone: text("time_zone").notNull().default("UTC"),
  /** Site language last used on the Watchlist page: alerts, the bot's replies and links use it. */
  locale: text("locale").notNull().default("en"),
});

/** A wallet that signed in. One user can later link several wallets. `accountId` is CAIP-10 with a lower-case address. */
export const accounts = pgTable("accounts", {
  accountId: text("account_id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sign-in sessions. Only a SHA-256 hash of the cookie's token is stored, so a database copy can't be used to sign in. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** One-time codes put into the sign-in message (EIP-4361 nonce). Deleted when used or expired. */
export const signInNonces = pgTable("sign_in_nonces", {
  nonce: text("nonce").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/**
 * What a user watches. `kind` "address": a wallet or contract, watched on every supported chain (`chain` empty).
 * `kind` "token": one token contract on one chain. `rules` holds the alert choices (lib/watchlist/rules.ts).
 */
export const watchItems = pgTable(
  "watch_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    chain: text("chain").notNull().default(""),
    target: text("target").notNull(),
    label: text("label").notNull().default(""),
    rules: jsonb("rules").notNull(),
    /** "Mute this wallet" from a Telegram alert or the page: nothing is sent for it until unmuted. */
    muted: boolean("muted").notNull().default(false),
    /** What the checker last saw (values, security summary, liquidity), to tell what changed. */
    state: jsonb("state").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("watch_items_unique").on(t.userId, t.kind, t.chain, t.target),
    index("watch_items_user_idx").on(t.userId),
  ],
);

/** One-time codes that link a Telegram chat to an account (10 minutes, single use). Only a hash is stored. */
export const telegramLinkCodes = pgTable(
  "telegram_link_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("telegram_link_codes_user_idx").on(t.userId)],
);

/**
 * Browser notification subscriptions (Web Push, F-225): one row per browser that turned alerts on. The endpoint is a
 * push service address (checked against the known services before it is stored or used); p256dh and auth are the
 * browser's public encryption key and secret, so only that browser can read a notification.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/**
 * Alert history (Recent alerts). `dedupeKey` makes each event alert once even when the checker sees it twice.
 * `status`: queued (quiet hours or not sent yet), sent, failed, or no-channel (Telegram not connected).
 * Kept 90 days.
 */
export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").references(() => watchItems.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    severity: text("severity").notNull(),
    chain: text("chain").notNull().default(""),
    title: text("title").notNull(),
    details: jsonb("details").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status").notNull().default("queued"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("alerts_dedupe").on(t.userId, t.dedupeKey),
    index("alerts_user_created_idx").on(t.userId, t.createdAt),
    index("alerts_status_idx").on(t.status),
  ],
);

/** The last block the checker finished for each chain, so a restart continues where it stopped. */
export const checkerCursors = pgTable("checker_cursors", {
  chain: text("chain").primaryKey(),
  lastBlock: bigint("last_block", { mode: "bigint" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** The Portfolio list, kept on the account when the person chooses to (same format as the browser copy). */
export const portfolios = pgTable("portfolios", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Saved token security checks for the curated token pages (SEO Phase 3): CRYPY's own report, re-run about once a day
 * by the background worker. Public data only; nothing about visitors.
 */
export const tokenChecks = pgTable("token_checks", {
  /** "<chain key>:<lower-case address>" */
  id: text("id").primaryKey(),
  chain: text("chain").notNull(),
  slug: text("slug").notNull(),
  report: jsonb("report").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});

/**
 * Health check results (M9 Part 5): one row per check run, kept 90 days. Read by the public status page and the admin
 * dashboard. `detail` is a short reason with keys removed; it is shown on the admin dashboard only.
 */
export const healthChecks = pgTable(
  "health_checks",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    check: text("check").notNull(),
    status: text("status").notNull(),
    ms: integer("ms"),
    detail: text("detail"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("health_checks_checked_at_idx").on(table.checkedAt)],
);

/**
 * Status updates written by an admin for the public status page (M9 Part 5). Plain text only. `component` is a
 * status component id from lib/health/checks.ts (or null for the whole site).
 */
export const statusUpdates = pgTable(
  "status_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** ongoing | fixed | planned */
    state: text("state").notNull(),
    component: text("component"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    fixedAt: timestamp("fixed_at", { withTimezone: true }),
  },
  (table) => [index("status_updates_created_idx").on(table.createdAt)],
);

/**
 * Free-plan use per provider and UTC day (Alchemy in compute units, others in requests), saved every minute so a
 * restart doesn't reset the day's count, and so Alchemy's daily limit can follow the monthly plan. Provider names are
 * host names only (never URLs or keys).
 */
export const providerUsage = pgTable(
  "provider_usage",
  {
    day: text("day").notNull(),
    provider: text("provider").notNull(),
    requests: integer("requests").notNull().default(0),
    units: bigint("units", { mode: "number" }).notNull().default(0),
    backgroundUnits: bigint("background_units", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("provider_usage_day_provider_idx").on(table.day, table.provider)],
);

/**
 * What visitors got from each tool (stabilization S0), per 5-minute bucket: full, partial and failed requests, slow
 * ones, total time and short reason codes with counts. No addresses, hashes, IPs or anything a visitor typed.
 */
export const visitorOutcomes = pgTable(
  "visitor_outcomes",
  {
    bucket: timestamp("bucket", { withTimezone: true }).notNull(),
    tool: text("tool").notNull(),
    full: integer("full").notNull().default(0),
    partial: integer("partial").notNull().default(0),
    errors: integer("errors").notNull().default(0),
    slow: integer("slow").notNull().default(0),
    totalMs: bigint("total_ms", { mode: "number" }).notNull().default(0),
    reasons: jsonb("reasons").$type<Record<string, number>>().notNull().default({}),
  },
  (table) => [uniqueIndex("visitor_outcomes_bucket_tool_idx").on(table.bucket, table.tool)],
);

/**
 * Last good result per tool, subject and chain (stabilization S2), shown with its age when a fresh read fails. A
 * complete reading is never replaced by an incomplete one (unless it is over a day old). Wallet results are deleted 7 days after the wallet was last looked up (`used_at`); no IP
 * or visitor id is stored with them.
 */
export const savedResults = pgTable(
  "saved_results",
  {
    kind: text("kind").notNull(),
    subject: text("subject").notNull(),
    chain: text("chain").notNull(),
    data: jsonb("data").notNull(),
    /** 2 = complete reading; 1 = usable but incomplete (e.g. well-known tokens only). Never replaced by a lower one. */
    quality: smallint("quality").notNull().default(2),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("saved_results_key_idx").on(table.kind, table.subject, table.chain),
    index("saved_results_used_idx").on(table.usedAt),
  ],
);

/**
 * Shared token registry (INFRASTRUCTURE_DESIGN.md §5.3, step R1): each token's details read once and reused by every
 * visitor and tool. `unreadable` marks a contract whose name/symbol/decimals couldn't be read (usually spam); it is
 * asked again after a day. Spam verdicts and prices are filled by later steps. Rows unused for 90 days are deleted.
 */
export const tokens = pgTable(
  "tokens",
  {
    chain: text("chain").notNull(),
    /** Lower-case contract address. */
    address: text("address").notNull(),
    name: text("name"),
    symbol: text("symbol"),
    decimals: smallint("decimals"),
    unreadable: boolean("unreadable").notNull().default(false),
    /** Where the details came from: "contract" (read on-chain) or "alchemy" (its token metadata). */
    source: text("source").notNull(),
    detailsAt: timestamp("details_at", { withTimezone: true }).notNull(),
    spam: boolean("spam"),
    spamReason: text("spam_reason"),
    spamAt: timestamp("spam_at", { withTimezone: true }),
    priceUsd: text("price_usd"),
    priceAt: timestamp("price_at", { withTimezone: true }),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex("tokens_key_idx").on(table.chain, table.address), index("tokens_used_idx").on(table.usedAt)],
);

/**
 * Daily closing prices (Phase 3 foundation A), worked out once by CRYPY's own price method at the last block of each
 * UTC day (archive reads) and shared by every feature and person. A row with no price means "no reliable price that
 * day" (no pool deep enough), saved so it isn't read again. The token is a lower-case address, or "native".
 */
export const dailyPrices = pgTable(
  "daily_prices",
  {
    chain: text("chain").notNull(),
    token: text("token").notNull(),
    /** UTC day, yyyy-mm-dd. */
    day: text("day").notNull(),
    /** USD per whole token as a decimal string; null when no reliable price. */
    usd: text("usd"),
    /** The pool's DEX, or "stablecoin". */
    source: text("source"),
    /** The block the price was read at (the day's last block). */
    block: bigint("block", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("daily_prices_key").on(table.chain, table.token, table.day)],
);

/** The last block of each UTC day per network (found once from block headers, shared). */
export const dayBlocks = pgTable(
  "day_blocks",
  {
    chain: text("chain").notNull(),
    day: text("day").notNull(),
    block: bigint("block", { mode: "bigint" }).notNull(),
  },
  (table) => [uniqueIndex("day_blocks_key").on(table.chain, table.day)],
);

/**
 * Public safety lists (wallet-safety batch 1): phishing domains and drainer addresses from free lists that allow
 * commercial use (MetaMask eth-phishing-detect, ScamSniffer scam-database), refreshed daily by the worker. One row per
 * list. `payload` holds the list compactly: sorted 64-bit domain hashes in base64, or JSON for small lists. Nothing
 * about visitors is stored.
 */
export const securityLists = pgTable("security_lists", {
  source: text("source").primaryKey(),
  payload: text("payload").notNull(),
  count: integer("count").notNull(),
  /** SHA-256 of the downloaded file, to skip unchanged downloads. */
  version: text("version").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
});

/**
 * Payments (X-26). A quote fixes the amount, network, coin and the wallet that must pay, for 15 minutes; the payer's
 * transaction hash is checked on-chain by the server before anything is credited. A transaction can be used once.
 * Money goes straight from the payer's wallet to CRYPY's treasury address: CRYPY never holds it.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Kept after an account is deleted (bookkeeping): the link to the account is removed, the payment stays. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    product: text("product").notNull(),
    chain: text("chain").notNull(),
    /** "native", "usdt" or "usdc". */
    coin: text("coin").notNull(),
    /** Token contract (lower case), null for the native coin. */
    tokenAddress: text("token_address"),
    treasury: text("treasury").notNull(),
    payer: text("payer").notNull(),
    amountRaw: text("amount_raw").notNull(),
    decimals: smallint("decimals").notNull(),
    cents: integer("cents").notNull(),
    /** quoted | submitted | paid | expired | failed */
    status: text("status").notNull(),
    txHash: text("tx_hash").unique(),
    /** Amount actually received (raw), once checked. */
    receivedRaw: text("received_raw"),
    /** What was credited: Pro days and scan credits (a late or short payment gets its share). */
    creditedDays: integer("credited_days"),
    creditedScans: integer("credited_scans"),
    creditedStatements: integer("credited_statements"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [index("payments_user_idx").on(t.userId), index("payments_status_idx").on(t.status)],
);

/**
 * A single wallet statement that was paid for and made: for 24 hours the same one can be made again at no cost, so a
 * restart never loses it. `key` is a fingerprint of the wallet, token and period, never the address itself.
 */
export const statementPasses = pgTable(
  "statement_passes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("statement_passes_key").on(t.userId, t.key)],
);

/**
 * Daily use of limited features (Bulk scans), per signed-in user (`u:<id>`) or visitor (`v:<hashed key>`). Kept 7
 * days. No addresses or lists are stored.
 */
export const usageCounts = pgTable(
  "usage_counts",
  {
    subject: text("subject").notNull(),
    feature: text("feature").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [uniqueIndex("usage_counts_key").on(t.subject, t.feature, t.day)],
);

/**
 * What a signed-in person used (credits and free daily uses), for their "Plan and usage" page. Deleted with the
 * account; nothing about visitors is kept here. Kept 400 days (pruned by the worker's housekeeping).
 */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "server-scan" (later: "batch-revoke", "bulk-scan"). */
    kind: text("kind").notNull(),
    /** Wallets in the scan; chains scanned. */
    wallets: integer("wallets").notNull().default(0),
    chains: smallint("chains").notNull().default(0),
    /** Whether a free daily use was spent, and how many credits. */
    freeUse: boolean("free_use").notNull().default(false),
    credits: integer("credits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("usage_events_user").on(t.userId, t.createdAt)],
);

/** A token of a saved list (lib/scan-lists/rules.ts `listAsset`). */
export interface ListAsset {
  key: string;
  symbol: string;
  name: string;
  chains: Record<string, { address: string; decimals: number }>;
}

/**
 * Saved scan lists (Bulk scan Pro, X-28): a Pro member's wallet lists, re-scanned on request or on a schedule.
 * Addresses, chains and tokens are fixed once saved; name, schedule and alerts can change.
 */
export const scanLists = pgTable(
  "scan_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Checksummed addresses, in order (no labels: those stay in the browser). */
    addresses: jsonb("addresses").$type<string[]>().notNull(),
    wallets: integer("wallets").notNull(),
    chains: jsonb("chains").$type<string[]>().notNull(),
    tokens: jsonb("tokens").$type<Record<string, string[]>>().notNull(),
    /** The tokens' names, symbols and decimals per chain, as the page knew them (for showing results). */
    assets: jsonb("assets").$type<ListAsset[]>().notNull().default([]),
    /** "off", "daily" or "weekly". */
    schedule: text("schedule").notNull().default("off"),
    alerts: boolean("alerts").notNull().default(false),
    /** When the next scan is due (a schedule, or "Scan now"); null = not due. */
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    /** Set while a scan of this list runs (a crash leaves it; it counts as stale after 3 hours). */
    runningSince: timestamp("running_since", { withTimezone: true }),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scan_lists_user").on(t.userId, t.createdAt), index("scan_lists_due").on(t.nextRunAt)],
);

/** One finished scan of a saved list: the snapshot (lib/scan-lists/rules.ts) and what changed since the one before. */
export const scanResults = pgTable(
  "scan_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listId: uuid("list_id")
      .notNull()
      .references(() => scanLists.id, { onDelete: "cascade" }),
    /** "scheduled" or "manual". */
    trigger: text("trigger").notNull(),
    /** true when every cell was read. */
    complete: boolean("complete").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    /** ChangeSummary and the first changes, or null for the first scan. */
    changes: jsonb("changes"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("scan_results_list").on(t.listId, t.finishedAt)],
);

/**
 * What the background worker service last reported (S4: the website reads it, as the worker runs in another
 * process). One row per key, e.g. "alert-checker" → which chains the alerts checker could search.
 */
export const workerStatus = pgTable("worker_status", {
  key: text("key").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Tokens made with the CRYPY Token Creator, read from the TokenCreated events of CRYPY's own factories (never from a
 * browser's word): for "My tokens", the scanner's "Made with CRYPY Token Creator" line and automatic source
 * verification. Public on-chain facts only. Addresses are lowercase 0x strings; chain is the chain key.
 */
export const createdTokens = pgTable(
  "created_tokens",
  {
    chain: text("chain").notNull(),
    token: text("token").notNull(),
    creator: text("creator").notNull(),
    /** "standard" or "tax". */
    kind: text("kind").notNull(),
    factory: text("factory").notNull(),
    txHash: text("tx_hash").notNull(),
    block: bigint("block", { mode: "bigint" }).notNull(),
    /** Fee paid in wei (decimal string). */
    feePaid: text("fee_paid").notNull(),
    passUsed: boolean("pass_used").notNull(),
    /** Block time of the creation. */
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Sourcify: "pending", "verified" or "failed" (gave up after 24 hours). */
    sourcify: text("sourcify").notNull().default("pending"),
    /** Etherscan / BscScan: "off" (setting off), "pending", "submitted", "verified" or "failed". */
    explorer: text("explorer").notNull().default("off"),
    /** Etherscan's job id while a submission is checked. */
    explorerGuid: text("explorer_guid"),
    attempts: integer("attempts").notNull().default(0),
    /** When the verification job looks at this token next; null = nothing left to do. */
    nextTryAt: timestamp("next_try_at", { withTimezone: true }),
    /** Short, key-free reason of the last failed attempt (admin page). */
    lastError: text("last_error"),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("created_tokens_token").on(t.chain, t.token),
    index("created_tokens_creator").on(t.creator, t.createdAt),
    index("created_tokens_due").on(t.nextTryAt),
  ],
);

/** How far the Token Creator event reader got, per chain. */
export const tokenCreatorCursors = pgTable("token_creator_cursors", {
  chain: text("chain").primaryKey(),
  lastBlock: bigint("last_block", { mode: "bigint" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Token and LP Lock events read from CRYPY's lock contracts (config/token-creator.ts) by the background worker, for a
 * lock's history. The lock's current state is always read from the contract itself; this table is only the history.
 */
export const lockEvents = pgTable(
  "lock_events",
  {
    chain: text("chain").notNull(),
    /** The lock contract (lower case). */
    lock: text("lock").notNull(),
    lockId: text("lock_id").notNull(),
    /** "created", "extended", "transferred" or "withdrawn". */
    kind: text("kind").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    block: bigint("block", { mode: "bigint" }).notNull(),
    /** Block time. */
    at: timestamp("at", { withTimezone: true }).notNull(),
    /** created / withdrawn: raw token units (decimal string). */
    amount: text("amount"),
    /** created / extended: unix seconds. */
    startTime: bigint("start_time", { mode: "number" }),
    endTime: bigint("end_time", { mode: "number" }),
    /** created: the withdrawal wallet; transferred: the new one; withdrawn: who received. Lower case. */
    account: text("account"),
    /** transferred: the previous withdrawal wallet; created: the creating wallet. Lower case. */
    fromAccount: text("from_account"),
    /** created: the locked token (lower case). */
    token: text("token"),
  },
  (t) => [
    uniqueIndex("lock_events_log").on(t.chain, t.txHash, t.logIndex),
    index("lock_events_lock").on(t.chain, t.lock, t.lockId, t.block),
  ],
);

/**
 * Portfolio history: a wallet's balances at the close of a past day (task 6 speed). Past days never change, so each is
 * read once and reused. The wallet is stored only as a one-way hash (server/services/wallet-days.ts), never as its
 * address. `checked` lists the tokens read that day (JSON array; "native" for the coin) and `balances` the non-zero
 * ones (JSON object, raw amounts as strings). Rows unused for 120 days are removed.
 */
export const walletDayBalances = pgTable(
  "wallet_day_balances",
  {
    chain: text("chain").notNull(),
    walletKey: text("wallet_key").notNull(),
    day: text("day").notNull(),
    checked: text("checked").notNull(),
    balances: text("balances").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("wallet_day_balances_key").on(table.chain, table.walletKey, table.day)],
);

export const schema = {
  statementPasses,
  createdTokens,
  lockEvents,
  tokenCreatorCursors,
  workerStatus,
  scanLists,
  scanResults,
  payments,
  usageEvents,
  usageCounts,
  users,
  accounts,
  sessions,
  signInNonces,
  watchItems,
  telegramLinkCodes,
  pushSubscriptions,
  alerts,
  tokenChecks,
  healthChecks,
  statusUpdates,
  checkerCursors,
  portfolios,
  providerUsage,
  visitorOutcomes,
  savedResults,
  tokens,
  securityLists,
  dailyPrices,
  dayBlocks,
  walletDayBalances,
};
