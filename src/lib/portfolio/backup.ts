import { MAX_WALLETS, type PortfolioData, parsePortfolio } from "./storage";

/**
 * Portfolio backup and restore (F-103): the browser-kept portfolio as a small JSON file and back. Read defensively
 * like local storage (lib/portfolio/storage.ts): only public addresses and labels, anything malformed is dropped.
 * Runs in the browser; nothing is sent.
 */
export const BACKUP_KIND = "crypy-portfolio";
/** A backup of 50 wallets with long labels is well under this. */
export const MAX_BACKUP_BYTES = 256 * 1024;

export function portfolioBackup(data: PortfolioData, now = Date.now()): string {
  return JSON.stringify(
    {
      kind: BACKUP_KIND,
      v: 1,
      savedAt: new Date(now).toISOString(),
      wallets: data.wallets.map(({ address, label, addedAt }) => ({ address, label, addedAt })),
    },
    null,
    2,
  );
}

export type RestoreResult =
  | { ok: true; data: PortfolioData; added: number; skipped: number }
  | { ok: false; error: "tooLarge" | "notBackup" | "empty" };

/**
 * Wallets from a backup added after the current ones (current labels win), up to `limit` (the plan's wallet count,
 * never above MAX_WALLETS). `skipped` counts valid wallets left out by the limit.
 */
export function restorePortfolio(current: PortfolioData, text: string, limit: number): RestoreResult {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "tooLarge" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "notBackup" };
  }
  if (!raw || typeof raw !== "object" || (raw as { kind?: unknown }).kind !== BACKUP_KIND) {
    return { ok: false, error: "notBackup" };
  }
  const imported = parsePortfolio(JSON.stringify({ v: 1, wallets: (raw as { wallets?: unknown }).wallets }));
  if (imported.wallets.length === 0) return { ok: false, error: "empty" };
  const have = new Set(current.wallets.map((w) => w.address.toLowerCase()));
  const fresh = imported.wallets.filter((w) => !have.has(w.address.toLowerCase()));
  const room = Math.max(0, Math.min(limit, MAX_WALLETS) - current.wallets.length);
  const added = fresh.slice(0, room);
  return {
    ok: true,
    data: { wallets: [...current.wallets, ...added], snapshot: added.length > 0 ? null : current.snapshot },
    added: added.length,
    skipped: fresh.length - added.length,
  };
}
