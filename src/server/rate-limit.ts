import "server-only";
import { countToday } from "@/server/health/counters";

/**
 * Fixed-window rate limiter. Protects free API quotas from bots and abuse.
 * In-memory per server instance for now (free); a shared Redis store can replace it
 * later without changing callers.
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Window {
  count: number;
  resetAt: number;
}

export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 10_000,
}: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}) {
  const windows = new Map<string, Window>();

  return function check(key: string, now = Date.now()): RateLimitResult {
    let window = windows.get(key);
    if (!window || window.resetAt <= now) {
      if (windows.size >= maxKeys) {
        for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
        if (windows.size >= maxKeys) windows.delete(windows.keys().next().value as string);
      }
      window = { count: 0, resetAt: now + windowMs };
      windows.set(key, window);
    }
    window.count += 1;
    const allowed = window.count <= limit;
    if (!allowed) countToday("rateLimit.refused", now);
    return {
      allowed,
      remaining: Math.max(0, limit - window.count),
      retryAfterSeconds: allowed ? 0 : Math.ceil((window.resetAt - now) / 1000),
    };
  };
}

/**
 * The visitor's IP address as set by our own proxy, used only as a rate-limit key (never stored or logged).
 *
 * Security review (M9): the first `X-Forwarded-For` entry is whatever the visitor sent, so using it let anyone pick a
 * fresh key per request. Now, in order: `X-Real-IP` (nginx on the VPS sets it to the connecting address, replacing
 * any sent by the visitor; Vercel sets it too), else the **last** `X-Forwarded-For` entry (the one our proxy added).
 * IPv6 addresses count per /64 network, since one connection usually controls a whole /64.
 */
export function clientKey(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const ip = realIp || forwarded;
  return ip ? normalizeIp(ip) : "unknown";
}

