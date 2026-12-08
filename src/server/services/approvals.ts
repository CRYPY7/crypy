import "server-only";
import { chainDrill } from "@/server/fault";
import { cacheLife, cacheTag } from "next/cache";
import { type ChainKey, liveChains } from "@/config/chains";
import { type ApprovalsSummary, type RatedApproval, rateApprovals, summarize } from "@/lib/approvals/evaluate";
import type { ApprovalLead, ApprovalsFacts } from "@/lib/approvals/types";
import { registry } from "@/server/chains/registry";
import { runHeavy } from "@/server/heavy/queue";
import type { GoPlusPriority } from "@/server/security/goplus-budget";
import { freshOrSaved } from "@/server/saved/fresh-or-saved";
import { readSavedOne, saveResults } from "@/server/saved/store";
import { addressFlags } from "@/server/security/lists";
import { overviewForChecks } from "./overview";

export interface ChainApprovals {
  chain: ChainKey;
  block: string;
  approvals: RatedApproval[];
  sources: ApprovalsFacts["sources"];
  /** How long this chain's check took, in ms, per step since R4 (read by the speed script). */
  readMs?: number | Record<string, number>;
}

export interface ApprovalsReport {
  owner: string;
  checkedAt: number;
  chains: ChainApprovals[];
  /** Chains that couldn't be read right now. */
  unavailable: ChainKey[];
  summary: ApprovalsSummary;
  /** Chains shown from their last full check (at most 6 hours old) because a fresh one failed now: ISO time. */
  saved?: Partial<Record<ChainKey, string>>;
  /** Chains shown from their last complete check while a slow fresh check finishes in the background. */
  refreshing?: Partial<Record<ChainKey, string>>;
}

/** Cache tag of one wallet's approvals list. */
export const approvalsTag = (owner: string) => `approvals:${owner.toLowerCase()}`;

/**
 * Approvals on every live chain with the `approvals` capability. `priority` "portfolio" (Portfolio badges) or
 * "background" lets page reports go first for GoPlus's free capacity. Held tokens come from the (cached) balance overview
 * so common spenders are checked for each. Cached briefly: approvals change when the user revokes.
 * `fullHistory`: Pro only (plan limit `fullApprovalHistory`, checked by the caller on the server): also search the
 * wallet's whole approval history. Its results are cached and saved apart, so a free list never shows what only the
 * Pro search found.
 */
