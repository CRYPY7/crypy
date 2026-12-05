/** F-064 new tokens minted: parsing Alchemy's answer, launch and recent mints, the Watchlist supply alert. */
import { describe, expect, it } from "vitest";
import { mintAlert } from "@/lib/alerts/build";
import { type Mint, shareOfSupply, summarizeMints, supplyIncrease } from "@/lib/security/mints";
import { mintOn, tokenDefaults, tokenRulesSchema } from "@/lib/watchlist/rules";
import { parseMintTransfer } from "@/server/chains/evm/mints";

const TOKEN = "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82";
const TO = "0x1111111111111111111111111111111111111111";
const HASH = `0x${"ab".repeat(32)}`;
const DAY = 86_400;

const raw = (over: Record<string, unknown> = {}) => ({
  hash: HASH,
  blockNum: "0x10",
  from: "0x0000000000000000000000000000000000000000",
  to: TO,
  rawContract: { address: TOKEN.toLowerCase(), value: "0x0de0b6b3a7640000" },
  metadata: { blockTimestamp: "2026-12-01T00:00:00.000Z" },
  ...over,
});

describe("parseMintTransfer", () => {
  it("reads a mint and refuses anything else", () => {
    expect(parseMintTransfer(raw(), TOKEN)).toEqual({
      block: 16,
      time: Date.parse("2026-12-01T00:00:00.000Z") / 1000,
      to: TO,
      amount: "1000000000000000000",
      tx: HASH,
    });
    expect(parseMintTransfer(raw({ from: TO }), TOKEN)).toBeNull();
    expect(parseMintTransfer(raw({ rawContract: { address: TO, value: "0x1" } }), TOKEN)).toBeNull();
    expect(parseMintTransfer(raw({ hash: "0x12" }), TOKEN)).toBeNull();
    expect(parseMintTransfer(raw({ rawContract: { address: TOKEN, value: "12" } }), TOKEN)).toBeNull();
    expect(parseMintTransfer(raw({ metadata: {} }), TOKEN)?.time).toBeNull();
    expect(parseMintTransfer(null, TOKEN)).toBeNull();
  });
});

describe("summarizeMints", () => {
  const mint = (time: number, amount: string, block = time): Mint => ({ block, time, to: TO, amount, tx: HASH });
  const launch = 1_000_000;
  const now = launch + 400 * DAY;
  const mints = [
    mint(now - 2 * DAY, "50"),
    mint(launch + 100 * DAY, "30"),
    mint(launch + 60, "5"),
    mint(launch, "1000"),
  ];

  it("splits the launch from later mints and finds recent ones", () => {
    const s = summarizeMints({ mints, coverage: "full" }, now);
    expect(s.launchTime).toBe(launch);
    expect(s.afterLaunch).toHaveLength(2);
    expect(s.afterLaunchTotal).toBe(80n);
    expect(s.recent).toHaveLength(1);
    expect(s.recentTotal).toBe(50n);
  });

  it("without the oldest mint there's no launch, but recent mints still show", () => {
    const s = summarizeMints({ mints: mints.slice(0, 2), coverage: "more" }, now);
    expect(s.launchTime).toBeNull();
    expect(s.afterLaunch).toEqual([]);
    expect(s.recentTotal).toBe(50n);
  });

  it("a launch in the last 30 days isn't a 'new' mint", () => {
    const s = summarizeMints({ mints: [mint(now - DAY, "1000")], coverage: "full" }, now);
    expect(s.recent).toEqual([]);
  });

  it("shares and supply increases", () => {
    expect(shareOfSupply(25n, "100")).toBe(0.25);
    expect(shareOfSupply(1n, "0")).toBeNull();
    expect(shareOfSupply(1n, "x")).toBeNull();
    expect(supplyIncrease("100", "150")).toBe(50n);
    expect(supplyIncrease("150", "100")).toBeNull();
    expect(supplyIncrease(undefined, "100")).toBeNull();
  });
});

describe("Watchlist new-mint alert", () => {
  it("is on for new items, off for items saved before it existed", () => {
    expect(mintOn(tokenDefaults)).toBe(true);
    const old = tokenRulesSchema.parse({ security: { on: true }, liquidity: { on: true } });
    expect(mintOn(old)).toBe(false);
  });

  it("says how much was minted, linking only to CRYPY's token page", () => {
    const alert = mintAlert(
      { itemId: "i1", userId: "u1", label: "", chain: "bsc", address: TOKEN },
      { key: "bsc", name: "BNB Chain", nativeSymbol: "BNB" },
      { symbol: "CAKE", decimals: 18 },
      10n ** 18n,
      11n * 10n ** 18n,
    );
    expect(alert).toMatchObject({ kind: "mint", severity: "warn", title: "CAKE: 1 CAKE new tokens minted" });
    expect(alert.details.lines[0]).toBe("Supply grew by 1 CAKE (+10%)");
    expect(alert.details.path).toBe(`/token/bsc/${TOKEN}`);
    expect(alert.dedupeKey).toBe(`mint:i1:${11n * 10n ** 18n}`);
  });
});