/** IPv4 as is; IPv6 reduced to its first four groups (the /64 network). Anything else is kept, capped in length. */
export function normalizeIp(ip: string): string {
  const value = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return value;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mapped) return mapped[1]!;
  if (!value.includes(":") || !/^[0-9a-f:.%a-z]+$/.test(value)) return value.slice(0, 64);
  const [head = "", tail = ""] = value.split("%")[0]!.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = value.includes("::") ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array<string>(Math.max(0, missing)).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, "") || "0")
    .join(":")}::/64`;
}

/**
 * U8 (2026-12-05): several windows at once; a request is allowed only when every window allows it. A refused request
 * still counts in the windows it passed, so hammering stays refused.
 */
export function combineLimiters(...checks: ((key: string, now?: number) => RateLimitResult)[]) {
  return function check(key: string, now = Date.now()): RateLimitResult {
    const results = checks.map((c) => c(key, now));
    const refused = results.filter((r) => !r.allowed);
    return {
      allowed: refused.length === 0,
      remaining: Math.min(...results.map((r) => r.remaining)),
      retryAfterSeconds: refused.length ? Math.max(...refused.map((r) => r.retryAfterSeconds)) : 0,
    };
  };
}

const DAY_MS = 86_400_000;

/**
 * A per-visitor daily cap. Browser test runs only (CRYPY_TEST_NO_DAILY_CAPS=1, playwright.config.ts): every test comes
 * from the same address, and a full run opens more result pages than one visitor's day allows, so the daily part is
 * off there (as with the plans' daily allowances, server/plans/daily.ts). The per-minute limits still apply. Never set
 * in production.
 */
function dailyCap(limit: number) {
  const check = createRateLimiter({ limit, windowMs: DAY_MS });
  return (key: string, now?: number): RateLimitResult =>
    process.env.CRYPY_TEST_NO_DAILY_CAPS === "1"
      ? { allowed: true, remaining: limit, retryAfterSeconds: 0 }
      : check(key, now);
}

/**
 * A per-minute limit that browser test runs (CRYPY_TEST_NO_DAILY_CAPS=1) widen for their own visitors only: each test
 * worker is one address in 203.0.113.0/24 (TEST-NET-3, never routed on the internet, as for the plan header in
 * server/plans/access.ts), and a worker going through the transaction pages opens more than 20 result pages a minute.
 * Every other address keeps the normal limit, so a stray setting can't loosen it for real visitors.
 */
function testRunMinute(limit: number, testLimit: number) {
  const normal = createRateLimiter({ limit, windowMs: 60_000 });
  const wide = createRateLimiter({ limit: testLimit, windowMs: 60_000 });
  return (key: string, now?: number): RateLimitResult =>
    process.env.CRYPY_TEST_NO_DAILY_CAPS === "1" && key.startsWith("203.0.113.") ? wide(key, now) : normal(key, now);
}

/**
 * Lookup APIs (address, token, transaction, contract…): 30 a minute and, since U8, 600 a day per visitor. One address in
 * Cloudflare's log made 2,390 requests in a day (2026-12-05); a person rarely needs more than a few dozen.
 */
export const searchLimiter = combineLimiters(createRateLimiter({ limit: 30, windowMs: 60_000 }), dailyCap(600));
/**
 * Endpoints answered from one shared cache (Gas Tracker): nearly free per call, and an open page polls every 12 s,
 * so they get their own, larger budget instead of using up a visitor's searches.
 */
export const sharedCacheLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
/** Timestamp & Block Converter: each lookup reads block headers on every chain. Its own budget. */
/** Batch Scanner extras: ENS names and token discovery chunks (each a small batch of look-ups). */
export const bulkLookupLimiter = createRateLimiter({ limit: 240, windowMs: 60_000 });
/** Transaction Preview: each check runs a simulation plus token and contract look-ups. */
export const previewLimiter = createRateLimiter({ limit: 15, windowMs: 60_000 });
export const blocksLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
/** Add Network node checks (task 7): one request per opened chain, up to 10 nodes each. */
export const rpcHealthLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
export const healthLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
/**
 * Result pages that read blockchains (address, its tabs, token, transaction, search). U8 (2026-12-05): 20 a minute and
 * 300 a day per visitor (was 60 a minute with no daily cap). Pages a visitor opens again are mostly served from caches,
 * but each still counts here, so the numbers leave room for real browsing.
 */
export const pageLimiter = combineLimiters(testRunMinute(20, 60), dailyCap(300));
/** Batch Balance Scanner: one request = up to 100 addresses on one chain; a full 500 × 2 scan is 10 requests. */
export const batchLimiter = createRateLimiter({ limit: 40, windowMs: 60_000 });
/** Batch scan jobs: starting a scan (the job itself is limited by the scan manager's caps). */
export const scanStartLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
/** Batch scan jobs: progress checks (the page asks about once a second) and pause / resume / cancel. */
export const scanPollLimiter = createRateLimiter({ limit: 300, windowMs: 60_000 });
/**
 * Portfolio: one request per wallet (up to 20 wallets), so opening or refreshing a full portfolio is about 20 calls.
 * Its own budget, so it doesn't use up a visitor's searches.
 */
export const portfolioLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
/**
 * Portfolio history and realized profit and loss (release check 2026-12-07): each request reads past balances or
 * transfers and can work out new daily prices (old-state reads, saved for everyone). Its own budget with a daily cap,
 * so one visitor can't keep the old-state node busy all day: 60 a minute and 2,000 a day (a Pro portfolio of 20
 * wallets on 8 networks is 160 requests per click).
 */
export const archiveLimiter = combineLimiters(testRunMinute(60, 240), dailyCap(2_000));

/** M8: sign-in steps (one-time code, signature check). Low, since a person signs in rarely. */
export const authLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
/** M9 security review: "who is signed in?" (asked on page loads), so it can't be used to load the database freely. */
export const sessionLimiter = createRateLimiter({ limit: 120, windowMs: 60_000 });
/** M8: a signed-in person's own data (watchlist, account). */
export const accountLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
/**
 * Token Creator Pro passes: each is a signature by CRYPY's pass key, valid once for 8 minutes. A person needs one per
 * creation, so 5 a minute and 30 a day per visitor (and the same per account) is ample.
 */
export const passLimiter = combineLimiters(
  createRateLimiter({ limit: 5, windowMs: 60_000 }),
  createRateLimiter({ limit: 30, windowMs: DAY_MS }),
);
/** Token Creator status checks (result page polls every few seconds) and "My tokens" (read from CRYPY's database). */
export const tokenCreatorLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });
