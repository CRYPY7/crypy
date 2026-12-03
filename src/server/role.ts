/**
 * Stabilization S4 (2026-12-03): the website and the background worker run as separate services on the server, each
 * with a share of the providers' per-second and per-minute limits (CRYPY_RATE_SHARE, set by their systemd units:
 * website 0.7, worker 0.3). Daily budgets are shared through the database instead (chains/evm/usage-store.ts).
 * Without the setting (the owner's PC, tests) a process has the whole limit.
 */
export function rateShare(value = process.env.CRYPY_RATE_SHARE): number {
  const n = Number(value);
  if (!value || !Number.isFinite(n) || n <= 0 || n > 1) return 1;
  return Math.max(0.05, n);
}
