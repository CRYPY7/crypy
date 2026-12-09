import "server-only";
import { limitedFetch } from "@/server/http/limit";
import { type Life, memoCache } from "@/server/memo";
import { readSavedOne, saveResults } from "@/server/saved/store";
import { sanitizeTokenText } from "@/lib/chains/sanitize";
import type { ExternalFacts, PowerFact, SourceFacts } from "@/lib/security/types";
import { type AbiEntry, powersFromSource } from "@/server/chains/evm/security/source";
import { discardBody } from "@/server/http/discard";
import {
  type GoPlusPriority,
  isLimitMessage,
  noteGoPlusFailure,
  pauseGoPlus,
  waitForGoPlusSlot,
} from "./goplus-budget";

/**
 * Outside sources for token security. Both are free and need no key:
 *  - GoPlus Security token API (free plan, royalty-free licence; about 150,000 credits a month): a second opinion,
 *    always shown with its name and never mixed into CRYPY's own checks;
 *  - Sourcify (open, free): whether the contract's source code is published and matches, and the owner powers read
 *    from that source.
 * Results are cached (GoPlus 1 hour, Sourcify 1 day) to stay well inside the free limits. Any failure → a status the
 * page shows as "not checked", never an error.
 */
const TIMEOUT_MS = 4_000;
/** Source files can be large: a little more time than the GoPlus call. */
const SOURCE_TIMEOUT_MS = 6_000;
const BURN = new Set(["0x000000000000000000000000000000000000dead", "0x0000000000000000000000000000000000000000"]);

