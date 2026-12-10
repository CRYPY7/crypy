import "server-only";
import { isWorkerOwner } from "@/server/worker-owner";
import { getDb } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { redactKeys } from "@/server/redact";
import { noteJobRun, registerJob } from "@/server/health/jobs";
import { pruneHealthChecks, runHealthRound } from "@/server/health/runner";
import { ROUND_MS } from "@/lib/health/checks";
import { pruneLinkCodes } from "@/server/services/telegram";
import { runDueTokenChecks } from "@/server/services/token-checks";
import { startTelegramBot } from "@/server/telegram/bot";
import { saveWorkerStatus } from "@/server/worker-status";
import { checkerStatus, checkRound } from "./checker";
import { deliverQueued } from "./deliver";
import { pruneAlerts } from "./store";
import { runInBackground } from "@/server/background";
import { pruneProviderUsage, saveProviderUsage } from "@/server/chains/evm/usage-store";
import { pruneOutcomes } from "@/server/outcomes/store";
import { saveProcessMemory } from "@/server/health/process-memory";
import { pruneSaved } from "@/server/saved/store";
import { paymentRound } from "@/server/payments/service";
import { pruneUsage } from "@/server/plans/access";
import { pruneStatementPasses } from "@/server/plans/statements";
import { runProReminders } from "@/server/plans/reminders";
import { releaseRunningLists, runDueList } from "@/server/scan-lists/service";
import { pruneUsageEvents } from "@/server/plans/usage";
import { pruneWalletDays } from "@/server/services/wallet-days";
import { DAY_BLOCKS_MS, fillDayBlocks } from "@/server/services/day-blocks-job";
import { PREWARM_MS, prewarmPortfolios } from "@/server/services/portfolio-prewarm";
import { pruneTokens } from "@/server/tokens/registry";
import { PRICE_JOB_MS, runPriceJob } from "@/server/tokens/price-job";
import { watchVisitorOutcomes } from "@/server/outcomes/watch";
import { watchAlchemyMonth, watchProviderBudgets } from "@/server/health/budget-watch";
import { refreshSecurityLists } from "@/server/security/lists";
import { tokenCreatorConfigured, tokenCreatorRound } from "@/server/token-creator/worker";

/**
 * Runs the alerts inside the always-on server process (approved: a background checker about every minute):
 *  - the checker every 60 s (a round never overlaps the next);
 *  - delivery of waiting alerts every 10 s (quiet hours, Telegram's pace);
 *  - housekeeping hourly (old alerts, expired link codes, health results older than 90 days);
 *  - health checks every 5 minutes (status page and admin dashboard);
 *  - the Telegram bot.
 * One server process per database and bot token (see .env.example). CRYPY_WORKER=off turns all of it off.
 */
const CHECK_MS = 60_000;
const DELIVER_MS = 10_000;
const USAGE_MS = 60_000;
const HOUSEKEEPING_MS = 60 * 60_000;
const LISTS_MS = 60 * 60_000;
const TOKEN_CHECKS_MS = 10 * 60_000;

const startedKey = Symbol.for("crypy.alertsWorker");
const store = globalThis as typeof globalThis & { [startedKey]?: boolean };

/** Worker parts running right now (read by the opt-in memory log). */
const busyStore = globalThis as typeof globalThis & { __crypyWorkerBusy?: Set<string> };
const busy = (busyStore.__crypyWorkerBusy ??= new Set<string>());

function every(ms: number, task: () => Promise<unknown>, label: string, firstDelay = ms, ownerOnly = true) {
  let running = false;
  let lastError = "";
  registerJob(label, ms);
  const tick = async () => {
    // During an update's switch two processes run: only the owner does the background work (worker-owner.ts).
    if (running || (ownerOnly && !isWorkerOwner())) return;
    running = true;
    busy.add(label);
    try {
      // Worker jobs are background work: free-plan budgets keep a share for visitors (server/background.ts).
      await runInBackground(task);
      lastError = "";
      noteJobRun(label, null);
    } catch (error) {
      const message = redactKeys((error as Error)?.message ?? "failed");
      noteJobRun(label, message);
      // The same error again isn't repeated in the log every minute.
      if (message !== lastError) console.warn(`[crypy] alerts ${label}: ${message}`);
      lastError = message;
    } finally {
      busy.delete(label);
      running = false;
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), ms).unref();
  }, firstDelay).unref();
}

