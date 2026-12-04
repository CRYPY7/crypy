import "server-only";
import { randomBytes } from "node:crypto";
import { type ChainConfig, getChain } from "@/config/chains";
import { spamReason } from "@/lib/portfolio/holdings";
import type { DiscoverChunk } from "@/modules/tools/batch-balance/extras";
import { listTokensFromAlchemy } from "@/server/chains/evm/balances";
import { getOnchainPrices } from "@/server/chains/evm/prices";
import { BudgetExhaustedError, budgetExhausted, getEvmClient, providersFor } from "@/server/chains/evm/providers";
import { evmTokenDetails } from "@/server/chains/evm/token-details";
import { redactKeys } from "@/server/redact";

/**
 * Batch Scanner token discovery (Part B): which tokens the scanned wallets hold, from Alchemy's token index (the
 * first page, 100 tokens, of each wallet), with names from the token registry and on-chain USD prices.
 *
 * A run is started once (one daily use) and allows `wallets × chains` look-ups; the page then sends small chunks so
 * no request runs long. Runs live in this process's memory for 30 minutes: an update in between ends them and the
 * page says so. Wallet lists are never stored or logged.
 */
export const RUN_MS = 30 * 60_000;
const CONCURRENCY = 5;
/** Token names are read for at most this long; the rest show by address (wallets full of junk tokens). */
const DETAILS_MS = 8_000;
const LOG_EVERY_MS = 60_000;
const lastLog = new Map<string, number>();

/** One log line per chain and minute when wallets' token lists fail (keys removed): the owner's way to see why. */
function logFailure(chain: string, failed: number, total: number, reason: string) {
  const now = Date.now();
  if (now - (lastLog.get(chain) ?? 0) < LOG_EVERY_MS) return;
  lastLog.set(chain, now);
  console.warn(`[crypy] token discovery on ${chain}: ${failed} of ${total} wallets failed (${redactKeys(reason)})`);
}
const MAX_RUNS = 2_000;

interface Run {
  subject: string;
  chains: string[];
  /** Wallet × chain look-ups still allowed. */
  left: number;
  until: number;
  /** The day's search was given back (Alchemy's allowance ran out during the run). */
  refunded?: boolean;
}

const holder = globalThis as unknown as { __crypyDiscoveryRuns?: Map<string, Run> };
const runs = (holder.__crypyDiscoveryRuns ??= new Map<string, Run>());

export class DiscoveryUnavailable extends Error {}

/** Alchemy's daily allowance (shared by every chain) is used up: discovery waits for the next UTC day. */
export class DiscoveryBudgetSpent extends Error {}

/** Whether Alchemy's daily allowance still has room on any of these chains (checked before a run starts). */
export function discoveryHasBudget(chains: readonly string[]): boolean {
  return chains.some((key) => {
    const chain = getChain(key);
    const provider = chain && providersFor(chain).find((p) => p.kind === "alchemy");
    return !!provider && !budgetExhausted(provider);
  });
}

/** Chains where discovery works (Alchemy has a token index there). */
export function discoveryChains(chains: readonly ChainConfig[]): string[] {
  return chains.filter((c) => providersFor(c).some((p) => p.kind === "alchemy")).map((c) => c.key);
}

export function startRun(subject: string, chains: string[], wallets: number, now = Date.now()): string {
  for (const [id, run] of runs) if (run.until <= now) runs.delete(id);
  if (runs.size >= MAX_RUNS) runs.delete(runs.keys().next().value!);
  const id = randomBytes(16).toString("hex");
  runs.set(id, { subject, chains, left: wallets * chains.length, until: now + RUN_MS });
  return id;
}

export type RunCheck = "ok" | "gone" | "spent" | "chain";

/** True once per run: the first time the run's daily search is to be given back. */
export function claimRefund(id: string): boolean {
  const run = runs.get(id);
  if (!run || run.refunded) return false;
  run.refunded = true;
  return true;
}

