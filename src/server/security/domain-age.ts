import "server-only";
import { type SiteAge, registrableDomain } from "@/lib/site-check/domain";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";
import { memoCache } from "@/server/memo";

/**
 * Website Safety Check: when a domain was registered, from RDAP (the registries' own public lookup, the successor of
 * WHOIS). The registry for each ending comes from IANA's bootstrap file; rdap.org (a free redirector) is the fallback.
 *
 * API-cost: free, no key. One registry call per domain a day (answers kept in memory: a day when found, 10 minutes
 * when not); IANA's file once a day. 3-second limit: past it the age is "unknown" and the check goes on without it.
 * Only the registrable name (example.com) is sent, never the subdomain or the link.
 */

const BOOTSTRAP = "https://data.iana.org/rdap/dns.json";
const FALLBACK = "https://rdap.org/";
const TIMEOUT_MS = 3_000;
const MAX_BYTES = 1_000_000;
const DAY = 86_400_000;

const bootstrap = memoCache<Map<string, string>>(1);
const ages = memoCache<SiteAge>(2_000);

async function readJson(url: string): Promise<unknown> {
  const response = await limitedFetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { accept: "application/rdap+json, application/json" },
  });
  if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    discardBody(response);
    throw new Error(`rdap HTTP ${response.status}`);
  }
  return response.json();
}

/** Ending → RDAP base URL, from IANA's bootstrap file. */
function registries(): Promise<Map<string, string>> {
  return bootstrap.remember(
    "iana",
    async () => {
      const json = (await readJson(BOOTSTRAP)) as { services?: unknown };
      const map = new Map<string, string>();
      for (const service of Array.isArray(json.services) ? json.services : []) {
        const [tlds, urls] = Array.isArray(service) ? (service as unknown[]) : [];
        const base = Array.isArray(urls) ? urls.find((u) => typeof u === "string" && u.startsWith("https://")) : null;
        if (typeof base !== "string" || !Array.isArray(tlds)) continue;
        for (const tld of tlds)
          if (typeof tld === "string") map.set(tld.toLowerCase(), base.endsWith("/") ? base : `${base}/`);
      }
      if (map.size === 0) throw new Error("empty bootstrap");
      return map;
    },
    DAY,
  );
}

/** The "registration" event of an RDAP domain answer, as an ISO date; null when there is none. */
export function registrationDate(json: unknown): string | null {
  const events = (json as { events?: unknown })?.events;
  if (!Array.isArray(events)) return null;
  for (const e of events as { eventAction?: unknown; eventDate?: unknown }[]) {
    if (e?.eventAction !== "registration" || typeof e.eventDate !== "string") continue;
    const time = Date.parse(e.eventDate);
    if (Number.isFinite(time)) return new Date(time).toISOString();
  }
  return null;
}

/** The domain's age, or "skipped" / "unknown"; never throws. */
export async function domainAge(host: string, now = Date.now()): Promise<SiteAge> {
  const domain = registrableDomain(host);
  if (!domain) return { status: "skipped" };
  return ages
    .remember(
      domain,
      async (life) => {
        const tld = domain.slice(domain.lastIndexOf(".") + 1);
        const base = (await registries().catch(() => null))?.get(tld) ?? FALLBACK;
        const registered = registrationDate(await readJson(`${base}domain/${encodeURIComponent(domain)}`));
        if (!registered) {
          life.set({ revalidate: 600 });
          return { status: "unknown" } as const;
        }
        life.set({ revalidate: 86_400 });
        return { status: "found", registered, days: 0 } as const;
      },
      DAY,
    )
    .then((age) =>
      age.status === "found"
        ? { ...age, days: Math.max(0, Math.floor((now - Date.parse(age.registered)) / DAY)) }
        : age,
    )
    .catch(() => ({ status: "unknown" }) as const);
}
