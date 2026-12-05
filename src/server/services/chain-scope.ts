import "server-only";
import { cookies } from "next/headers";
import { type ChainCapabilities, liveChains } from "@/config/chains";
import { isActiveLookup } from "@/lib/chains/types";
import { type Limits, planChains } from "@/lib/plans/plans";
import { CHAINS_COOKIE, type ChainScope, parseSelection, resolveScope } from "@/lib/chains/selection";
import { walletChains } from "@/server/wallet/activity-map";
import { cachedResolve } from "./lookups";

/**
 * Chains where an address shows any use: contract code, sent transactions or a coin balance (from the search lookups
 * every page already does, always fresh), plus the chains where it holds tokens from the wallet's stored activity map
 * (R2: one discovery request for every chain, refreshed in the background), so a wallet that only ever received
 * tokens still counts as used. Chains whose check failed or couldn't be confirmed count as used, so a provider outage
 * never narrows a scan.
 */
export async function cachedChainUse(address: string): Promise<string[]> {
  const [resolved, map] = await Promise.all([cachedResolve(address), walletChains(address)]);
  const lookups = resolved.status === "address" ? resolved.lookups : [];
  const used = new Set<string>(lookups.filter(isActiveLookup).map((l) => l.chain));
  // A chain whose quick check failed counts as used: better to scan it than to skip it silently.
  if (resolved.status === "address") for (const chain of resolved.unavailable) used.add(chain);
  else for (const chain of liveChains) used.add(chain.key);
  for (const chain of [...map.tokens, ...map.unknown]) used.add(chain);
  return liveChains.filter((c) => used.has(c.key)).map((c) => c.key);
}

/**
 * The chains a page scans: the link's ?chains= first, then the visitor's remembered choice, then "used".
 * `capability`: what the tool needs (e.g. "approvals"); only chains with it are offered.
 * `limits` (owner decision 2026-12-05): a free plan scans only its networks (Ethereum and BNB Chain, plus the networks a
 * free account picked, up to its allowance); the rest are `locked`. Without every network there is no all-network
 * discovery either: each of the plan's networks is read directly (cheaper than finding out where the address is used).
 */
export async function chainScopeFor(
  address: string,
  capability: keyof ChainCapabilities,
  param: string | string[] | undefined,
  limits?: Limits,
): Promise<ChainScope> {
  const capableAll = liveChains.filter((c) => c.capabilities[capability]).map((c) => c.key);
  const remembered = (await cookies()).get(CHAINS_COOKIE)?.value;
  const chosen = parseSelection(typeof param === "string" ? param : undefined, capableAll) ??
    parseSelection(remembered, capableAll) ?? { mode: "used" as const };
  const capable = limits ? planChains(limits, capableAll, chosen.mode === "pick" ? chosen.chains : []) : capableAll;
  if (capable.length === capableAll.length)
    return resolveScope(chosen, capable, new Set(await cachedChainUse(address)));
  const picked = chosen.mode === "pick" ? chosen.chains.filter((c) => capable.includes(c)) : [];
  const selection = chosen.mode === "pick" && picked.length > 0 ? { mode: "pick" as const, chains: picked } : chosen;
  const scope = resolveScope(selection.mode === "pick" ? selection : { mode: "all" }, capable, new Set(capable));
  return {
    ...scope,
    selection,
    locked: capableAll.filter((c) => !capable.includes(c)),
    extraChains: limits!.extraChains,
  };
}

/**
 * For the APIs: `?chains=` narrows the scan (used | all | bsc,ethereum). No value scans every supported chain,
 * as before. null means the value is invalid.
 */
export async function apiChains(
  address: string,
  capability: keyof ChainCapabilities,
  param: string | null,
): Promise<string[] | undefined | null> {
  if (param === null) return undefined;
  const capable = liveChains.filter((c) => c.capabilities[capability]).map((c) => c.key);
  const selection = parseSelection(param, capable);
  if (!selection) return null;
  const used = selection.mode === "used" ? new Set(await cachedChainUse(address)) : new Set<string>();
  return resolveScope(selection, capable, used).scan;
}

/** Synchronous check of a ?chains= value (used | all | known chain keys), so bad input is refused before any work. */
export function validChainsParam(param: string, capability: keyof ChainCapabilities): boolean {
  const capable = liveChains.filter((c) => c.capabilities[capability]).map((c) => c.key);
  return parseSelection(param, capable) !== null;
}

/**
 * `apiChains` on a plan (owner decision 2026-12-05): Pro as before; other plans read only their networks (Ethereum and
 * BNB Chain, plus picked ones up to the allowance), with no all-network discovery.
 */
export async function planApiChains(
  address: string,
  capability: keyof ChainCapabilities,
  param: string | null,
  limits: Limits,
): Promise<string[] | undefined | null> {
  const capable = liveChains.filter((c) => c.capabilities[capability]).map((c) => c.key);
  if (limits.extraChains === Infinity) return apiChains(address, capability, param);
  if (param !== null && !validChainsParam(param, capability)) return null;
  const selection = param === null ? null : parseSelection(param, capable);
  const picked = selection?.mode === "pick" ? selection.chains : [];
  const allowed = planChains(limits, capable, picked);
  const chosen = selection?.mode === "pick" ? allowed.filter((c) => picked.includes(c)) : allowed;
  return chosen.length > 0 ? chosen : allowed;
}
