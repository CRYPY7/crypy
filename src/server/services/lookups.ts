import "server-only";
import { runHeavy } from "@/server/heavy/queue";
import { noteHiddenError } from "@/server/outcomes/record";
import { chainDrill } from "@/server/fault";
import { freshOrSaved } from "@/server/saved/fresh-or-saved";
import { MAX_AGE_MS, type Saved, readSavedOne, saveResults } from "@/server/saved/store";
import { cacheLife } from "next/cache";
import { type ChainKey, getChain } from "@/config/chains";
import { familyAdapters, familyChains } from "@/server/chains/families";
import type { AddressLookup, TxDetails } from "@/lib/chains/types";
import { registry } from "@/server/chains/registry";
import { evaluate } from "@/lib/security/evaluate";
import type { SecurityReport } from "@/lib/security/types";
import type { ControlHistory } from "@/lib/security/control-history";
import type { MintHistory } from "@/lib/security/mints";
import type { LargeTransfers } from "@/lib/security/large-transfers";
import type { V4Pools } from "@/lib/security/v4-pools";
import type { CurvePools } from "@/lib/security/curve-pools";
import type { BalancerPools } from "@/lib/security/balancer-pools";
import type { DeployerInfo } from "@/lib/security/deployer";
import type { SafeInfo } from "@/lib/safe/types";
import type { TimelockInfo } from "@/lib/timelock/types";
import type { ContactContractFacts } from "@/lib/activity/contact-contracts";
import { type VanishedTx, parsePendingSeen, vanishedVerdict } from "@/lib/tx/vanished";
import { type CloneCheck, matchTemplate } from "@/lib/security/scam-clone";
import { scamTemplates } from "@/config/scam-templates";
import { isEnsName } from "@/lib/search/classify";
import { ensAddressOf } from "./ens";
import { type ResolveResult, resolveSearch } from "./resolve";

/**
 * Cached entry points used by pages and API routes. Short cache times keep data fresh
 * while repeated searches (and crawlers) don't spend RPC quota.
 */
export async function cachedResolve(input: string): Promise<ResolveResult<ChainKey>> {
  "use cache";
  // U10 (2026-12-05): re-read at most every 5 minutes (was every minute); each read asks every chain.
  cacheLife({ stale: 30, revalidate: 300, expire: 1800 });
  return resolveSearch(input, registry);
}

/** The search box (Tron step 1): every chain family, so a Tron address or transaction is found too. */
async function cachedSearch(input: string): Promise<ResolveResult> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 300, expire: 1800 });
  return resolveSearch(input, { adapters: familyAdapters, chainsFor: familyChains });
}

/**
 * What the search box sends: an address, a transaction hash, or a `.eth` name (F-247), which is first turned into the
 * address it points to on Ethereum and then looked up like a pasted address.
 */
export async function resolveInput(input: string): Promise<ResolveResult> {
  const value = input.trim().slice(0, 200);
  if (!isEnsName(value)) return cachedSearch(value);
  const ens = await ensAddressOf(value).catch(() => null);
  if (!ens) return { status: "unavailable", unavailable: ["ethereum"] };
  if (ens.status === "invalid") return { status: "invalid" };
  if (ens.status === "not-found") return { status: "ens-not-found", name: ens.name };
  const result = await cachedSearch(ens.address);
  if (result.status !== "address") return result;
  // A name is about a wallet: open its page (all chains), not a token page.
  return { ...result, ens: ens.name, target: result.target ?? result.overview };
}

/**
 * For the address pages (stabilization S2): when no chain answered the lookup, a valid address still opens its page,
 * so its saved readings can be shown; every chain counts as not answered.
 */
export async function resolveAddressPage(input: string): Promise<ResolveResult<ChainKey>> {
  const result = await cachedResolve(input);
  if (result.status !== "unavailable") return result;
  for (const adapter of registry.adapters) {
    const parsed = adapter.parseAddress(input.trim());
    if (!parsed || parsed.checksumValid === false) continue;
    return {
      status: "address",
      address: parsed.normalized,
      checksumValid: parsed.checksumValid,
      lookups: [],
      unavailable: result.unavailable,
      target: null,
      choices: [],
      overview: `/address/${parsed.normalized}`,
      inactive: [],
    };
  }
  return result;
}

function adapterFor(chainKey: string) {
  const chain = getChain(chainKey);
  const adapter = chain && registry.adapters.find((a) => a.family === chain.family);
  return chain && adapter ? { chain, adapter } : null;
}

