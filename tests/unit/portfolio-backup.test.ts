import { describe, expect, it } from "vitest";
import { BACKUP_KIND, MAX_BACKUP_BYTES, portfolioBackup, restorePortfolio } from "@/lib/portfolio/backup";
import type { PortfolioData } from "@/lib/portfolio/storage";

const A = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const B = "0x" + "ab".repeat(20);
const C = "0x" + "cd".repeat(20);
const data = (addresses: string[]): PortfolioData => ({
  wallets: addresses.map((address, i) => ({ address, label: `W${i}`, addedAt: 1 })),
  snapshot: { totalUsd: 5, at: 1 },
});

describe("portfolio backup and restore (F-103)", () => {
  it("round-trips wallets and labels, without the snapshot", () => {
    const text = portfolioBackup(data([A, B]), Date.UTC(2026, 11, 7));
    const parsed = JSON.parse(text) as { kind: string; savedAt: string; snapshot?: unknown };
    expect(parsed.kind).toBe(BACKUP_KIND);
    expect(parsed.savedAt).toBe("2026-12-07T00:00:00.000Z");
    expect(parsed.snapshot).toBeUndefined();
    const r = restorePortfolio({ wallets: [], snapshot: null }, text, 50);
    expect(r).toMatchObject({ ok: true, added: 2, skipped: 0 });
    if (r.ok) expect(r.data.wallets.map((w) => w.label)).toEqual(["W0", "W1"]);
  });

  it("adds only new wallets, keeps current labels, and respects the plan limit", () => {
    const backup = portfolioBackup(data([A, B, C]));
    const current: PortfolioData = { wallets: [{ address: A, label: "Mine", addedAt: 2 }], snapshot: null };
    const r = restorePortfolio(current, backup, 2);
    expect(r).toMatchObject({ ok: true, added: 1, skipped: 1 });
    if (r.ok)
      expect(r.data.wallets.map((w) => [w.address.toLowerCase(), w.label])).toEqual([
        [A, "Mine"],
        [B, "W1"],
      ]);
  });

  it("never takes a private key or recovery phrase from a file", () => {
    const key = "0x" + "11".repeat(32);
    const phrase = "abandon ".repeat(11) + "about";
    const text = JSON.stringify({ kind: BACKUP_KIND, wallets: [{ address: key }, { address: phrase }] });
    expect(restorePortfolio({ wallets: [], snapshot: null }, text, 50)).toEqual({ ok: false, error: "empty" });
  });

  it("refuses other files, broken JSON, empty and oversize backups", () => {
    const empty = { wallets: [], snapshot: null };
    expect(restorePortfolio(empty, "{bad", 50)).toEqual({ ok: false, error: "notBackup" });
    expect(restorePortfolio(empty, JSON.stringify({ v: 1, wallets: [{ address: A }] }), 50)).toEqual({
      ok: false,
      error: "notBackup",
    });
    expect(restorePortfolio(empty, JSON.stringify({ kind: BACKUP_KIND, wallets: [{ address: "nope" }] }), 50)).toEqual({
      ok: false,
      error: "empty",
    });
    expect(restorePortfolio(empty, " ".repeat(MAX_BACKUP_BYTES + 1), 50)).toEqual({ ok: false, error: "tooLarge" });
  });
});