/**
 * With the built-in database (PGlite, no DATABASE_URL), opens it while the server is still starting. On the owner's
 * Windows PC, opening PGlite (WebAssembly) for the first time while many heavy pages were loading crashed Node
 * (0xC0000409); opened before the first request, it is ready and idle when the load starts. Waits at most 20 s and
 * never throws (a failed open is retried on first use).
 */
export async function openDatabaseBeforeTraffic(): Promise<void> {
  if (serverEnv.CRYPY_WORKER === "off" || serverEnv.DATABASE_URL) return;
  const started = Date.now();
  await Promise.race([
    getDb().then(
      () => console.log(`[crypy] database ready in ${Date.now() - started} ms`),
      () => undefined,
    ),
    new Promise((resolve) => setTimeout(resolve, 20_000)),
  ]);
}

export function startAlertsWorker(): void {
  if (serverEnv.CRYPY_WORKER === "off" || store[startedKey]) return;
  store[startedKey] = true;
  // Diagnosis only: CRYPY_WORKER_SKIP=checker,delivery,bot leaves those parts off.
  const skip = new Set((process.env.CRYPY_WORKER_SKIP ?? "").split(",").map((p) => p.trim()));
  if (!skip.has("checker"))
    every(
      CHECK_MS,
      async () => {
        const { alerts, errors } = await checkRound();
        // The website shows which chains could be searched; it runs in another process (S4).
        await saveWorkerStatus("alert-checker", checkerStatus());
        if (alerts) console.log(`[crypy] alerts checker: ${alerts} new alert(s)`);
        if (errors.length) throw new Error(errors.join("; "));
      },
      "checker",
      15_000,
    );
  if (!skip.has("delivery")) every(DELIVER_MS, () => deliverQueued(), "delivery");
  every(
    HOUSEKEEPING_MS,
    async () => {
      await pruneAlerts();
      await pruneLinkCodes();
      await pruneHealthChecks();
      await pruneProviderUsage();
      await pruneOutcomes();
      await pruneSaved();
      await pruneTokens();
      await pruneUsage();
      await pruneStatementPasses();
      await pruneUsageEvents();
      await pruneWalletDays();
    },
    "housekeeping",
  );
  // Free-plan counters saved every minute, so restarts keep the day's count and Alchemy's limit follows the month.
  // Every process saves its own counts (they are added up), so this runs in both during a switch.
  every(USAGE_MS, () => saveProviderUsage(), "usage", 5_000, false);
  // Each process's own memory, so the Memory health check can say which one holds it (every process).
  every(USAGE_MS, () => saveProcessMemory(), "memory", 20_000, false);
  // U12: the admins hear when a provider passes 70%, 90% and 100% of today's share (owner process only).
  every(USAGE_MS, () => watchProviderBudgets(), "budget-watch", 45_000);
  // Alchemy Pay As You Go: the admins hear when this month's spend passes 50%, 80% and 100% of the site's budget.
  every(USAGE_MS, () => watchAlchemyMonth(), "alchemy-month", 50_000);
  // What visitors got from each tool (stabilization S0): saved every minute; the owner hears when a tool fails for them.
  every(USAGE_MS, () => watchVisitorOutcomes(), "outcomes", 30_000);
  // Daily security checks for the curated token pages (SEO Phase 3): a few every 10 minutes, oldest first.
  if (!skip.has("token-checks"))
    every(
      TOKEN_CHECKS_MS,
      async () => {
        const { checked, failed } = await runDueTokenChecks();
        if (checked) console.log(`[crypy] token checks: ${checked} saved`);
        if (failed.length) throw new Error(`not checked this round: ${failed.join(", ")}`);
      },
      "token-checks",
      60_000,
    );
  // Portfolio speed (task 6): the shared day→block table for the last year, and yesterday's balances of signed-in
  // accounts' synced wallets whose history was opened before (see each job for its API cost).
  if (!skip.has("day-blocks"))
    every(
      DAY_BLOCKS_MS,
      async () => {
        const { failed } = await fillDayBlocks();
        if (failed.length) throw new Error(`day blocks not read: ${failed.join(", ")}`);
      },
      "day-blocks",
      75_000,
    );
  if (!skip.has("portfolio-prewarm"))
    every(
      PREWARM_MS,
      async () => {
        const { read } = await prewarmPortfolios();
        if (read) console.log(`[crypy] portfolio pre-warm: ${read} wallet-network day(s) saved`);
      },
      "portfolio-prewarm",
      150_000,
    );
  // Prices of tokens people looked at in the last week, kept fresh so pages rarely price live (R1 part 2).
  if (!skip.has("prices")) every(PRICE_JOB_MS, () => runPriceJob(), "prices", 45_000);
  // Health checks for the status page and admin dashboard (M9 Part 5): quick checks every round, real tool runs
  // about every 30 minutes, 2 at most per round. Results are saved; the pages only read them.
  if (!skip.has("health"))
    every(
      ROUND_MS,
      async () => {
        const { failed } = await runHealthRound();
        if (failed.length) console.warn(`[crypy] health: not passing: ${failed.join(", ")}`);
      },
      "health",
      90_000,
    );
  // Public phishing and drainer lists (wallet-safety batch 1): checked every hour, downloaded once a day.
  if (!skip.has("security-lists"))
    every(
      LISTS_MS,
      async () => {
        const result = await refreshSecurityLists();
        const changed = Object.entries(result).filter(([, v]) => v.startsWith("updated"));
        if (changed.length) console.log(`[crypy] security lists: ${changed.map(([k, v]) => `${k} ${v}`).join(", ")}`);
        const failed = Object.entries(result).filter(([, v]) => v.startsWith("failed"));
        if (failed.length) throw new Error(failed.map(([k, v]) => `${k} ${v}`).join("; "));
      },
      "security-lists",
      20_000,
    );
  // Pro reminders (owner decision 2026-12-03): Telegram 7 days and 1 day before Pro ends; Pro never renews by itself.
  if (!skip.has("pro-reminders"))
    every(
      60 * 60_000,
      async () => {
        const sent = await runProReminders();
        if (sent) console.log(`[crypy] Pro reminders: ${sent} sent`);
      },
      "pro-reminders",
      120_000,
    );
  // Token Creator: new tokens from CRYPY's factories, and their automatic source verification (only once a factory
  // address is configured).
  if (!skip.has("token-creator") && tokenCreatorConfigured())
    every(
      60_000,
      async () => {
        const { found, errors } = await tokenCreatorRound();
        if (found) console.log(`[crypy] token creator: ${found} new token(s)`);
        if (errors.length) throw new Error(errors.join("; "));
      },
      "token-creator",
      50_000,
    );
  // Payments (X-26): reported transactions checked on-chain until they are deep enough; old quotes expired.
  if (!skip.has("payments"))
    every(
      60_000,
      async () => {
        const { paid, errors } = await paymentRound();
        if (paid) console.log(`[crypy] payments: ${paid} credited`);
        if (errors.length) throw new Error(errors.join("; "));
      },
      "payments",
      25_000,
    );
  // Saved scan lists (Bulk scan Pro, X-28): the oldest due list of a Pro member, one at a time, through the same
  // scan engine and line as visitors' server scans.
  // The worker service just started, so no saved list is being scanned any more (the previous worker stopped).
  if (process.env.CRYPY_ROLE?.trim() === "worker")
    void releaseRunningLists().catch((error: unknown) =>
      console.warn(`[crypy] saved lists not released: ${redactKeys((error as Error).message)}`),
    );
  if (!skip.has("scan-lists"))
    every(
      2 * 60_000,
      async () => {
        const { ran, changes } = await runDueList();
        if (ran) console.log(`[crypy] saved list scanned (${changes} wallets changed)`);
      },
      "scan-lists",
      60_000,
    );
  if (!skip.has("bot")) startTelegramBot();
}
