/**
 * What a visitor got from each tool (stabilization S0): a full result, a partial one (something missing, and the
 * page says so), or an error. Pure and unit-tested; reasons are short codes with chain names only, never an address,
 * a hash or anything the visitor typed.
 */
export type Outcome = "full" | "partial" | "error";

export interface Classified {
  outcome: Outcome;
  reasons: string[];
}

export type OutcomeTool =
  | "search"
  | "balances"
  | "approvals"
  | "activity"
  | "token-security"
  | "transaction"
  | "gas"
  | "batch-balance"
  | "portfolio"
  | "portfolio-safety"
  | "timestamp-block"
  | "token-info"
  | "pool-lookup"
  | "site-check"
  | "address-flags"
  | "contract-abi"
  | "contract-read"
  | "tx-preview"
  | "batch-ens"
  | "batch-discover"
  | "holder-snapshot"
  | "token-market"
  | "approval-history"
  | "wallet-statement"
  | "account"
  | "pages";

/** Tool ids in the order the admin dashboard lists them. */
export const OUTCOME_TOOLS: readonly OutcomeTool[] = [
  "search",
  "balances",
  "approvals",
  "activity",
  "token-security",
  "transaction",
  "gas",
  "batch-balance",
  "portfolio",
  "portfolio-safety",
  "timestamp-block",
  "token-info",
  "pool-lookup",
  "site-check",
  "address-flags",
  "contract-abi",
  "contract-read",
  "tx-preview",
  "batch-ens",
  "batch-discover",
  "holder-snapshot",
  "token-market",
  "approval-history",
  "wallet-statement",
  "account",
  "pages",
];

const full = (): Classified => ({ outcome: "full", reasons: [] });
const partialOrFull = (reasons: string[]): Classified =>
  reasons.length ? { outcome: "partial", reasons } : { outcome: "full", reasons: [] };