export async function cachedTokenLookup(chainKey: string, address: string): Promise<AddressLookup | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  const found = adapterFor(chainKey);
  if (!found) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  return found.adapter.lookupAddress(found.chain, parsed.normalized);
}
/** Full transaction details for the transaction page. Short cache: confirmations and pending status move. */
export async function cachedTxDetails(chainKey: string, hash: string): Promise<TxDetails | null> {
  "use cache";
  const found = adapterFor(chainKey);
  const parsedHash = found?.adapter.getTransactionDetails ? found.adapter.parseTxId(hash) : null;
  let details: TxDetails | null;
  try {
    if (parsedHash) await chainDrill(chainKey, parsedHash);
    details = parsedHash ? await found!.adapter.getTransactionDetails!(found!.chain, parsedHash) : null;
  } catch (error) {
    // Stabilization S2: a confirmed transaction read before is shown from its saved reading, marked with its time.
    const saved = parsedHash ? await readSavedOne<TxDetails>("transaction", parsedHash, chainKey) : undefined;
    if (!saved) {
      noteHiddenError("transaction", error);
      throw error;
    }
    cacheLife({ stale: 0, revalidate: 1, expire: 1 });
    return { ...saved.data, savedAt: saved.savedAt };
  }
  // Settled transactions no longer change (only their confirmation count grows): keep them for 5 minutes, and save
  // them for when the chain can't be read. Pending, recent and unknown ones are re-read every 15 seconds.
  if (details && details.status !== "pending" && (details.finalized === true || (details.confirmations ?? 0) >= 64)) {
    void saveResults("transaction", details.hash, [{ chain: chainKey, data: details }]);
    cacheLife({ stale: 60, revalidate: 300, expire: 3_600 });
  } else {
    // F-031: remember a pending transaction's sender and nonce, so a later "not found" can say what happened.
    if (details?.status === "pending" && typeof details.from === "string" && Number.isSafeInteger(details.nonce))
      void saveResults("pending-tx", details.hash, [
        { chain: chainKey, data: { from: details.from.toLowerCase(), nonce: details.nonce, seenAt: Date.now() } },
      ]);
    cacheLife({ stale: 10, revalidate: 15, expire: 120 });
  }
  return details;
}

/**
 * F-031: a transaction the network doesn't know (any more). If this site saw it pending, whether it was replaced (the
 * sender's nonce moved past it) or dropped (still unused); null when it was never seen here or the chain can't say.
 */
export async function cachedVanishedTx(chainKey: string, hash: string): Promise<VanishedTx | null> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 15, expire: 120 });
  const found = adapterFor(chainKey);
  const parsedHash = found?.adapter.getNonce ? found.adapter.parseTxId(hash) : null;
  if (!parsedHash) return null;
  const saved = await readSavedOne<unknown>("pending-tx", parsedHash, chainKey);
  const seen = saved ? parsePendingSeen(saved.data) : null;
  if (!seen) return null;
  try {
    return vanishedVerdict(seen, await found!.adapter.getNonce!(found!.chain, seen.from));
  } catch {
    return null;
  }
}

export function explorerLink(chainKey: string, kind: "address" | "tx" | "token", id: string): string | null {
  const found = adapterFor(chainKey);
  return found ? found.adapter.explorerUrl(found.chain, kind, id) : null;
}

/**
 * Token security report, cached 15 minutes per token (U10, 2026-12-05; was 5). Owners can switch fees or trading at
 * any time, so it stays short; the page shows when the report was read. The adapter supplies facts; the shared rules turn them into checks.
 */
export async function cachedTokenSecurity(chainKey: string, address: string): Promise<SecurityReport | null> {
  "use cache";
  // Stabilization S2 (B-006): a check that fails, or takes longer than a moment, shows the last complete report (at
  // most 6 hours old: CRYPY's own saved one or the curated token's daily check) while the fresh one finishes in the
  // background. Saved only when every source answered (GoPlus included).
  const result = await freshOrSaved<SecurityReport | null>(
    `token-security|${chainKey}|${address.toLowerCase()}`,
    () => tokenSecurityReport(chainKey, address),
    () => savedTokenReport(chainKey, address),
    (report) => {
      if (report && report.facts.externalStatus !== "unavailable")
        void saveResults("token-security", address, [{ chain: chainKey, data: report }]);
    },
  );
  if (result.kind === "failed") {
    noteHiddenError("token-security", result.error);
    throw result.error;
  }
  if (result.kind === "saved") {
    cacheLife({ stale: 0, revalidate: 1, expire: 1 });
    return result.value && { ...result.value, savedAt: result.savedAt, refreshing: result.refreshing };
  }
  cacheLife({ stale: 60, revalidate: 900, expire: 3_600 });
  return result.value;
}

