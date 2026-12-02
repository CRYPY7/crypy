import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { KNOWN_DELEGATES } from "@/config/known-delegates";
import {
  type SiteCheck,
  type SiteListMatch,
  hostAndParents,
  hostSignals,
  lookalikeOf,
  siteVerdict,
} from "@/lib/site-check/domain";
import { getDb } from "@/server/db/client";
import { securityLists } from "@/server/db/schema";
import { limitedFetch } from "@/server/http/limit";

/**
 * Public safety lists (wallet-safety batch 1): phishing domains (Website Safety Check) and drainer addresses
 * (Approvals, EIP-7702 delegations, Signature Safety Checker). Only free lists whose terms allow commercial use, each
 * credited where its findings are shown:
 *
 *  - MetaMask eth-phishing-detect (DBAD licence): blocklist, list of real sites, famous sites for look-alike checks.
 *  - ScamSniffer scam-database (GPL-3.0 data; "free for commercial use"): phishing domains and scam addresses. The
 *    open copy is published with a 7-day delay, which the pages say.
 *
 * The worker downloads them once a day (`refreshSecurityLists`) and stores them in `security_lists`; every server
 * process reads that table (at most once an hour) into memory. Domains are kept as sorted 64-bit hashes (about 4 MB for
 * ~480,000 domains), not strings. A process with no stored copy answers "lists not loaded" and never guesses.
 */

export type ListSource = "metamask" | "scamsniffer-domains" | "scamsniffer-addresses";

const URLS: Record<ListSource, string> = {
  metamask: "https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json",
  "scamsniffer-domains": "https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json",
  "scamsniffer-addresses": "https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/address.json",
};

export const REFRESH_EVERY_MS = 24 * 3_600_000;
const RELOAD_EVERY_MS = 3_600_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

/** First 8 bytes of SHA-256, as an unsigned 64-bit number. */
export function domainHash(domain: string): bigint {
  return createHash("sha256").update(domain).digest().readBigUInt64BE(0);
}

export function hashesToPayload(domains: Iterable<string>): { payload: string; count: number } {
  const set = new Set<bigint>();
  for (const d of domains) set.add(domainHash(d));
  const sorted = BigUint64Array.from([...set]).sort();
  return { payload: Buffer.from(sorted.buffer).toString("base64"), count: sorted.length };
}

export function payloadToHashes(payload: string): BigUint64Array {
  const bytes = Buffer.from(payload, "base64");
  const copy = new Uint8Array(bytes.byteLength - (bytes.byteLength % 8));
  copy.set(bytes.subarray(0, copy.byteLength));
  return new BigUint64Array(copy.buffer);
}

export function hasHash(sorted: BigUint64Array, value: bigint): boolean {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = sorted[mid]!;
    if (v === value) return true;
    if (v < value) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

interface MetaMaskPayload {
  allow: string[];
  fuzzy: string[];
  tolerance: number;
  blocked: string;
}

/** What each downloaded file becomes before it is stored. Entries with a path (one page on a shared host) are left out:
 * CRYPY only ever receives the host name. */
export function buildPayload(source: ListSource, body: string): { payload: string; count: number } {
  const json = JSON.parse(body) as unknown;
  if (source === "metamask") {
    const c = json as { blacklist?: unknown; whitelist?: unknown; fuzzylist?: unknown; tolerance?: unknown };
    if (!Array.isArray(c.blacklist) || !Array.isArray(c.whitelist)) throw new Error("unexpected MetaMask list format");
    const hosts = c.blacklist.filter(isPlainHost).map(clean);
    const { payload: blocked, count } = hashesToPayload(hosts);
    const value: MetaMaskPayload = {
      allow: c.whitelist.filter(isPlainHost).map(clean),
      fuzzy: Array.isArray(c.fuzzylist) ? c.fuzzylist.filter(isPlainHost).map(clean) : [],
      tolerance: typeof c.tolerance === "number" && c.tolerance >= 0 && c.tolerance <= 3 ? c.tolerance : 1,
      blocked,
    };
    return { payload: JSON.stringify(value), count };
  }
  if (!Array.isArray(json)) throw new Error(`unexpected ${source} format`);
  if (source === "scamsniffer-domains") return hashesToPayload(json.filter(isPlainHost).map(clean));
  const addresses = [
    ...new Set(json.filter((a): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a)).map(lower)),
  ];
  return { payload: JSON.stringify(addresses), count: addresses.length };
}

function isPlainHost(value: unknown): value is string {
  return typeof value === "string" && value.length <= 253 && /^[a-z0-9.-]+\.[a-z0-9-]+\.?$/i.test(value.trim());
}
const clean = (h: string) => h.trim().toLowerCase().replace(/\.$/, "");
const lower = (s: string) => s.toLowerCase();

