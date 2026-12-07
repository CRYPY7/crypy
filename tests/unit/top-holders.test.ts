/** F-065 top holders: the top-10 share without pools, burns and lockers, and the cited exchange-wallet list. */
import { describe, expect, it } from "vitest";
import { exchangeWallet, exchangeWalletsFor } from "@/config/exchange-wallets";
import type { HolderLabel } from "@/lib/holder-snapshot/replay";
import { WHALE_SHARE, concentration, countsForConcentration, isWhale, whales } from "@/lib/holder-snapshot/top-holders";

const row = (share: number | null, label: HolderLabel | null = null) => ({ share, label });

describe("concentration", () => {
  it("adds the 10 largest holders that count, skipping pools, burns and lockers", () => {
    const rows = [
      row(0.3, "pool"),
      row(0.2, "burn"),
      row(0.1),
      row(0.05, "exchange"),
      row(0.04, "locker"),
      ...Array.from({ length: 12 }, () => row(0.01)),
    ];
    const c = concentration(rows);
    expect(c.holders).toBe(10);
    expect(c.skipped).toBe(3);
    expect(c.share).toBeCloseTo(0.1 + 0.05 + 8 * 0.01, 9);
  });

  it("exchanges, the token itself and known contracts still count", () => {
    for (const label of ["exchange", "token", "known"] as const) expect(countsForConcentration({ label })).toBe(true);
    for (const label of ["pool", "burn", "locker"] as const) expect(countsForConcentration({ label })).toBe(false);
  });

  it("few holders, or no supply read", () => {
    expect(concentration([row(0.6), row(0.4)])).toEqual({ share: 1, holders: 2, skipped: 0 });
    expect(concentration([row(null)]).share).toBeNull();
    expect(concentration([])).toEqual({ share: 0, holders: 0, skipped: 0 });
  });
});

describe("exchange wallets", () => {
  it("lists Binance's published wallets on Ethereum and BNB Chain only", () => {
    expect(exchangeWallet("ethereum", "0x28C6c06298d514Db089934071355E5743bf21d60")?.exchange).toBe("Binance");
    expect(exchangeWallet("bsc", "0x8894E0a0c962CB723c1976a4421c95949bE2D4E3")?.exchange).toBe("Binance");
    expect(exchangeWallet("base", "0x28C6c06298d514Db089934071355E5743bf21d60")).toBeNull();
    expect(exchangeWallet("ethereum", null)).toBeNull();
    expect(exchangeWalletsFor("ethereum")).toHaveLength(11);
    expect(exchangeWalletsFor("bsc")).toHaveLength(16);
    for (const a of [...exchangeWalletsFor("ethereum"), ...exchangeWalletsFor("bsc")])
      expect(a).toMatch(/^0x[0-9a-f]{40}$/);
  });
});

describe("whales (F-127)", () => {
  const w = (
    share: number | null,
    label: HolderLabel | null = null,
    type: "wallet" | "contract" | null = "wallet",
  ) => ({
    share,
    label,
    type,
  });

  it("only unlabelled wallets with 1% or more are whales", () => {
    expect(WHALE_SHARE).toBe(0.01);
    expect(isWhale(w(0.01))).toBe(true);
    expect(isWhale(w(0.2, null, null))).toBe(true);
    expect(isWhale(w(0.0099))).toBe(false);
    expect(isWhale(w(null))).toBe(false);
    expect(isWhale(w(0.3, null, "contract"))).toBe(false);
    for (const label of ["exchange", "pool", "burn", "locker", "token", "known"] as const)
      expect(isWhale(w(0.3, label))).toBe(false);
  });

  it("counts whales and adds their shares", () => {
    const list = whales([w(0.4, "pool"), w(0.1), w(0.05), w(0.02, "exchange"), w(0.005)]);
    expect(list.count).toBe(2);
    expect(list.share).toBeCloseTo(0.15, 9);
    expect(whales([w(0.005)])).toEqual({ count: 0, share: 0 });
  });
});
