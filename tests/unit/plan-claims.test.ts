import { describe, expect, it } from "vitest";
import { liveChains } from "@/config/chains";
import { LIMITS, PRODUCTS } from "@/lib/plans/plans";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import ptBR from "../../messages/pt-BR.json";
import ru from "../../messages/ru.json";
import tr from "../../messages/tr.json";
import vi from "../../messages/vi.json";
import zhCN from "../../messages/zh-CN.json";

/**
 * Tool pages say how much is free in plain text. These texts once kept old numbers after the limits changed
 * (found 2026-12-10), so every number they promise is compared with the real limits here, in every language.
 */
const languages = { en, es, "pt-BR": ptBR, "zh-CN": zhCN, ru, tr, vi };
const { visitor, free, pro } = LIMITS;

/** The whole numbers in a text, in order ("10.000", "10,000" and "10 000" are one number). */
const numbers = (text: string) =>
  [...text.matchAll(/\d+(?:[.,\s  ]\d{3})*/g)].map((m) => Number(m[0].replace(/\D/g, "")));
const sorted = (list: number[]) => [...list].sort((a, b) => a - b);

describe.each(Object.entries(languages))("free and Pro numbers on the tool pages: %s", (_, m) => {
  const t = m.tools;

  it("Portfolio: wallets", () => {
    expect(sorted(numbers(t.portfolio.features[0]!))).toEqual([
      visitor.portfolioWallets,
      free.portfolioWallets,
      pro.portfolioWallets,
    ]);
  });

  it("Watchlist: watched items", () => {
    expect(sorted(numbers(t.watchlist.features[1]!))).toEqual([free.watchItems, pro.watchItems]);
    expect(sorted(numbers(m.utilities.portfolio.watchNote))).toEqual([free.watchItems, pro.watchItems]);
  });

  it("Batch Balance Scanner: wallets and scans", () => {
    const said = numbers(t["batch-balance"].faq[3]!.a);
    for (const n of [
      visitor.serverScanWallets,
      visitor.serverScansPerDay,
      visitor.browserScanWallets,
      free.serverScanWallets,
      free.serverScansPerDay,
      pro.serverScanWallets,
    ])
      expect(said).toContain(n);
    expect(free.browserScanWallets).toBe(free.serverScanWallets); // The text says one number "either way".
  });

  it("Holder Snapshot: snapshots a day", () => {
    const said = numbers(t["holder-snapshot"].faq[1]!.a);
    expect(said).toContain(free.snapshotsPerDay);
    expect(said).toContain(pro.snapshotsPerDay);
    expect(visitor.snapshotsPerDay).toBe(0);
  });

  it("Wallet Statement: statements, days and rows", () => {
    const answer = t["wallet-statement"].faq.map((f) => f.a).find((a) => a.includes("31"))!;
    const said = numbers(answer);
    for (const n of [
      visitor.statementDays,
      visitor.statementRows,
      free.statementsPerDay,
      free.statementRows,
      pro.statementsPerDay,
    ])
      expect(said).toContain(n);
    expect(answer).toMatch(new RegExp(String(PRODUCTS.statement.cents / 100).replace(".", "[.,]")));
  });

  it("Pro card: wallets tracked and watched", () => {
    expect(sorted(numbers(m.pro.proFeatures[5]!))).toEqual([pro.portfolioWallets, pro.watchItems]);
  });

  it("Holder Snapshot and token discovery: the sign-in hints", () => {
    expect(numbers(m.utilities.holderSnapshot.needSignIn)).toEqual([free.snapshotsPerDay, pro.snapshotsPerDay]);
    expect(sorted(numbers(m.utilities["batch-balance"].extras.discover.needSignIn))).toEqual([
      free.discoveriesPerDay,
      free.discoverWallets,
      pro.discoverWallets,
    ]);
    expect(free.topHolders).toBe(50); // "The 50 largest are free."
    expect(numbers(t["holder-snapshot"].features[2]!)).toContain(visitor.topHolders);
  });

  it("Pro page: what is free", () => {
    const [checks, networks, , , tracked] = m.pro.freeFeatures.map(numbers);
    expect(visitor.extraChains).toBe(Infinity);
    expect(checks).toEqual([visitor.deepChecksPerDay, free.deepChecksPerDay]);
    expect(networks).toEqual([liveChains.length]);
    expect(free.extraChains).toBe(Infinity);
    expect(tracked).toEqual([free.portfolioWallets, free.watchItems]);
    expect(sorted(numbers(m.pro.faq[1]!.a))).toEqual(
      sorted([
        visitor.deepChecksPerDay,
        free.deepChecksPerDay,
        liveChains.length,
        visitor.activityRows,
        free.activityRows,
      ]),
    );
    expect(numbers(m.pro.seoDescription)).toContain(visitor.deepChecksPerDay);
  });
});
