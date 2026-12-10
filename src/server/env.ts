import "server-only";
import { z } from "zod";

/**
 * Server-only settings. Never import this file from a client component.
 * Every key is optional: without any provider keys CRYPY uses free public RPC endpoints.
 */
const urlList = z
  .string()
  .optional()
  .transform((value) =>
    value
      ? value
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
      : [],
  )
  .pipe(z.array(z.url({ protocol: /^https$/ })));

const schema = z.object({
  ALCHEMY_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{16,64}$/, "ALCHEMY_API_KEY looks malformed")
    .optional(),
  /** Extra free providers, comma-separated https URLs (dRPC, Ankr, Chainstack, Infura…). */
  ETH_RPC_URLS: urlList,
  BSC_RPC_URLS: urlList,
  BASE_RPC_URLS: urlList,
  ARBITRUM_RPC_URLS: urlList,
  POLYGON_RPC_URLS: urlList,
  OPTIMISM_RPC_URLS: urlList,
  AVALANCHE_RPC_URLS: urlList,
  LINEA_RPC_URLS: urlList,
  /** Tron (step 1): extra free Tron JSON-RPC endpoints (https URLs ending in /jsonrpc), tried after Alchemy. */
  TRON_RPC_URLS: urlList,
  /**
   * Tron (step 1): optional free TronGrid key (trongrid.io), sent only to api.trongrid.io in the TRON-PRO-API-KEY
   * header. Without it TronGrid is strictly rate-limited and CRYPY falls back to reading common tokens one by one.
   */
  TRONGRID_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9-]{16,64}$/, "TRONGRID_API_KEY looks malformed")
    .optional(),
  /**
   * Alchemy plan and budget (server/chains/evm/alchemy-plan.ts). Pay As You Go (owner, 2026-12-08): a monthly spend
   * budget in USD at Alchemy's price per million compute units gives the month's units. The free plan: 30M units a
   * month. ALCHEMY_MONTHLY_CU, when set, is the month's units whatever the plan; ALCHEMY_DAILY_CU fixes the day instead
   * of spreading the month; ALCHEMY_CU_PER_SECOND overrides the plan's per-second pace.
   */
  ALCHEMY_PLAN: z.enum(["payg", "free"]).default("payg"),
  ALCHEMY_MONTHLY_BUDGET_USD: z.coerce.number().positive().max(100_000).default(50),
  ALCHEMY_USD_PER_MILLION_CU: z.coerce.number().positive().max(100).default(0.525),
  ALCHEMY_MONTHLY_CU: z.coerce.number().int().positive().optional(),
  ALCHEMY_DAILY_CU: z.coerce.number().int().positive().optional(),
  ALCHEMY_CU_PER_SECOND: z.coerce.number().int().positive().max(1_000_000).optional(),
  /**
   * B-035: "off" stops reading a wallet's tokens with Alchemy's Portfolio API (all chains in one list) and uses the
   * per-chain token list instead.
   */
  /** Requests per day for an extra provider whose free plan CRYPY doesn't know (known plans: provider-plans.ts). */
  RPC_DAILY_REQUESTS: z.coerce.number().int().positive().default(50_000),
  /**
   * Batch scans on the server (BATCH_SCANNER_DESIGN.md §7). Limits are settings so plans can differ later: scans
   * running at once, scans waiting in line, and two hard caps above every plan: wallets per scan and wallets per
   * network address per UTC day. Each person's plan limits (lib/plans/plans.ts) are checked first.
   */
  SCAN_MAX_RUNNING: z.coerce.number().int().positive().default(4),
  SCAN_MAX_QUEUED: z.coerce.number().int().positive().default(50),
  SCAN_MAX_WALLETS: z.coerce.number().int().positive().default(10_000),
  SCAN_DAILY_WALLETS: z.coerce.number().int().positive().default(200_000),
  /**
   * Outage drill (stabilization S2, staging only): chains listed here (comma-separated keys, e.g. "polygon") are
   * treated as down by balances, activity, approvals, token security and gas, to check that pages still show a
   * result. Set only in the server's .env.local; never leave it set in production.
   */
  CRYPY_FAULT_CHAINS: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter((part) => /^[a-z0-9-]{1,32}$/.test(part)),
    ),
  /**
   * Outage drill from a file (browser tests): each line "chain" or "chain:address" is treated as down, read again
   * within a second of a change. A relative path inside the project; unset everywhere else.
   */
  CRYPY_FAULT_FILE: z
    .string()
    .regex(/^[A-Za-z0-9._\/-]+$/, "CRYPY_FAULT_FILE must be a simple relative path")
    .refine((v) => !v.includes("..") && !v.startsWith("/"), "CRYPY_FAULT_FILE must stay inside the project")
    .optional(),
  /** M8: PostgreSQL for accounts and the watchlist (production). Without it, PGlite keeps a local database. */
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL must start with postgres:// or postgresql://")
    .optional(),
  /** PGlite folder (relative to the project) when DATABASE_URL isn't set; "memory" keeps nothing on disk. */
  PGLITE_DIR: z
    .string()
    .regex(/^(memory|[A-Za-z0-9._\/-]+)$/, "PGLITE_DIR must be a simple relative folder or 'memory'")
    .refine((v) => !v.includes(".."), "PGLITE_DIR must stay inside the project")
    .default(".data/pglite"),
  /** M8 Part 3: the Telegram bot's token from @BotFather. Without it, alerts are kept in the history but not sent. */
  TELEGRAM_BOT_TOKEN: z
    .string()
    .regex(/^\d{5,15}:[A-Za-z0-9_-]{30,64}$/, "TELEGRAM_BOT_TOKEN looks malformed")
    .optional(),
  /** Tests only: a stand-in Telegram server on this machine. Production always uses Telegram's own address. */
  TELEGRAM_API_URL: z
    .url({ protocol: /^https?$/ })
    .refine(
      (v) => v.startsWith("https://api.telegram.org") || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v),
      "TELEGRAM_API_URL may only point to Telegram or to this machine (tests)",
    )
    .default("https://api.telegram.org"),
  /** The background checker and the Telegram bot run in the server process unless this is "off". */
  CRYPY_WORKER: z.enum(["on", "off"]).default("on"),
  /**
   * M9 Part 5: wallet addresses allowed to open /admin (comma-separated). Public addresses only, never keys. Empty: no
   * one can open the admin dashboard.
   */
  ADMIN_WALLETS: z
    .string()
    .optional()
    .transform((value) =>
      value
        ? value
            .split(",")
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean)
        : [],
    )
    .pipe(z.array(z.string().regex(/^0x[0-9a-f]{40}$/, "ADMIN_WALLETS must list 0x addresses"))),
  /**
   * Token Creator: the key that signs Pro discount passes (EIP-712, 10-minute life, one use). Its address is set as
   * `passSigner` on the factories and the lock; it holds no money and can only grant the Pro price. Without it, Pro
   * passes are off and everyone pays the standard fee.
   */
  TOKEN_CREATOR_PASS_SIGNER_KEY: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/, "TOKEN_CREATOR_PASS_SIGNER_KEY must be 0x followed by 64 hex characters")
    .optional(),
  /**
   * Safe Transaction Service key (free, from Safe's developer dashboard). Optional: without it the service answers a
   * small monthly allowance per server; the key raises it. Used only for Pro's Safe multisig transactions.
   */
  SAFE_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9._-]{20,2048}$/, "SAFE_API_KEY looks malformed")
    .optional(),
  /**
   * Blockscout API key (free at dev.blockscout.com, no card: 100,000 credits a day, 5 a second). Optional: a backup
   * source of wallet activity history (Ethereum, Arbitrum, Polygon, Optimism) once Alchemy's share for activity is used
   * and Etherscan can't answer (explorer-history.ts). Without it Blockscout's keyless API allows only about 10 calls per
   * half hour.
   */
  BLOCKSCOUT_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{16,128}$/, "BLOCKSCOUT_API_KEY looks malformed")
    .optional(),
  /** Etherscan API V2 key (covers Etherscan and BscScan): contract sources, and backup activity history
   * (Ethereum, Arbitrum, Polygon; its free plan has no history for BNB Chain, Base or Optimism). */
  ETHERSCAN_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9]{20,64}$/, "ETHERSCAN_API_KEY looks malformed")
    .optional(),
  /**
   * Token Creator verification on Etherscan / BscScan. Stays "off" until the owner confirms Etherscan's terms allow
   * it for CRYPY (DEVELOPMENT_ROADMAP.md); Sourcify verification always runs.
   */
  TOKEN_CREATOR_EXPLORER_VERIFY: z.enum(["on", "off"]).default("off"),
  /**
   * Token Creator / Token Lock test networks (BSC testnet, Sepolia) for trial runs. Off by default: when off, no page,
   * API or background job offers or reads them. Only these two tools ever see test networks, even when on.
   */
  TOKEN_CREATOR_TESTNETS: z.enum(["on", "off"]).default("off"),
  /**
   * Browser notifications for watchlist alerts (Web Push, F-225). A key pair made once with `node scripts/vapid-keys.mjs`
   * (base64url: public = 65-byte P-256 point, private = 32 bytes). Both empty: the option isn't offered. Push services
   * (Google, Mozilla, Apple, Microsoft) are free; payloads are end-to-end encrypted to the browser.
   */
  VAPID_PUBLIC_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{86,88}$/, "VAPID_PUBLIC_KEY looks malformed")
    .optional(),
  VAPID_PRIVATE_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{42,44}$/, "VAPID_PRIVATE_KEY looks malformed")
    .optional(),
  /** Contact for push services (mailto: or https:); defaults to the site's address. */
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/, "VAPID_SUBJECT must be mailto: or https:")
    .max(200)
    .optional(),
});