const flag = (v: unknown): boolean | null => (v === "1" || v === 1 ? true : v === "0" || v === 0 ? false : null);
const fraction = (v: unknown): number | null => {
  if (typeof v !== "string" || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
};

/** Parses a GoPlus token_security entry. Exported for tests; never trusts field types. */
export function parseGoPlus(entry: Record<string, unknown>, fetchedAt: number): ExternalFacts {
  const holdersList = Array.isArray(entry.holders) ? (entry.holders as Record<string, unknown>[]) : [];
  const top = holdersList
    .filter((h) => typeof h.address === "string" && !BURN.has(h.address.toLowerCase()))
    .slice(0, 10)
    .reduce((sum, h) => sum + (Number(h.percent) || 0), 0);
  const count = Number(entry.holder_count);
  const owner = typeof entry.owner_address === "string" ? entry.owner_address.toLowerCase() : null;
  return {
    provider: "GoPlus",
    fetchedAt,
    honeypot: flag(entry.is_honeypot),
    buyTax: fraction(entry.buy_tax),
    sellTax: fraction(entry.sell_tax),
    mintable: flag(entry.is_mintable),
    proxy: flag(entry.is_proxy),
    blacklist: flag(entry.is_blacklisted),
    openSource: flag(entry.is_open_source),
    ownerRenounced: owner === null ? null : owner === "" || BURN.has(owner),
    creator:
      typeof entry.creator_address === "string" && /^0x[0-9a-fA-F]{40}$/.test(entry.creator_address)
        ? entry.creator_address
        : null,
    restrictions: {
      whitelist: flag(entry.is_whitelisted),
      transferPausable: flag(entry.transfer_pausable),
      tradingCooldown: flag(entry.trading_cooldown),
      antiWhale: flag(entry.is_anti_whale),
      antiWhaleModifiable: flag(entry.anti_whale_modifiable),
      cannotSellAll: flag(entry.cannot_sell_all),
      cannotBuy: flag(entry.cannot_buy),
    },
    holders: holdersList.length
      ? {
          count: Number.isFinite(count) && entry.holder_count !== "" ? count : null,
          top10: Math.min(1, top),
          ownerShare: fraction(entry.owner_percent),
          creatorShare: fraction(entry.creator_percent),
        }
      : null,
  };
}

/** Addresses GoPlus names: only used as candidates to check on-chain, never as facts. */
export interface GoPlusLeads {
  lpHolders: string[];
  pairs: string[];
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** Parses GoPlus's LP holder and pair lists into plain addresses. Exported for tests. */
export function parseGoPlusLeads(entry: Record<string, unknown>): GoPlusLeads {
  const list = (v: unknown, field: string) =>
    (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])
      .map((x) => x?.[field])
      .filter((a): a is string => typeof a === "string" && ADDRESS.test(a))
      .map((a) => a.toLowerCase())
      .slice(0, 30);
  return { lpHolders: list(entry.lp_holders, "address"), pairs: list(entry.dex, "pair") };
}

/** One of GoPlus's largest holders (task 8): a lead to check on-chain, never shown as a fact without that check. */
export interface GoPlusHolder {
  address: string;
  /** GoPlus's share of the supply (0–1), from its own last index. */
  percent: number | null;
  isContract: boolean | null;
  isLocked: boolean | null;
  /** GoPlus's name for the address (an exchange, a pool, a locker), cleaned. */
  tag: string | null;
}

export interface GoPlusHolderList {
  holders: GoPlusHolder[];
  owner: string | null;
  creator: string | null;
}

/** Parses GoPlus's top holder list (up to 20). Exported for tests; never trusts field types. */
export function parseGoPlusHolders(entry: Record<string, unknown>): GoPlusHolderList {
  const holders = (Array.isArray(entry.holders) ? (entry.holders as Record<string, unknown>[]) : [])
    .filter((h) => typeof h?.address === "string" && ADDRESS.test(h.address))
    .slice(0, 20)
    .map((h) => {
      const percent = Number(h.percent);
      return {
        address: (h.address as string).toLowerCase(),
        percent:
          typeof h.percent === "string" && Number.isFinite(percent) && percent >= 0 && percent <= 1 ? percent : null,
        isContract: flag(h.is_contract),
        isLocked: flag(h.is_locked),
        tag: sanitizeTokenText(h.tag, 40) || null,
      };
    });
  const address = (v: unknown) => (typeof v === "string" && ADDRESS.test(v) ? v.toLowerCase() : null);
  return { holders, owner: address(entry.owner_address), creator: address(entry.creator_address) };
}

export type GoPlusResult =
  | {
      status: "ok";
      facts: ExternalFacts;
      leads: GoPlusLeads;
      /** Absent in answers saved before task 8. */
      holders?: GoPlusHolderList;
    }
  | { status: "unavailable" | "not-listed" };

/**
 * GoPlus's token report. `priority` decides who goes first when the free plan's pace is used up (goplus-budget.ts);
 * a refused call is "unavailable" for a short time, so it is tried again soon.
 */
const goPlusTokenMemo = memoCache<GoPlusResult>(5_000);

export function goPlusToken(
  chainId: number,
  address: string,
  priority: GoPlusPriority = "page",
): Promise<GoPlusResult> {
  return goPlusTokenMemo.remember(
    `${chainId}|${address.toLowerCase()}|${priority}`,
    (life) => goPlusTokenRead(life, chainId, address, priority),
    300_000,
  );
}

/**
 * GoPlus's token report with its top holder list (task 8). Answers saved before the list was kept don't have it: those
 * are asked again once (a normal page-priority call), instead of showing no list for up to an hour.
 */
export async function goPlusTokenWithHolders(chainId: number, address: string): Promise<GoPlusResult> {
  const result = await goPlusToken(chainId, address, "page");
  if (result.status !== "ok" || result.holders) return result;
  return goPlusTokenMemo.remember(
    `${chainId}|${address.toLowerCase()}|holders`,
    (life) => goPlusTokenRead(life, chainId, address, "page", true),
    300_000,
  );
}

async function goPlusTokenRead(
  life: Life,
  chainId: number,
  address: string,
  priority: GoPlusPriority = "page",
  needHolders = false,
): Promise<GoPlusResult> {
  // S3 (B-005): GoPlus's answers are saved in the database. One up to an hour old is reused without calling GoPlus
  // (also after a restart); when GoPlus is busy or down, one up to a day old fills in. The page shows when GoPlus
  // checked (`facts.fetchedAt`), so an older answer is never presented as new.
  const stored = await readSavedOne<GoPlusResult>("goplus-token", address, String(chainId));
  // R3: Portfolio's badges reuse an answer up to 6 hours old (the limit for safety data): they check up to 8 tokens per
  // wallet, and asking GoPlus again after an hour queued them behind page checks (16–21 s after a restart).
  const reuseMs = priority === "portfolio" ? GOPLUS_PORTFOLIO_REUSE_MS : GOPLUS_REUSE_MS;
  const lacksHolders = needHolders && stored?.data.status === "ok" && !stored.data.holders;
  if (stored && !lacksHolders && Date.now() - Date.parse(stored.savedAt) < reuseMs) {
    life.set({ revalidate: 600, expire: 3600 });
    return stored.data;
  }
  const fallback = (): GoPlusResult => {
    life.set({ revalidate: 60, expire: 300 });
    return stored?.data ?? { status: "unavailable" };
  };
  if (!(await waitForGoPlusSlot(priority))) {
    life.set({ revalidate: 30, expire: 60 });
    return stored?.data ?? { status: "unavailable" };
  }
  try {
    const response = await limitedFetch(
      `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address.toLowerCase()}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } },
    );
    if (!response.ok) {
      if (response.status === 429) pauseGoPlus();
      discardBody(response);
      throw new Error(`HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      code?: number;
      message?: string;
      result?: Record<string, Record<string, unknown>>;
    };
    if (json.code !== 1 || !json.result) {
      if (isLimitMessage(json.message)) pauseGoPlus();
      noteGoPlusFailure();
      return fallback();
    }
    const entry = json.result[address.toLowerCase()];
    // GoPlus answers with an empty entry for tokens it hasn't analysed yet.
    if (!entry || entry.is_honeypot === undefined) {
      // R3: saved like a full answer, so a restart doesn't ask GoPlus again about every token it doesn't list (Portfolio
      // checks up to 8 per wallet; these calls queued for 14–21 s after each update).
      const notListed: GoPlusResult = { status: "not-listed" };
      void saveResults("goplus-token", address, [{ chain: String(chainId), data: notListed }]);
      life.set({ revalidate: 600, expire: 3600 });
      return notListed;
    }
    const result: GoPlusResult = {
      status: "ok",
      facts: parseGoPlus(entry, Date.now()),
      leads: parseGoPlusLeads(entry),
      holders: parseGoPlusHolders(entry),
    };
    void saveResults("goplus-token", address, [{ chain: String(chainId), data: result }]);
    life.set({ revalidate: 3600, expire: 86_400 });
    return result;
  } catch {
    noteGoPlusFailure();
    return fallback();
  }
}

/** A saved GoPlus token answer this young is reused without asking GoPlus (the page cache kept it as long). */
const GOPLUS_REUSE_MS = 3_600_000;
const GOPLUS_PORTFOLIO_REUSE_MS = 6 * 3_600_000;
/** A saved approval list this young is reused (the page cache kept it as long). */
const GOPLUS_APPROVALS_REUSE_MS = 300_000;

/** Sourcify answers bigger than this are not analysed (a token's source is normally far smaller). */
const MAX_SOURCE_BYTES = 3_000_000;

/**
 * Whether the contract's source is published and matches on Sourcify, and, when it is, the owner powers read from
 * that source (who may call each function, limits it checks). Cached 1 day; only the small analysis is kept.
 */
const sourcifyVerifiedMemo = memoCache<{ source: SourceFacts; powers: PowerFact[] | null }>(5_000);

export function sourcifyVerified(
  chainId: number,
  address: string,
): Promise<{ source: SourceFacts; powers: PowerFact[] | null }> {
  return sourcifyVerifiedMemo.remember(
    `${chainId}|${address.toLowerCase()}`,
    (life) => sourcifyVerifiedRead(life, chainId, address),
    300_000,
  );
}

async function sourcifyVerifiedRead(
  life: Life,
  chainId: number,
  address: string,
): Promise<{ source: SourceFacts; powers: PowerFact[] | null }> {
  const unknown = { source: { status: "unknown" as const, provider: "Sourcify" }, powers: null };
  try {
    const response = await limitedFetch(
      `https://sourcify.dev/server/v2/contract/${chainId}/${address}?fields=abi,sources`,
      {
        signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
        headers: { accept: "application/json" },
      },
    );
    if (response.status === 404) {
      discardBody(response);
      life.set({ revalidate: 3600, expire: 86_400 });
      return { source: { status: "not-found", provider: "Sourcify" }, powers: null };
    }
    if (!response.ok) {
      discardBody(response);
      throw new Error(`HTTP ${response.status}`);
    }
    const size = Number(response.headers.get("content-length") ?? 0);
    if (size > MAX_SOURCE_BYTES) discardBody(response);
    const json = (size > MAX_SOURCE_BYTES ? {} : await response.json()) as {
      match?: unknown;
      abi?: unknown;
      sources?: Record<string, { content?: unknown }>;
    };
    life.set({ revalidate: 86_400, expire: 604_800 });
    const match = typeof json.match === "string" ? sanitizeTokenText(json.match, 20) : "";
    const verified = match === "match" || match === "exact_match";
    if (!verified) return { source: { status: "not-found", provider: "Sourcify" }, powers: null };
    const sources: Record<string, string> = {};
    for (const [path, file] of Object.entries(json.sources ?? {}))
      if (typeof file?.content === "string") sources[path] = file.content;
    const abi = Array.isArray(json.abi) ? (json.abi as AbiEntry[]) : null;
    return {
      source: { status: "verified", provider: "Sourcify" },
      powers: abi && Object.keys(sources).length ? powersFromSource(abi, sources) : null,
    };
  } catch {
    life.set({ revalidate: 60, expire: 300 });
    return unknown;
  }
}

// ---- Approvals (M6) -------------------------------------------------------------------------------------------

/** One approval GoPlus reports for a wallet: only where to look; CRYPY re-reads it on-chain. */
export interface GoPlusApprovalLead {
  kind: "token" | "nft-all" | "nft-one";
  /** nft-one only: the approved item's id (decimal string). */
  tokenId?: string;
  token: string;
  spender: string;
  /** Unix seconds of the last change, and its transaction, as GoPlus reports them. */
  at: number | null;
  tx: string | null;
  flags: { malicious: boolean; doubt: boolean; trusted: boolean };
  /** When GoPlus says the spender contract was created (unix seconds); null when unknown. */
  spenderCreatedAt: number | null;
  /** The spender's contract name as GoPlus reports it (sanitized), or null. */
  spenderName: string | null;
}

const HASH = /^0x[0-9a-fA-F]{64}$/;

/** An NFT item id as a decimal string (GoPlus sends a number or a string), or null. */
function itemId(v: unknown): string | null {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v === "string" && /^\d{1,78}$/.test(v) && BigInt(v) < 2n ** 256n) return BigInt(v).toString();
  return null;
}