/**
 * A contract's owner and upgrade history (F-063), cached 6 hours per contract: changes are rare, and tracing them
 * takes up to a few hundred old-block reads. null when the chain can't do it or the address isn't valid.
 */
export async function cachedControlHistory(chainKey: string, address: string): Promise<ControlHistory | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 21_600, expire: 86_400 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getControlHistory || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const getControlHistory = found.adapter.getControlHistory.bind(found.adapter);
  return runHeavy(() => getControlHistory(found.chain, parsed.normalized), "page");
}

/** A token's mints (F-064), cached 1 hour per token. null when the chain can't do it or the address isn't valid. */
export async function cachedMints(chainKey: string, address: string): Promise<MintHistory | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 3_600, expire: 21_600 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getMints || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  return found.adapter.getMints.bind(found.adapter)(found.chain, parsed.normalized);
}

/**
 * The largest of a token's newest transfers (F-125), cached 5 minutes per page count (1 for free plans, 3 for Pro), so
 * a busy token page costs at most one read of each size per 5 minutes however many people open it.
 */
export async function cachedLargeTransfers(
  chainKey: string,
  address: string,
  pages: 1 | 3,
): Promise<LargeTransfers | null> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 900 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getLargeTransfers || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const read = found.adapter.getLargeTransfers.bind(found.adapter);
  return runHeavy(() => read(found.chain, parsed.normalized, pages), "page");
}

/** A token's Uniswap v4 pools (step 7), cached 10 minutes; null on chains without Uniswap v4. */
export async function cachedV4Pools(chainKey: string, address: string): Promise<V4Pools | null> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 600, expire: 1_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getV4Pools || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const read = found.adapter.getV4Pools.bind(found.adapter);
  return runHeavy(() => read(found.chain, parsed.normalized), "page");
}

/** A token's Curve pools (F-105, step 8), cached 10 minutes. */
export async function cachedCurvePools(chainKey: string, address: string): Promise<CurvePools | null> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 600, expire: 1_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getCurvePools || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const read = found.adapter.getCurvePools.bind(found.adapter);
  return runHeavy(() => read(found.chain, parsed.normalized), "page");
}

/** A token's Balancer v2 pools (F-105, step 8b), cached 10 minutes. */
export async function cachedBalancerPools(chainKey: string, address: string): Promise<BalancerPools | null> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 600, expire: 1_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getBalancerPools || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const read = found.adapter.getBalancerPools.bind(found.adapter);
  return runHeavy(() => read(found.chain, parsed.normalized), "page");
}

/** Who created a contract (F-069), cached 1 day (it never changes; other contracts by the same wallet rarely). */
export async function cachedDeployer(chainKey: string, address: string): Promise<DeployerInfo | null> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 86_400, expire: 604_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getDeployer || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const getDeployer = found.adapter.getDeployer.bind(found.adapter);
  return runHeavy(() => getDeployer(found.chain, parsed.normalized), "page");
}

/**
 * Token watchlist (F-221): prices now and 24 hours ago for up to 20 tokens on one chain (sorted, lower-case
 * addresses joined by commas), cached 5 minutes.
 */
export async function cachedTokenQuotes(
  chainKey: string,
  joined: string,
): Promise<Record<string, { usd: number | null; usd24h: number | null }> | null> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 300, expire: 900 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getTokenQuotes) return null;
  const tokens = joined.split(",").filter((a) => /^0x[0-9a-f]{40}$/.test(a));
  return Object.fromEntries(await found.adapter.getTokenQuotes(found.chain, tokens));
}

/** The headline of CRYPY's last full check of a token (at most 6 hours old), without running a new one. */
export async function savedTokenLevel(
  chainKey: string,
  address: string,
): Promise<{ level: SecurityReport["level"]; at: string } | null> {
  const saved = await savedTokenReport(chainKey, address.toLowerCase()).catch(() => undefined);
  return saved?.data ? { level: saved.data.level, at: saved.savedAt } : null;
}

