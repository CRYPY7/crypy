/**
 * Tool registry. Navigation, the All tools menu, the home page grid and the
 * per-tool landing pages are all generated from this list.
 *
 * Adding a tool = one entry here + its texts in `messages/en.json` under `tools.<id>`.
 * `status` must stay "soon" until the tool works with real data and has been verified.
 */
import { tcToolStatus } from "./token-creator";

export const toolCategories = [
  "security",
  "wallet",
  "network",
  "monitoring",
  "calculators",
  "developer",
  "utilities",
] as const;
export type ToolCategory = (typeof toolCategories)[number];

export const toolIds = [
  "token-security",
  "approval-checker",
  "balance-scanner",
  "batch-balance",
  "address-analyzer",
  "portfolio",
  "tx-checker",
  "gas-tracker",
  "watchlist",
  "unit-converter",
  "hex-converter",
  "address-formatter",
  "timestamp-block",
  "tx-decoder",
  "token-valuation",
  "apy-calculator",
  "loan-to-value",
  "impermanent-loss",
  "slippage-calculator",
  "signature-decoder",
  "keccak-hash",
  "abi-encoder",
  "encoding-converter",
  "json-csv",
  "signature-verifier",
  "raw-tx-decoder",
  "file-hash",
  "bitcoin-fee",
  "address-book",
  "profit-calculator",
  "bytecode-compare",
  "nft-uri-decoder",
  "calldata-gas",
  "site-checker",
  "add-network",
  "contract-reader",
  "tx-preview",
  "holder-snapshot",
  "wallet-statement",
  "token-creator",
  "token-lock",
  "add-liquidity",
  "vesting-calculator",
  "pool-lookup",
  "address-predictor",
] as const;
export type ToolId = (typeof toolIds)[number];

/**
 * "testnet": open on test networks only (test coins, no value) while the main networks are coming. Only the Token
 * Creator, Token Lock and Add Liquidity use it, decided by where CRYPY's contracts are deployed (below).
 */
export type ToolStatus = "live" | "beta" | "testnet" | "soon";

export type ToolIconName =
  | "crosshair"
  | "shield-alert"
  | "key-round"
  | "wallet"
  | "activity"
  | "chart-pie"
  | "receipt"
  | "scroll-text"
  | "fuel"
  | "bell"
  | "calculator"
  | "binary"
  | "at-sign"
  | "clock"
  | "code-xml"
  | "layers"
  | "coins"
  | "percent"
  | "scale"
  | "droplets"
  | "trending-down"
  | "file-signature"
  | "hash"
  | "braces"
  | "repeat"
  | "sheet"
  | "badge-check"
  | "file-code"
  | "file-check"
  | "bitcoin"
  | "book-user"
  | "wrench"
  | "trending-up"
  | "hourglass"
  | "waves"
  | "git-compare"
  | "image"
  | "gauge"
  | "globe"
  | "network"
  | "book-open-check"
  | "scan-eye"
  | "users"
  | "factory"
  | "lock";

export interface ToolDefinition {
  id: ToolId;
  category: ToolCategory;
  icon: ToolIconName;
  status: ToolStatus;
  /** Roadmap milestone in which the tool becomes available. */
  milestone: `M${number}` | `U${number}` | "revenue-a" | "revenue-b";
  /** Shown as a question tile on the home page. */
  featured?: boolean;
  requiresAccount?: boolean;
  /** Shows a "New" badge in navigation for a while after launch. */
  isNew?: boolean;
}