export async function cachedApprovals(
  owner: string,
  only?: readonly string[],
  priority: GoPlusPriority = "page",
  fullHistory = false,
): Promise<ApprovalsReport> {
  "use cache";
  const savedKind = fullHistory ? "approvals-full" : "approvals";
  // Cleared when the wallet's approval history finishes, so the leads it saved are read at once.
  cacheTag(approvalsTag(owner));
  const targets = liveChains.filter((chain) => chain.capabilities.approvals && (!only || only.includes(chain.key)));
  // Stabilization S2: each chain is checked fresh; one that fails, or takes longer than a moment, shows its last
  // complete check (at most 6 hours old) while the fresh one finishes in the background. Only complete checks are
  // saved (isFullCheck).
  const results = await Promise.all(
    targets.map((chain) =>
      freshOrSaved<ChainApprovals>(
        `${savedKind}|${owner.toLowerCase()}|${chain.key}`,
        async () => {
          const adapter = registry.adapters.find((a) => a.family === chain.family);
          if (!adapter?.getApprovals) throw new Error("Approvals not supported");
          await chainDrill(chain.key, owner);
          // R4: each chain waits only for its own balances (was: every chain's), not awaited here so the outside
          // lookups start while they load.
          const holdingsRequest = overviewForChecks(owner, [chain.key])
            .then((overview) => overview.chains.find((c) => c.chain === chain.key) ?? null)
            .catch(() => null);
          const held = holdingsRequest.then((holdings) =>
            [...(holdings?.visible ?? []), ...(holdings?.hidden ?? [])].flatMap((h) =>
              h.kind === "token" && h.address ? [h.address] : [],
            ),
          );
          // Tokens the balance view hides as likely spam: approvals on them never need attention.
          const spamTokens = holdingsRequest.then(
            (holdings) =>
              new Set(
                (holdings?.hidden ?? []).flatMap((h) =>
                  h.kind === "token" && h.address ? [h.address.toLowerCase()] : [],
                ),
              ),
          );
          const getApprovals = adapter.getApprovals.bind(adapter);
          // S3: heavy checks share one line (server/heavy/queue.ts): pages first, background work behind.
          const started = Date.now();
          // Approval history leads (saved when someone read this wallet's history): places to look, re-read on-chain.
          const leads = readSavedOne<{ leads: ApprovalLead[] }>("approval-leads", owner, chain.key)
            .then((saved) => saved?.data.leads ?? [])
            .catch(() => [] as ApprovalLead[]);
          const facts = await runHeavy(() => getApprovals(chain, owner, held, priority, leads, fullHistory), priority);
          return {
            chain: facts.chain as ChainKey,
            block: facts.block,
            approvals: rateApprovals(facts.approvals, await spamTokens),
            sources: facts.sources,
            // R4: each step's time (read by the speed script), or the whole check's when steps aren't reported.
            readMs: facts.steps ?? Date.now() - started,
          };
        },
        () => readSavedOne<ChainApprovals>(savedKind, owner, chain.key),
        (checked) => {
          if (isFullCheck(checked)) void saveResults(savedKind, owner, [{ chain: checked.chain, data: checked }]);
        },
      ),
    ),
  );
  const chains: ChainApprovals[] = [];
  const unavailable: ChainKey[] = [];
  const saved: Partial<Record<ChainKey, string>> = {};
  const refreshing: Partial<Record<ChainKey, string>> = {};
  // F-054: spenders named on public drainer lists, applied when served so saved reports follow list updates.
  const spenders = results.flatMap((r) => (r.kind === "failed" ? [] : r.value.approvals.map((a) => a.spender.address)));
  const flags = spenders.length
    ? await addressFlags([...new Set(spenders.map((s) => s.toLowerCase()))]).catch(() => null)
    : null;
  results.forEach((result, i) => {
    const key = targets[i]!.key;
    if (result.kind === "failed") return unavailable.push(key);
    chains.push(flags ? withDrainerFlags(result.value, flags.flagged) : result.value);
    if (result.kind === "saved") (result.refreshing ? refreshing : saved)[key] = result.savedAt;
  });
  cacheLife(
    unavailable.length || Object.keys(saved).length || Object.keys(refreshing).length
      ? { stale: 0, revalidate: 1, expire: 1 }
      : { stale: 15, revalidate: 20, expire: 120 },
  );
  return {
    owner,
    checkedAt: Date.now(),
    chains,
    unavailable,
    summary: summarize(chains.flatMap((c) => c.approvals)),
    ...(Object.keys(saved).length ? { saved } : {}),
    ...(Object.keys(refreshing).length ? { refreshing } : {}),
  };
}

/** Every discovery source answered (recent events need a held token to search: none held is complete). */
export function isFullCheck(c: ChainApprovals): boolean {
  return c.sources.goplus === "ok" && (c.sources.recentLogs || c.sources.knownSpenders === false);
}

/** Re-rates a chain's approvals with the drainer lists' verdicts (F-054). Unchanged when no spender is listed. */
export function withDrainerFlags(
  chain: ChainApprovals,
  flagged: Record<string, ("scamsniffer" | "crypy")[]>,
): ChainApprovals {
  if (!chain.approvals.some((a) => flagged[a.spender.address.toLowerCase()] || a.spender.drainerList?.length))
    return chain;
  const spam = new Set(chain.approvals.filter((a) => a.spamToken).map((a) => a.token.address.toLowerCase()));
  // A rated approval is still an ApprovalFact: rating again replaces its risk, reason and flags.
  const facts = chain.approvals.map((a) => ({
    ...a,
    spender: { ...a.spender, drainerList: flagged[a.spender.address.toLowerCase()] ?? [] },
  }));
  return { ...chain, approvals: rateApprovals(facts, spam) };
}