/** Worker job: download each list and store it when it changed. Returns what happened per list (for the log). */
export async function refreshSecurityLists(now = Date.now()): Promise<Record<ListSource, string>> {
  const db = await getDb();
  const out = {} as Record<ListSource, string>;
  for (const source of Object.keys(URLS) as ListSource[]) {
    try {
      const [row] = await db.select().from(securityLists).where(eq(securityLists.source, source));
      if (row && now - row.fetchedAt.getTime() < REFRESH_EVERY_MS - 600_000) {
        out[source] = "fresh";
        continue;
      }
      const response = await limitedFetch(URLS[source], { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.text();
      const version = createHash("sha256").update(body).digest("hex");
      if (row && row.version === version) {
        await db
          .update(securityLists)
          .set({ fetchedAt: new Date(now) })
          .where(eq(securityLists.source, source));
        out[source] = "unchanged";
        continue;
      }
      const { payload, count } = buildPayload(source, body);
      await db
        .insert(securityLists)
        .values({ source, payload, count, version, fetchedAt: new Date(now) })
        .onConflictDoUpdate({
          target: securityLists.source,
          set: { payload, count, version, fetchedAt: new Date(now) },
        });
      out[source] = `updated (${count})`;
      loaded = null;
    } catch (error) {
      out[source] = `failed: ${(error as Error).message.slice(0, 80)}`;
    }
  }
  return out;
}

interface Loaded {
  at: number;
  metamask: { allow: Set<string>; fuzzy: string[]; tolerance: number; blocked: BigUint64Array; at: string } | null;
  scamsnifferDomains: { blocked: BigUint64Array; at: string } | null;
  addresses: { set: Set<string>; at: string } | null;
}

let loaded: Loaded | null = null;
let loading: Promise<Loaded> | null = null;

async function lists(now = Date.now()): Promise<Loaded> {
  if (loaded && now - loaded.at < RELOAD_EVERY_MS) return loaded;
  loading ??= readLists(now)
    .then((value) => (loaded = value))
    .catch(() => loaded ?? { at: now, metamask: null, scamsnifferDomains: null, addresses: null })
    .finally(() => (loading = null));
  return loading;
}

async function readLists(now: number): Promise<Loaded> {
  const db = await getDb();
  const rows = await db.select().from(securityLists);
  const row = (s: ListSource) => rows.find((r) => r.source === s);
  const mm = row("metamask");
  const sd = row("scamsniffer-domains");
  const sa = row("scamsniffer-addresses");
  let metamask: Loaded["metamask"] = null;
  if (mm) {
    const p = JSON.parse(mm.payload) as MetaMaskPayload;
    metamask = {
      allow: new Set(p.allow),
      fuzzy: p.fuzzy,
      tolerance: p.tolerance,
      blocked: payloadToHashes(p.blocked),
      at: mm.fetchedAt.toISOString(),
    };
  }
  return {
    at: now,
    metamask,
    scamsnifferDomains: sd ? { blocked: payloadToHashes(sd.payload), at: sd.fetchedAt.toISOString() } : null,
    addresses: sa ? { set: new Set(JSON.parse(sa.payload) as string[]), at: sa.fetchedAt.toISOString() } : null,
  };
}

/** For tests and after a refresh. */
export function forgetLoadedLists(): void {
  loaded = null;
}

/** Website Safety Check: the host against every list, plus the warnings from the name alone. */
export async function checkSite(host: string): Promise<SiteCheck> {
  const l = await lists();
  const candidates = hostAndParents(host);
  const blocked: SiteListMatch[] = [];
  for (const domain of candidates) {
    const h = domainHash(domain);
    if (l.metamask && hasHash(l.metamask.blocked, h)) blocked.push({ source: "metamask", domain });
    if (l.scamsnifferDomains && hasHash(l.scamsnifferDomains.blocked, h))
      blocked.push({ source: "scamsniffer", domain });
  }
  const known = Boolean(l.metamask && candidates.some((d) => l.metamask!.allow.has(d)));
  const lookalike = l.metamask && !known ? lookalikeOf(host, l.metamask.fuzzy, l.metamask.tolerance) : null;
  const signals = known ? [] : hostSignals(host);
  const parts = {
    host,
    blocked,
    known,
    lookalike,
    signals,
    lists: { metamask: l.metamask?.at ?? null, scamsniffer: l.scamsnifferDomains?.at ?? null },
  };
  return { ...parts, verdict: siteVerdict(parts) };
}

export type AddressFlagSource = "scamsniffer" | "crypy";

export interface AddressFlags {
  /** Lower-case address → the lists that name it. Addresses no list names are left out. */
  flagged: Record<string, AddressFlagSource[]>;
  /** When ScamSniffer's address list was last downloaded; null when CRYPY has no copy (only its own list is used). */
  listAt: string | null;
}

/** Known drainer and scam addresses (ScamSniffer, and the drainer contracts in CRYPY's own delegate list). */
export async function addressFlags(addresses: readonly string[]): Promise<AddressFlags> {
  const l = await lists().catch(() => null);
  const flagged: Record<string, AddressFlagSource[]> = {};
  for (const address of addresses) {
    const a = address.toLowerCase();
    const sources: AddressFlagSource[] = [];
    if (l?.addresses?.set.has(a)) sources.push("scamsniffer");
    if (KNOWN_DELEGATES.some((d) => d.kind === "drainer" && d.address.toLowerCase() === a)) sources.push("crypy");
    if (sources.length) flagged[a] = sources;
  }
  return { flagged, listAt: l?.addresses?.at ?? null };
}