/** Parses GoPlus token_approval_security / nft721 / nft1155 answers. Exported for tests; never trusts field types. */
export function parseGoPlusApprovals(result: unknown, kind: "token" | "nft-all"): GoPlusApprovalLead[] {
  const out: GoPlusApprovalLead[] = [];
  for (const item of Array.isArray(result) ? (result as Record<string, unknown>[]) : []) {
    const token = item?.token_address ?? item?.nft_address;
    if (typeof token !== "string" || !ADDRESS.test(token)) continue;
    for (const a of Array.isArray(item.approved_list) ? (item.approved_list as Record<string, unknown>[]) : []) {
      const spender = a?.approved_contract;
      if (typeof spender !== "string" || !ADDRESS.test(spender)) continue;
      // NFT: "approved for all", or one item (ERC-721, F-041: GoPlus names its id; cleared when the item moves, so
      // the list reads it on-chain again before showing it).
      let itemKind: GoPlusApprovalLead["kind"] = kind;
      let tokenId: string | undefined;
      if (kind === "nft-all" && !(a.approved_for_all === 1 || a.approved_for_all === "1")) {
        tokenId = itemId(a.approved_token_id) ?? undefined;
        if (!tokenId) continue;
        itemKind = "nft-one";
      }
      const info = (a.address_info ?? {}) as Record<string, unknown>;
      const behaviours = Array.isArray(info.malicious_behavior) ? info.malicious_behavior : [];
      const time = Number(a.approved_time);
      const created = Number(info.deployed_time);
      out.push({
        kind: itemKind,
        ...(tokenId ? { tokenId } : {}),
        token: token.toLowerCase(),
        spender: spender.toLowerCase(),
        at: Number.isFinite(time) && time > 0 ? (time > 1e12 ? Math.floor(time / 1000) : time) : null,
        tx: typeof a.hash === "string" && HASH.test(a.hash) ? a.hash : null,
        flags: {
          malicious: behaviours.length > 0 || flag(info.malicious_address) === true,
          doubt: flag(info.doubt_list) === true,
          trusted: flag(info.trust_list) === true,
        },
        spenderName: typeof info.contract_name === "string" ? sanitizeTokenText(info.contract_name, 48) || null : null,
        spenderCreatedAt:
          Number.isFinite(created) && created > 0 ? (created > 1e12 ? Math.floor(created / 1000) : created) : null,
      });
    }
  }
  return out.slice(0, 1000);
}