const parsed = schema.safeParse({
  ALCHEMY_API_KEY: process.env.ALCHEMY_API_KEY || undefined,
  // ETH_RPC_URL_FALLBACK / BSC_RPC_URL_FALLBACK (M2 names) still work and are added to the lists.
  ETH_RPC_URLS: [process.env.ETH_RPC_URLS, process.env.ETH_RPC_URL_FALLBACK].filter(Boolean).join(",") || undefined,
  BSC_RPC_URLS: [process.env.BSC_RPC_URLS, process.env.BSC_RPC_URL_FALLBACK].filter(Boolean).join(",") || undefined,
  BASE_RPC_URLS: process.env.BASE_RPC_URLS || undefined,
  ARBITRUM_RPC_URLS: process.env.ARBITRUM_RPC_URLS || undefined,
  POLYGON_RPC_URLS: process.env.POLYGON_RPC_URLS || undefined,
  OPTIMISM_RPC_URLS: process.env.OPTIMISM_RPC_URLS || undefined,
  AVALANCHE_RPC_URLS: process.env.AVALANCHE_RPC_URLS || undefined,
  LINEA_RPC_URLS: process.env.LINEA_RPC_URLS || undefined,
  ALCHEMY_PLAN: process.env.ALCHEMY_PLAN || undefined,
  ALCHEMY_MONTHLY_BUDGET_USD: process.env.ALCHEMY_MONTHLY_BUDGET_USD || undefined,
  ALCHEMY_USD_PER_MILLION_CU: process.env.ALCHEMY_USD_PER_MILLION_CU || undefined,
  TRON_RPC_URLS: process.env.TRON_RPC_URLS || undefined,
  TRONGRID_API_KEY: process.env.TRONGRID_API_KEY || undefined,
  ALCHEMY_MONTHLY_CU: process.env.ALCHEMY_MONTHLY_CU || undefined,
  ALCHEMY_DAILY_CU: process.env.ALCHEMY_DAILY_CU || undefined,
  ALCHEMY_CU_PER_SECOND: process.env.ALCHEMY_CU_PER_SECOND || undefined,
  RPC_DAILY_REQUESTS: process.env.RPC_DAILY_REQUESTS || undefined,
  SCAN_MAX_RUNNING: process.env.SCAN_MAX_RUNNING || undefined,
  SCAN_MAX_QUEUED: process.env.SCAN_MAX_QUEUED || undefined,
  SCAN_MAX_WALLETS: process.env.SCAN_MAX_WALLETS || undefined,
  SCAN_DAILY_WALLETS: process.env.SCAN_DAILY_WALLETS || undefined,
  CRYPY_FAULT_CHAINS: process.env.CRYPY_FAULT_CHAINS || undefined,
  CRYPY_FAULT_FILE: process.env.CRYPY_FAULT_FILE || undefined,
  DATABASE_URL: process.env.DATABASE_URL || undefined,
  PGLITE_DIR: process.env.PGLITE_DIR || undefined,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || undefined,
  TELEGRAM_API_URL: process.env.TELEGRAM_API_URL || undefined,
  CRYPY_WORKER: process.env.CRYPY_WORKER || undefined,
  ADMIN_WALLETS: process.env.ADMIN_WALLETS || undefined,
  TOKEN_CREATOR_PASS_SIGNER_KEY: process.env.TOKEN_CREATOR_PASS_SIGNER_KEY || undefined,
  ETHERSCAN_API_KEY: process.env.ETHERSCAN_API_KEY || undefined,
  BLOCKSCOUT_API_KEY: process.env.BLOCKSCOUT_API_KEY || undefined,
  SAFE_API_KEY: process.env.SAFE_API_KEY || undefined,
  TOKEN_CREATOR_EXPLORER_VERIFY: process.env.TOKEN_CREATOR_EXPLORER_VERIFY || undefined,
  TOKEN_CREATOR_TESTNETS: process.env.TOKEN_CREATOR_TESTNETS || undefined,
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || undefined,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || undefined,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || undefined,
});

if (!parsed.success) {
  // Fail loudly at startup with the variable names only, never their values.
  throw new Error(`Invalid server environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
}

export const serverEnv = parsed.data;
