import "server-only";
import { toFunctionSelector } from "viem";
import { COMMON_SELECTORS } from "@/lib/contracts/selectors";
import { discardBody } from "@/server/http/discard";
import { limitedFetch } from "@/server/http/limit";

/**
 * Names for function selectors (Contract Reader, unverified contracts): a bundled list of common functions first,
 * then Sourcify's open signature database (api.4byte.sourcify.dev: free, no key, the successor of openchain.xyz's).
 * Each selector's answer is kept a week (names never change; "unknown" a day). Lookups are batched (one request for
 * up to 100 selectors) and paced: at most 2 requests a second from this server.
 *
 * A name from the database is a guess: different functions can share a selector, and anyone can submit names. When
 * several names match, the one seen in verified contracts is preferred; the page labels every name as a guess.
 */
const URL = "https://api.4byte.sourcify.dev/signature-database/v1/lookup";
const BATCH = 100;
const TIMEOUT_MS = 6_000;
const SIGNATURE = /^[A-Za-z_$][A-Za-z0-9_$]*\([A-Za-z0-9_,()[\]]*\)$/;

const MAX_KNOWN = 20_000;
const known = new Map<string, { name: string | null; until: number }>();

function remember(selector: string, name: string | null, now = Date.now()): void {
  known.delete(selector);
  known.set(selector, { name, until: now + (name ? 7 * 86_400_000 : 86_400_000) });
  if (known.size > MAX_KNOWN) known.delete(known.keys().next().value!);
}
const pace = { second: 0, count: 0 };

function takeSlot(now = Date.now()): boolean {
  const second = Math.floor(now / 1000);
  if (pace.second !== second) Object.assign(pace, { second, count: 0 });
  if (pace.count >= 2) return false;
  pace.count += 1;
  return true;
}

/** Picks one name for a selector from the database's candidates (checked against the selector). Exported for tests. */
export function pickSignature(selector: string, candidates: unknown): string | null {
  if (!Array.isArray(candidates)) return null;
  const valid = candidates.filter(
    (c): c is { name: string; filtered?: boolean; hasVerifiedContract?: boolean } =>
      typeof c?.name === "string" && SIGNATURE.test(c.name) && c.name.length <= 300 && c.filtered !== true,
  );
  const checked = valid.filter((c) => {
    try {
      return toFunctionSelector(`function ${c.name}`) === selector;
    } catch {
      return false;
    }
  });
  const best = checked.find((c) => c.hasVerifiedContract) ?? checked[0];
  return best?.name ?? null;
}

async function lookup(selectors: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let i = 0; i < selectors.length; i += BATCH) {
    const batch = selectors.slice(i, i + BATCH);
    if (!takeSlot()) break;
    const response = await limitedFetch(`${URL}?function=${batch.join(",")}&filter=true`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      discardBody(response);
      break;
    }
    const json = (await response.json()) as { ok?: unknown; result?: { function?: Record<string, unknown> } };
    if (json.ok !== true) break;
    for (const selector of batch) out.set(selector, pickSignature(selector, json.result?.function?.[selector]));
  }
  return out;
}

/** selector → signature (or null when unknown). Selectors the database couldn't be asked about are left out. */
export async function selectorNames(selectors: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const ask: string[] = [];
  for (const selector of selectors) {
    const common = COMMON_SELECTORS.get(selector);
    if (common) out.set(selector, common);
    else ask.push(selector);
  }
  const now = Date.now();
  const missing = ask.filter((s) => {
    const hit = known.get(s);
    if (!hit || hit.until < now) return true;
    out.set(s, hit.name);
    return false;
  });
  if (missing.length === 0) return out;
  const found = await lookup(missing).catch(() => new Map<string, string | null>());
  for (const [selector, name] of found) {
    out.set(selector, name);
    remember(selector, name);
  }
  return out;
}

/** For tests. */
export function resetSelectorNames(): void {
  known.clear();
  Object.assign(pace, { second: 0, count: 0 });
}