/** Removes anything that could identify what a visitor looked up: addresses, hashes, long numbers, URLs. */
export function cleanReason(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/0x[0-9a-fA-F]{6,}/g, "0x…")
    .replace(/\b\d{7,}\b/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

export function errorOutcome(error: unknown): Classified {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  return { outcome: "error", reasons: [cleanReason(message)] };
}

export function classifyOverview(o: {
  chains: { chain: string; coverage: string }[];
  unavailable: readonly string[];
  pricesAvailable: boolean;
  pending?: readonly string[];
}): Classified {
  if (o.chains.length === 0 && o.unavailable.length > 0 && !o.pending?.length)
    return { outcome: "error", reasons: ["all chains unavailable"] };
  const reasons = [
    ...o.unavailable.map((c) => `chain unavailable: ${c}`),
    ...(o.pending ?? []).map((c) => `chain still reading: ${c}`),
    ...o.chains.filter((c) => c.coverage !== "full").map((c) => `token list ${c.coverage}: ${c.chain}`),
    ...(o.pricesAvailable ? [] : ["prices unavailable"]),
  ];
  return partialOrFull(reasons);
}

export function classifyApprovals(r: {
  chains: { chain: string; sources: { goplus: string; recentLogs: boolean; knownSpenders?: boolean } }[];
  unavailable: readonly string[];
}): Classified {
  if (r.chains.length === 0 && r.unavailable.length > 0)
    return { outcome: "error", reasons: ["all chains unavailable"] };
  const reasons = [
    ...r.unavailable.map((c) => `chain unavailable: ${c}`),
    ...r.chains.filter((c) => c.sources.goplus !== "ok").map((c) => `goplus ${c.sources.goplus}: ${c.chain}`),
    // Recent events are searched per held token: with none held there is nothing to search (the page says nothing).
    ...r.chains
      .filter((c) => c.sources.knownSpenders !== false && !c.sources.recentLogs)
      .map((c) => `recent events not searched: ${c.chain}`),
  ];
  return partialOrFull(reasons);
}

export function classifyActivity(page: { chains: { chain: string; source: string }[] }): Classified {
  if (page.chains.length > 0 && page.chains.every((c) => c.source === "unavailable"))
    return { outcome: "error", reasons: ["all chains unavailable"] };
  return partialOrFull(page.chains.filter((c) => c.source !== "history").map((c) => `history ${c.source}: ${c.chain}`));
}

export function classifyTokenSecurity(
  report: { facts: { externalStatus: string; trade?: { outcome?: string } | null } } | null,
): Classified {
  // No report = the address isn't a token on that chain (the page says so). Failures throw and are counted as errors.
  if (!report) return { outcome: "full", reasons: [] };
  const reasons: string[] = [];
  if (report.facts.externalStatus === "unavailable") reasons.push("goplus unavailable");
  return partialOrFull(reasons);
}

export function classifyGas(g: { chains: unknown[]; unavailable: readonly string[] }): Classified {
  if (g.chains.length === 0) return { outcome: "error", reasons: ["all chains unavailable"] };
  return partialOrFull(g.unavailable.map((c) => `chain unavailable: ${c}`));
}

export function classifySearch(r: { status: string; unavailable?: readonly string[] }): Classified {
  if (r.status === "unavailable") return { outcome: "error", reasons: ["all chains unavailable"] };
  return partialOrFull((r.unavailable ?? []).map((c) => `chain unavailable: ${c}`));
}

/** A transaction that isn't found is an answer, not a failure (the page explains it). */
export function classifyTransaction(): Classified {
  return full();
}

/** For tools whose answer has no partial state: it either came back or it threw. */
export function classifyDone(): Classified {
  return full();
}

/** Which tool a route belongs to, from Next.js's route pattern (for server errors reported by Next.js). */
export function toolForRoute(routePath: string): OutcomeTool | null {
  const p = routePath.replace(/^\/\[locale\]/, "");
  const rules: [RegExp, OutcomeTool][] = [
    [/^\/address\/\[address\]\/approvals/, "approvals"],
    [/^\/address\/\[address\]\/activity/, "activity"],
    [/^\/address\/\[address\]/, "balances"],
    [/^\/token\/\[chain\]\/\[address\]\/market/, "token-market"],
    [/^\/token\//, "token-security"],
    [/^\/tx\//, "transaction"],
    [/^\/search/, "search"],
    [/^\/api\/v1\/address\/\[address\]\/approvals/, "approvals"],
    [/^\/api\/v1\/address\/\[address\]\/activity/, "activity"],
    [/^\/api\/v1\/address\/\[address\]\/portfolio/, "portfolio"],
    [/^\/api\/v1\/token\/\[chain\]\/\[address\]\/market/, "token-market"],
    [/^\/api\/v1\/token\//, "token-security"],
    [/^\/api\/v1\/tx\//, "transaction"],
    [/^\/api\/v1\/gas/, "gas"],
    [/^\/api\/v1\/search/, "search"],
    [/^\/api\/v1\/batch-balances/, "batch-balance"],
    [/^\/api\/v1\/blocks/, "timestamp-block"],
    [/^\/api\/v1\/token-info/, "token-info"],
    [/^\/api\/v1\/site-check/, "site-check"],
    [/^\/api\/v1\/address-flags/, "address-flags"],
    [/^\/api\/v1\/contract\/read/, "contract-read"],
    [/^\/api\/v1\/contract\/(abi|code)/, "contract-abi"],
    [/^\/api\/v1\/(account|auth|watchlist|alerts|portfolio)/, "account"],
  ];
  return rules.find(([pattern]) => pattern.test(p))?.[1] ?? null;
}

/** Portfolio, part 1: one wallet's balances (B-034). */
export function classifyPortfolioBalances(r: { overview: Parameters<typeof classifyOverview>[0] }): Classified {
  return classifyOverview(r.overview);
}

/** Portfolio, part 2: the wallet's approvals and GoPlus-flagged tokens. */
export function classifyPortfolioSafety(r: {
  approvals: { partial: boolean } | null;
  flagged: { skipped: number } | null;
}): Classified {
  return partialOrFull([
    ...(r.approvals === null ? ["approvals not checked"] : r.approvals.partial ? ["approvals partial"] : []),
    ...(r.flagged === null ? ["token flags not checked"] : r.flagged.skipped > 0 ? ["token flags partly skipped"] : []),
  ]);
}

/** Website Safety Check and address flags: partial while a list has no stored copy yet. */
/** Transaction Preview: partial when the drainer lists or the contract lookup were missing. */
export function classifyPreview(r: { listsMissing: boolean }): Classified {
  return partialOrFull(r.listsMissing ? ["lists"] : []);
}

/** Batch Scanner token discovery: partial when some wallets' token lists couldn't be read. */
export function classifyDiscovery(r: { failed: number }): Classified {
  return partialOrFull(r.failed > 0 ? ["wallets-unread"] : []);
}

/** A holder snapshot that finished: partial when balances couldn't be checked against the token at the block. */
export function classifySnapshot(r: { checked: boolean; corrected: number }): Classified {
  return partialOrFull([...(r.checked ? [] : ["not-checked"]), ...(r.corrected > 0 ? ["history-differs"] : [])]);
}

export function classifyMarket(r: {
  warnings: string[];
  coverage: { complete: boolean; stale: boolean };
  pools: unknown[];
}): Classified {
  return partialOrFull([
    ...(r.coverage.stale ? ["history not refreshed"] : []),
    ...(r.pools.length === 0 ? ["no pools found"] : []),
  ]);
}

export function classifyApprovalHistory(chains: { chain: string; state: string }[]): Classified {
  const bad = chains.filter((c) => c.state === "failed" || c.state === "budget");
  if (chains.length > 0 && bad.length === chains.length) return { outcome: "error", reasons: ["no network read"] };
  return partialOrFull([
    ...bad.map((c) => `${c.chain} ${c.state}`),
    ...chains.filter((c) => c.state === "partial").map((c) => `${c.chain} partial`),
  ]);
}

export function classifyLists(r: { missing: string[] }): Classified {
  return partialOrFull(r.missing.map((m) => `list not loaded: ${m}`));
}

/** A wallet statement: full when everything was read, whatever the balance check says about the token. */
export function classifyStatement(status: string, cut: boolean): Classified {
  if (status === "matches" || status === "difference" || cut) return { outcome: "full", reasons: [] };
  if (status === "incomplete" || status === "unavailable")
    return { outcome: "partial", reasons: [`statement ${status}`] };
  // The person's own input (a busy wallet, not a token) is an answer, not a fault.
  if (status === "too-large" || status === "not-token" || status === "period") return { outcome: "full", reasons: [] };
  return { outcome: "error", reasons: [`statement ${status}`] };
}