/**
 * "partial": GoPlus answered with code 2 ("partial data obtained"): the list it has, possibly incomplete. Busy wallets
 * often get this answer; the leads are still used and the page says the list may be incomplete.
 */
export type GoPlusApprovals = { status: "ok" | "partial"; leads: GoPlusApprovalLead[] } | { status: "unavailable" };

/** Approval lists take GoPlus several seconds for busy wallets (measured: 3–6 s). */
const APPROVALS_TIMEOUT_MS = 15_000;

/** GoPlus's approval lists for a wallet (tokens and NFT collections). Cached 5 minutes. Paced like goPlusToken. */
const goPlusApprovalsMemo = memoCache<GoPlusApprovals>(5_000);

export function goPlusApprovals(
  chainId: number,
  owner: string,
  priority: GoPlusPriority = "page",
): Promise<GoPlusApprovals> {
  return goPlusApprovalsMemo.remember(
    `${chainId}|${owner.toLowerCase()}|${priority}`,
    (life) => goPlusApprovalsRead(life, chainId, owner, priority),
    300_000,
  );
}

async function goPlusApprovalsRead(
  life: Life,
  chainId: number,
  owner: string,
  priority: GoPlusPriority = "page",
): Promise<GoPlusApprovals> {
  // S3 (B-005): saved like goPlusToken. A list up to 5 minutes old is reused; when GoPlus is busy or down, one up to a
  // day old fills in as "partial" (newer approvals may be missing). Lists are only leads: every approval shown is read
  // on-chain again.
  const stored = await readSavedOne<GoPlusApprovals>("goplus-approvals", owner, String(chainId));
  if (stored && Date.now() - Date.parse(stored.savedAt) < GOPLUS_APPROVALS_REUSE_MS) {
    life.set({ revalidate: 300, expire: 900 });
    return stored.data;
  }
  let partial = false;
  const get = async (path: string) => {
    if (!(await waitForGoPlusSlot(priority))) throw new Error("GoPlus pace");
    const response = await limitedFetch(
      `https://api.gopluslabs.io/api/v2/${path}/${chainId}?addresses=${owner.toLowerCase()}`,
      {
        signal: AbortSignal.timeout(APPROVALS_TIMEOUT_MS),
        headers: { accept: "application/json" },
      },
    );
    if (!response.ok) {
      if (response.status === 429) pauseGoPlus();
      discardBody(response);
      throw new Error(`HTTP ${response.status}`);
    }
    const json = (await response.json()) as { code?: number; message?: string; result?: unknown };
    if (isLimitMessage(json.message)) pauseGoPlus();
    // 1 = complete, 2 = "partial data obtained" (still a real list); anything else is an error.
    if (json.code === 2) partial = true;
    else if (json.code !== 1) {
      noteGoPlusFailure();
      throw new Error("GoPlus error");
    }
    return json.result;
  };
  try {
    const [tokens, nft721, nft1155] = await Promise.all([
      get("token_approval_security"),
      get("nft721_approval_security").catch(() => []),
      get("nft1155_approval_security").catch(() => []),
    ]);
    const result: GoPlusApprovals = {
      status: partial ? "partial" : "ok",
      leads: [
        ...parseGoPlusApprovals(tokens, "token"),
        ...parseGoPlusApprovals(nft721, "nft-all"),
        ...parseGoPlusApprovals(nft1155, "nft-all"),
      ],
    };
    void saveResults("goplus-approvals", owner, [{ chain: String(chainId), data: result }]);
    life.set({ revalidate: 300, expire: 900 });
    return result;
  } catch {
    life.set({ revalidate: 60, expire: 300 });
    if (stored && stored.data.status !== "unavailable") return { status: "partial", leads: stored.data.leads };
    return { status: "unavailable" };
  }
}

/** For tests: forget remembered GoPlus and Sourcify answers. */
export function resetOutsideSources(): void {
  goPlusTokenMemo.clear();
  sourcifyVerifiedMemo.clear();
  goPlusApprovalsMemo.clear();
}