/** Gives look-ups back to a run when they couldn't be done (a failed chunk is tried again). */
export function giveBackToRun(id: string, count: number): void {
  const run = runs.get(id);
  if (run) run.left += count;
}

/** Takes `count` look-ups from a run, if it still exists, belongs to `subject` and covers the chain. */
export function takeFromRun(id: string, subject: string, chain: string, count: number, now = Date.now()): RunCheck {
  const run = runs.get(id);
  if (!run || run.until <= now || run.subject !== subject) return "gone";
  if (!run.chains.includes(chain)) return "chain";
  if (run.left < count) return "spent";
  run.left -= count;
  return "ok";
}

/** Whether a run exists for the subject (prices are asked for at the end of a run). */
export function hasRun(id: string, subject: string, now = Date.now()): boolean {
  const run = runs.get(id);
  return !!run && run.until > now && run.subject === subject;
}

async function eachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await work(items[next++]!);
    }),
  );
}

/** The tokens a chunk of wallets holds on one chain, added up per token. */
export async function discoverChunk(chainKey: string, wallets: readonly string[]): Promise<DiscoverChunk> {
  const chain = getChain(chainKey);
  const provider = chain && providersFor(chain).find((p) => p.kind === "alchemy");
  if (!chain || !provider) throw new DiscoveryUnavailable();
  const totals = new Map<string, { address: string; holders: number; total: bigint }>();
  let failed = 0;
  let truncated = 0;
  let reason = "";
  let budget = 0;
  await eachLimited(wallets, CONCURRENCY, async (wallet) => {
    try {
      const list = await listTokensFromAlchemy(provider, wallet, undefined, 1);
      if (list.truncated) truncated++;
      for (const token of list.tokens) {
        const key = token.address.toLowerCase();
        const entry = totals.get(key) ?? { address: token.address, holders: 0, total: 0n };
        entry.holders++;
        entry.total += token.raw;
        totals.set(key, entry);
      }
    } catch (error) {
      failed++;
      if (error instanceof BudgetExhaustedError) budget++;
      reason ||= error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : String(error);
    }
  });
  if (failed > 0) logFailure(chain.key, failed, wallets.length, reason);
  if (wallets.length > 0 && failed === wallets.length) {
    throw budget === failed ? new DiscoveryBudgetSpent() : new DiscoveryUnavailable();
  }
  const addresses = [...totals.keys()];
  const details: Map<string, { name: string; symbol: string; decimals: number } | null> | null = addresses.length
    ? await Promise.race([
        evmTokenDetails(getEvmClient(chain), chain.key, addresses).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), DETAILS_MS)),
      ])
    : new Map();
  return {
    chain: chain.key,
    wallets: wallets.length,
    failed,
    truncated,
    tokens: [...totals.values()].map((t) => {
      // null: unreadable (likely junk); undefined: not read in time (shown by address, not called spam).
      const d = details ? (details.get(t.address.toLowerCase()) ?? null) : undefined;
      return {
        address: t.address,
        name: d?.name ?? null,
        symbol: d?.symbol ?? null,
        decimals: d?.decimals ?? null,
        spam: d ? spamReason(d.name, d.symbol) !== undefined : d === null,
        holders: t.holders,
        total: t.total.toString(),
      };
    }),
  };
}

/** On-chain USD prices of up to 30 tokens (lower-case address → USD); tokens without a reliable price are left out. */
export async function discoveredPrices(chainKey: string, tokens: readonly string[]): Promise<Record<string, number>> {
  const chain = getChain(chainKey);
  if (!chain) throw new DiscoveryUnavailable();
  const quotes = await getOnchainPrices(
    getEvmClient(chain),
    chain,
    tokens.map((address) => ({ address, decimals: null })),
  );
  const out: Record<string, number> = {};
  for (const [token, quote] of quotes.tokens) out[token.toLowerCase()] = quote.usd;
  return out;
}
