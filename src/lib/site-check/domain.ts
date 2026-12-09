/**
 * Website Safety Check (X-02): the pure part, shared by the browser and the server. The browser turns what the
 * visitor typed into a host name (the path, query and fragment never leave the browser); the server looks the host up
 * in the public lists (server/security/lists.ts) and adds the warnings below, which need no list.
 *
 * Nothing here ever calls a site safe: the best answer is "known site" (on MetaMask's list of real sites) or "no list
 * knows it".
 */

export type HostError = "empty" | "invalid" | "scheme" | "too-long";

const MAX_INPUT = 2_000;

/**
 * The host name of a link or bare domain, lower-case, IDN letters in their punycode form (as browsers send them).
 * `https://App.Uniswap.org/swap?x=1` → `app.uniswap.org`.
 */
export function hostFromInput(raw: string): { ok: true; host: string } | { ok: false; error: HostError } {
  const text = raw.trim();
  if (!text) return { ok: false, error: "empty" };
  if (text.length > MAX_INPUT) return { ok: false, error: "too-long" };
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(text)?.[1]?.toLowerCase();
  // "ipfs://…", "javascript:…", "data:…" are not web links. ("example.com:8080" has a port, not a scheme.)
  if ((scheme && scheme !== "http" && scheme !== "https") || /^(javascript|data|mailto|file|blob):/i.test(text))
    return { ok: false, error: "scheme" };
  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text}`);
  } catch {
    return { ok: false, error: "invalid" };
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253) return { ok: false, error: "invalid" };
  if (!isIpHost(host) && (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host) || host.split(".").some((l) => !l)))
    return { ok: false, error: "invalid" };
  return { ok: true, host };
}

export function isIpHost(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
}

/** The host and each parent domain down to two labels: a.b.example.com → a.b.example.com, b.example.com, example.com. */
export function hostAndParents(host: string): string[] {
  if (isIpHost(host)) return [host];
  const labels = host.split(".");
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join("."));
  return out;
}

/** Levenshtein distance, stopping early once it exceeds `max`. */
export function editDistance(a: string, b: string, max = Number.POSITIVE_INFINITY): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * MetaMask's "fuzzy" rule: a domain within `tolerance` edits of a famous site (but not the site itself) is a likely
 * copy. Compared label count for label count, so `metamaks.io` matches `metamask.io`, and `app.metamaks.io` too.
 */
export function lookalikeOf(host: string, famous: readonly string[], tolerance: number): string | null {
  const labels = host.split(".");
  for (const site of famous) {
    const n = site.split(".").length;
    if (labels.length < n) continue;
    const tail = labels.slice(-n).join(".");
    if (tail === site) return null;
    const distance = editDistance(tail, site, tolerance);
    if (distance > 0 && distance <= tolerance) return site;
  }
  return null;
}

/** Well-known names scammers copy, with their real sites. Only distinctive names: no common words. */
export const BRANDS: Readonly<Record<string, readonly string[]>> = {
  metamask: ["metamask.io", "metamask.tools"],
  uniswap: ["uniswap.org"],
  pancakeswap: ["pancakeswap.finance"],
  opensea: ["opensea.io", "opensea.pro", "opensea.com"],
  trustwallet: ["trustwallet.com"],
  binance: ["binance.com", "binance.us", "bnbchain.org"],
  coinbase: ["coinbase.com"],
  trezor: ["trezor.io"],
  etherscan: ["etherscan.io"],
  bscscan: ["bscscan.com"],
  walletconnect: ["walletconnect.com", "walletconnect.org", "walletconnect.network", "walletconnect.foundation"],
  rabby: ["rabby.io"],
  "1inch": ["1inch.io", "1inch.com"],
  zksync: ["zksync.io"],
  layerzero: ["layerzero.network"],
  eigenlayer: ["eigenlayer.xyz"],
  arbitrum: ["arbitrum.io", "arbitrum.foundation"],
  phantom: ["phantom.com", "phantom.app"],
};

/** Free hosting and site builders: anyone can publish a page there in minutes. */
export const OPEN_HOSTS: readonly string[] = [
  "netlify.app",
  "vercel.app",
  "pages.dev",
  "workers.dev",
  "github.io",
  "gitlab.io",
  "web.app",
  "firebaseapp.com",
  "glitch.me",
  "onrender.com",
  "herokuapp.com",
  "webflow.io",
  "wixsite.com",
  "weebly.com",
  "framer.website",
  "gitbook.io",
  "sites.google.com",
  "ipfs.io",
  "dweb.link",
  "fleek.co",
];

export type HostSignal =
  | { kind: "punycode" }
  | { kind: "ip" }
  | { kind: "openHost"; host: string }
  | { kind: "brand"; brand: string; official: string };

/** Warnings from the name alone (heuristic: a reason for care, not proof of a scam). */
export function hostSignals(host: string): HostSignal[] {
  const signals: HostSignal[] = [];
  if (isIpHost(host)) return [{ kind: "ip" }];
  if (host.split(".").some((label) => label.startsWith("xn--"))) signals.push({ kind: "punycode" });
  const open = OPEN_HOSTS.find((h) => host === h || host.endsWith(`.${h}`));
  if (open) signals.push({ kind: "openHost", host: open });
  const parents = hostAndParents(host);
  for (const [brand, sites] of Object.entries(BRANDS)) {
    if (!host.includes(brand)) continue;
    if (sites.some((site) => parents.includes(site))) continue;
    signals.push({ kind: "brand", brand, official: sites[0]! });
    break;
  }
  return signals;
}

export type SiteVerdict = "blocked" | "lookalike" | "caution" | "known" | "unknown";

export interface SiteListMatch {
  source: "metamask" | "scamsniffer";
  /** The listed domain that matched (the host or one of its parents). */
  domain: string;
}

export interface SiteCheck {
  host: string;
  verdict: SiteVerdict;
  /** Blocklists that name the host or a parent domain. */
  blocked: SiteListMatch[];
  /** MetaMask's list of real sites names it (or a parent): a known site, not a safety promise. */
  known: boolean;
  /** A famous site this host is a near-copy of. */
  lookalike: string | null;
  signals: HostSignal[];
  /** When each list was last downloaded (ISO); null when CRYPY has no copy yet. */
  lists: { metamask: string | null; scamsniffer: string | null };
  /** When the domain was registered (public RDAP data); absent when not looked up. */
  age?: SiteAge;
}

/** Domains younger than this are a reason for care (most scam sites are days or weeks old). */
export const NEW_DOMAIN_DAYS = 30;

/**
 * The registration date from RDAP. "skipped": not looked up for this name (an IP, free hosting where the platform's
 * own domain is old, a known site, or a two-part ending like co.uk). "unknown": the registry didn't answer in time.
 */
export type SiteAge =
  { status: "found"; registered: string; days: number } | { status: "skipped" } | { status: "unknown" };

/** The domain RDAP is asked about: the last two labels, or null when that would be a shared ending or free hosting. */
export function registrableDomain(host: string): string | null {
  if (isIpHost(host)) return null;
  if (OPEN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return null;
  const labels = host.split(".");
  if (labels.length < 2) return null;
  const [second, top] = labels.slice(-2) as [string, string];
  // co.uk, com.au, org.br…: the registrable name has three labels; skip rather than ask about the ending.
  if (top.length === 2 && /^(co|com|net|org|gov|edu|ac|or|ne|go)$/.test(second)) return null;
  return `${second}.${top}`;
}

/** The verdict from the parts, worst first. A known site still shows any blocklist hit (both are shown). */
export function siteVerdict(c: Omit<SiteCheck, "verdict">): SiteVerdict {
  if (c.blocked.length > 0) return "blocked";
  if (c.known) return "known";
  if (c.lookalike) return "lookalike";
  if (c.signals.length > 0) return "caution";
  if (c.age?.status === "found" && c.age.days < NEW_DOMAIN_DAYS) return "caution";
  return "unknown";
}