/** Safe multisig facts (F-166); short cache: owners, threshold and nonce change with the Safe's transactions. */
export async function cachedSafe(chainKey: string, address: string): Promise<SafeInfo | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 3_600 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getSafe) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  return found.adapter.getSafe(found.chain, parsed.normalized);
}

/** Timelock inspector (F-174): settings and recent operations; cached 10 minutes (an operation's state can change). */
export async function cachedTimelock(chainKey: string, address: string): Promise<TimelockInfo | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 600, expire: 3_600 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getTimelock) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  return found.adapter.getTimelock(found.chain, parsed.normalized);
}

/** Scam-clone check (F-193): the token's code fingerprint against the known honeypot templates. */
export async function cachedScamClone(chainKey: string, address: string): Promise<CloneCheck | null> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 86_400, expire: 604_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getCodeFingerprint || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  const fp = await found.adapter.getCodeFingerprint(found.chain, parsed.normalized);
  const base = {
    chain: found.chain.key,
    address: parsed.normalized.toLowerCase(),
    checkedAt: Date.now(),
    templates: scamTemplates.length,
  };
  if (fp === "no-code") return { ...base, status: "no-code", fingerprint: null, template: null };
  if (!fp) return { ...base, status: "small", fingerprint: null, template: null };
  const template = matchTemplate(fp, scamTemplates);
  return { ...base, status: template ? "match" : "no-match", fingerprint: fp.hash, template };
}

/** The newest complete report at most 6 hours old: CRYPY's saved one, or the curated token's daily check. */
async function savedTokenReport(chainKey: string, address: string): Promise<Saved<SecurityReport | null> | undefined> {
  const [own, daily] = await Promise.all([
    readSavedOne<SecurityReport>("token-security", address, chainKey),
    import("./token-checks").then((m) => m.savedCheck(chainKey, address)).catch(() => null),
  ]);
  const dailyAt = daily && daily.report.facts.externalStatus !== "unavailable" ? daily.checkedAt.getTime() : 0;
  const fresh = Date.now() - dailyAt <= MAX_AGE_MS["token-security"];
  if (daily && fresh && (!own || dailyAt > Date.parse(own.savedAt)))
    return { data: daily.report, savedAt: daily.checkedAt.toISOString() };
  return own;
}

/** The same without the page cache, for the background alerts checker (GoPlus at background priority there). */
export async function tokenSecurityReport(
  chainKey: string,
  address: string,
  priority: "page" | "background" = "page",
): Promise<SecurityReport | null> {
  const found = adapterFor(chainKey);
  if (!found?.adapter.getTokenSecurity || !found.chain.capabilities.tokenSecurity) return null;
  const parsed = found.adapter.parseAddress(address);
  if (!parsed || parsed.checksumValid === false) return null;
  await chainDrill(found.chain.key, parsed.normalized);
  const getTokenSecurity = found.adapter.getTokenSecurity.bind(found.adapter);
  // S3: heavy checks share one line (server/heavy/queue.ts): pages first, background work behind.
  const [facts, template] = await Promise.all([
    runHeavy(() => getTokenSecurity(found.chain, parsed.normalized, priority), priority),
    // Confirmed CRYPY Token Creator templates only (factory event + template code); null for every other token, and
    // no request at all on networks without a CRYPY factory.
    import("@/server/token-creator/made-with")
      .then((m) => m.crypyTemplateFacts(found.chain.key, parsed.normalized))
      .catch(() => null),
  ]);
  return facts ? evaluate({ ...facts, template }) : null;
}

/**
 * Contracts a wallet sent to on one chain (F-049 follow-up): published source and age, known pools left out. The
 * addresses are sorted, lower-case and joined by commas (at most 20). Cached 1 day: a contract's age never changes
 * and publishing a source is rare. Free, limited: 5 contracts per network per page.
 */
export async function cachedContactContracts(chainKey: string, addressList: string): Promise<ContactContractFacts[]> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 86_400, expire: 604_800 });
  const found = adapterFor(chainKey);
  if (!found?.adapter.getContactContracts) return [];
  const addresses = addressList
    .split(",")
    .filter((a) => /^0x[0-9a-f]{40}$/.test(a))
    .slice(0, 20);
  if (addresses.length === 0) return [];
  const read = found.adapter.getContactContracts.bind(found.adapter);
  return runHeavy(() => read(found.chain, addresses), "page");
}