export const tools: readonly ToolDefinition[] = [
  {
    id: "token-security",
    category: "security",
    icon: "shield-alert",
    status: "live",
    milestone: "M5",
    featured: true,
    isNew: true,
  },
  {
    id: "approval-checker",
    category: "security",
    icon: "key-round",
    status: "live",
    milestone: "M6",
    featured: true,
    isNew: true,
  },
  { id: "balance-scanner", category: "wallet", icon: "wallet", status: "live", milestone: "M3", featured: true },
  { id: "batch-balance", category: "wallet", icon: "layers", status: "live", milestone: "M4.5", isNew: true },
  {
    id: "address-analyzer",
    category: "wallet",
    icon: "activity",
    status: "live",
    milestone: "M7",
    featured: true,
    isNew: true,
  },
  { id: "portfolio", category: "wallet", icon: "chart-pie", status: "live", milestone: "M8", isNew: true },
  { id: "tx-checker", category: "network", icon: "receipt", status: "live", milestone: "M4", featured: true },
  {
    id: "gas-tracker",
    category: "network",
    icon: "fuel",
    status: "live",
    milestone: "M7",
    isNew: true,
  },
  { id: "watchlist", category: "monitoring", icon: "bell", status: "live", milestone: "M8", requiresAccount: true },
  { id: "unit-converter", category: "utilities", icon: "calculator", status: "live", milestone: "M2.5" },
  { id: "hex-converter", category: "developer", icon: "binary", status: "live", milestone: "M2.5" },
  { id: "address-formatter", category: "utilities", icon: "at-sign", status: "live", milestone: "M2.5" },
  {
    id: "timestamp-block",
    category: "utilities",
    icon: "clock",
    status: "live",
    milestone: "M7",
    isNew: true,
  },
  { id: "tx-decoder", category: "developer", icon: "code-xml", status: "live", milestone: "M2.5" },
  { id: "token-valuation", category: "calculators", icon: "coins", status: "live", milestone: "U1", isNew: true },
  { id: "apy-calculator", category: "calculators", icon: "percent", status: "live", milestone: "U1", isNew: true },
  { id: "loan-to-value", category: "calculators", icon: "scale", status: "live", milestone: "U2", isNew: true },
  { id: "impermanent-loss", category: "calculators", icon: "droplets", status: "live", milestone: "U2", isNew: true },
  {
    id: "slippage-calculator",
    category: "calculators",
    icon: "trending-down",
    status: "live",
    milestone: "U2",
    isNew: true,
  },
  {
    id: "signature-decoder",
    category: "security",
    icon: "file-signature",
    status: "live",
    milestone: "U2",
    isNew: true,
  },
  { id: "keccak-hash", category: "developer", icon: "hash", status: "live", milestone: "U3", isNew: true },
  { id: "address-predictor", category: "developer", icon: "crosshair", status: "live", milestone: "U10", isNew: true },
  { id: "abi-encoder", category: "developer", icon: "braces", status: "live", milestone: "U3", isNew: true },
  { id: "encoding-converter", category: "developer", icon: "repeat", status: "live", milestone: "U3", isNew: true },
  { id: "json-csv", category: "developer", icon: "sheet", status: "live", milestone: "U3", isNew: true },
  { id: "signature-verifier", category: "security", icon: "badge-check", status: "live", milestone: "U4", isNew: true },
  { id: "raw-tx-decoder", category: "developer", icon: "file-code", status: "live", milestone: "U4", isNew: true },
  { id: "file-hash", category: "security", icon: "file-check", status: "live", milestone: "U4", isNew: true },
  { id: "bitcoin-fee", category: "calculators", icon: "bitcoin", status: "live", milestone: "U4", isNew: true },
  { id: "address-book", category: "wallet", icon: "book-user", status: "live", milestone: "U4", isNew: true },
  {
    id: "profit-calculator",
    category: "calculators",
    icon: "trending-up",
    status: "live",
    milestone: "U5",
    isNew: true,
  },
  { id: "bytecode-compare", category: "developer", icon: "git-compare", status: "live", milestone: "U5", isNew: true },
  { id: "nft-uri-decoder", category: "developer", icon: "image", status: "live", milestone: "U5", isNew: true },
  { id: "calldata-gas", category: "developer", icon: "gauge", status: "live", milestone: "U5", isNew: true },
  { id: "site-checker", category: "security", icon: "globe", status: "live", milestone: "U6", isNew: true },
  { id: "add-network", category: "wallet", icon: "network", status: "live", milestone: "U7", isNew: true },
  {
    id: "contract-reader",
    category: "developer",
    icon: "book-open-check",
    status: "live",
    milestone: "U7",
    isNew: true,
  },
  { id: "tx-preview", category: "security", icon: "scan-eye", status: "live", milestone: "U7", isNew: true },
  // Revenue Phase A (owner decision 2026-12-04): preview free, full list with Pro or scan credits.
  { id: "holder-snapshot", category: "wallet", icon: "users", status: "live", milestone: "revenue-a", isNew: true },
  // Wallet Statement (owner-approved plan, 2026-12-10): free with limits, full with Pro or a single statement.
  {
    id: "wallet-statement",
    category: "wallet",
    icon: "scroll-text",
    status: "live",
    milestone: "revenue-a",
    isNew: true,
  },
  // Revenue Phase B (owner decision 2026-12-07): open on test networks now; live as soon as a main-network address is
  // in config/token-creator.ts (tcToolStatus). The test networks also need TOKEN_CREATOR_TESTNETS=on on the server.
  {
    id: "token-creator",
    category: "developer",
    icon: "factory",
    status: tcToolStatus("factory"),
    milestone: "revenue-b",
  },
  { id: "token-lock", category: "developer", icon: "lock", status: tcToolStatus("lock"), milestone: "revenue-b" },
  // TC-3 (2026-12-07): opens with the Token Creator.
  {
    id: "add-liquidity",
    category: "developer",
    icon: "droplets",
    status: tcToolStatus("factory"),
    milestone: "revenue-b",
  },
  // X-06 (2026-12-07): browser-only, no data source.
  {
    id: "vesting-calculator",
    category: "calculators",
    icon: "hourglass",
    status: "live",
    milestone: "U9",
    isNew: true,
  },
  // F-104 (2026-12-07): v2 pools from the chain, on the Token Creator's exchange list. One multicall: Free.
  { id: "pool-lookup", category: "developer", icon: "waves", status: "live", milestone: "U9", isNew: true },
];

export function getTool(id: string): ToolDefinition | undefined {
  return tools.find((tool) => tool.id === id);
}
