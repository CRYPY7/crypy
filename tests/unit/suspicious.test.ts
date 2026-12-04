import { describe, expect, it } from "vitest";
import { hideableSuspicion, rateTransfers } from "@/lib/activity/evaluate";
import { imitatedSymbol, looksAlike, normalizeSymbol } from "@/lib/activity/suspicious";
import type { Transfer } from "@/lib/activity/types";
import {
  type PeerMemory,
  type PricedMovement,
  type WatchTarget,
  poisoningAlerts,
  rememberPeers,
} from "@/lib/alerts/build";
import type { TxDetails } from "@/lib/chains/types";
import { mergeFeeds } from "@/lib/portfolio/activity";
import { suspiciousTx } from "@/lib/tx/suspicious";
import { ownWalletDefaults, poisoningOn, watchOnlyDefaults } from "@/lib/watchlist/rules";

/** F-051 suspicious transfer warnings: detection rules and their edge cases. */
const ME = "0x4b2e000000000000000000000000000000091c7a";
const FRIEND = "0x1111222233334444555566667777888899990000";
const FAKE_FRIEND = "0x1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa0000";
const FAKE_ME = "0x4B2E99999999999999999999999999999FF91C7A"; // upper case on purpose
const STRANGER = "0x5555555555555555555555555555555555555555";
const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";
const FAKE_TOKEN = "0x00000000000000000000000000000000000000f1";
const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

const tr = (over: Partial<Transfer>): Transfer => ({
  id: Math.random().toString(36),
  chain: "bsc",
  hash: H(9),
  block: 10,
  time: 1_790_000_000,
  direction: "in",
  kind: "token",
  internal: false,
  from: STRANGER,
  to: ME,
  asset: { address: USDT_BSC, symbol: "USDT", decimals: 18, tokenId: null },
  amount: "5000000000000000000",
  valueNowUsd: 5,
  ...over,
});
const pay = (to: string, over: Partial<Transfer> = {}) =>
  tr({ direction: "out", from: ME, to, hash: H(1), block: 1, ...over });
const kinds = (list: Transfer[], options = {}) =>
  rateTransfers(ME, list, new Set(), options).map((t) => t.suspicion?.kind ?? null);

describe("look-alike addresses", () => {
  it("same first and last four hex characters, case ignored, different address only", () => {
    expect(looksAlike(FAKE_ME, ME)).toBe(true);
    expect(looksAlike(ME.toUpperCase().replace("0X", "0x"), ME)).toBe(false); // the same address in other case
    expect(looksAlike(FRIEND, ME)).toBe(false);
    expect(looksAlike("not an address", ME)).toBe(false);
  });

  it("flags zero and dust transfers from look-alikes of the wallet and of real contacts", () => {
    const rated = rateTransfers(ME, [
      pay(FRIEND),
      tr({ from: FAKE_ME, amount: "0", hash: H(2) }),
      tr({ from: FAKE_FRIEND, amount: "1", valueNowUsd: 0.000001, hash: H(3) }),
    ]);
    expect(rated.map((t) => t.suspicion?.kind ?? null)).toEqual([null, "lookalike", "lookalike"]);
    expect(rated[1]!.suspicion).toMatchObject({ imitates: ME, source: "own", attempt: true });
    expect(rated[2]!.suspicion).toMatchObject({ imitates: FRIEND, source: "history" });
    expect(rated[2]!.poisoning).toBe(FRIEND);
  });

  it("third-party transferFrom of 0 tokens out of the wallet to a look-alike of a contact", () => {
    expect(kinds([pay(FRIEND), pay(FAKE_FRIEND, { amount: "0", hash: H(2), block: 5 })])).toEqual([null, "lookalike"]);
  });

  it("a real payment to the poisoning address afterwards is the most serious case and is never hidden", () => {
    const rated = rateTransfers(ME, [
      pay(FRIEND),
      tr({ from: FAKE_FRIEND, amount: "0", hash: H(2), block: 5 }),
      pay(FAKE_FRIEND, { hash: H(3), block: 9, valueNowUsd: 900 }),
    ]);
    expect(rated.map((t) => t.suspicion?.kind ?? null)).toEqual([null, "lookalike", "sent-to-lookalike"]);
    expect(rated[2]!.suspicion).toMatchObject({ imitates: FRIEND, attempt: false });
    expect(rated.map(hideableSuspicion)).toEqual([false, true, false]);
  });

  it("a payment to a newer address that imitates an older contact; the older one stays clean", () => {
    expect(kinds([pay(FRIEND), pay(FAKE_FRIEND, { hash: H(3), block: 9 })])).toEqual([null, "sent-to-lookalike"]);
  });

  it("address book entries count, and a saved address itself is never a look-alike", () => {
    const rated = rateTransfers(ME, [tr({ from: FAKE_FRIEND, amount: "0" })], new Set(), { book: [FRIEND] });
    expect(rated[0]!.suspicion).toMatchObject({ kind: "lookalike", source: "book", imitates: FRIEND });
    expect(kinds([pay(FRIEND)], { book: [FRIEND, FAKE_FRIEND] })).toEqual([null]);
  });

  it("moves between the person's own wallets are never suspicious, look-alikes of them are", () => {
    const savings = "0x2222000000000000000000000000000000003333";
    const fakeSavings = "0x2222ffffffffffffffffffffffffffffffff3333";
    expect(
      kinds([pay(savings, { amount: "0" }), tr({ from: fakeSavings, amount: "0", hash: H(4) })], {
        ownWallets: [savings],
      }),
    ).toEqual([null, "lookalike"]);
  });
});

describe("zero-value and dust", () => {
  it("a zero-value token transfer outside any real operation is flagged", () => {
    expect(kinds([tr({ amount: "0" }), pay(STRANGER, { amount: "0", hash: H(5) })])).toEqual([
      "zero-value",
      "zero-value",
    ]);
  });

  it("legit zero-value parts: inside a transaction that really moved value, or with a known contract", () => {
    const router = "0x10ED43C718714eb63d5aA57B78B54704E256024E"; // PancakeSwap router (CRYPY's known list)
    expect(
      kinds([
        pay(STRANGER, { hash: H(6) }),
        tr({ amount: "0", hash: H(6) }),
        tr({ amount: "0", from: router, hash: H(7) }),
        tr({ kind: "coin", amount: "0", asset: { address: null, symbol: "BNB", decimals: 18, tokenId: null } }),
      ]),
    ).toEqual([null, null, null, null]);
  });

  it("dust from an unknown sender, but not from a real contact or inside a real operation", () => {
    const dust = { amount: "1000", valueNowUsd: 0.000_01 };
    expect(
      kinds([
        tr({ ...dust, hash: H(2) }),
        pay(FRIEND),
        tr({ ...dust, from: FRIEND, hash: H(3) }),
        tr({ ...dust, from: "0x6666666666666666666666666666666666666666", hash: H(1) }),
      ]),
    ).toEqual(["dust", null, null, null]);
  });

  it("an unpriced token with an amount is neither dust nor zero-value", () => {
    expect(kinds([tr({ valueNowUsd: null })])).toEqual([null]);
  });
});

describe("fake tokens", () => {
  it("normalizes look-alike symbols", () => {
    expect(normalizeSymbol("UЅDТ")).toBe("USDT"); // Cyrillic S and T
    expect(normalizeSymbol("U$DT 🎁")).toBe("USDT");
    expect(normalizeSymbol("usd₮")).toBe("USDT");
  });

  it("a well-known symbol from a contract that isn't the real one on that network", () => {
    expect(imitatedSymbol("bsc", FAKE_TOKEN, "USDT")).toBe("USDT");
    expect(imitatedSymbol("bsc", USDT_BSC.toUpperCase().replace("0X", "0x"), "USDT")).toBeNull();
    expect(imitatedSymbol("ethereum", FAKE_TOKEN, "ETH")).toBe("ETH"); // the coin has no contract
    expect(imitatedSymbol("bsc", FAKE_TOKEN, "MYTOKEN")).toBeNull();
    // A symbol CRYPY has no real contract for on this network is never called fake.
    expect(imitatedSymbol("linea", FAKE_TOKEN, "CAKE")).toBeNull();
  });

  it("an incoming fake token is flagged; from a look-alike it is poisoning", () => {
    const fake = { address: FAKE_TOKEN, symbol: "USDТ", decimals: 6, tokenId: null };
    const rated = rateTransfers(ME, [
      pay(FRIEND),
      tr({ asset: fake, valueNowUsd: null, hash: H(2) }),
      tr({ asset: fake, valueNowUsd: null, from: FAKE_FRIEND, hash: H(3) }),
    ]);
    expect(rated.map((t) => t.suspicion?.kind ?? null)).toEqual([null, "fake-token", "lookalike"]);
    expect(rated[1]!.suspicion!.copies).toBe("USDT");
    expect(rated[2]!.suspicion!.copies).toBe("USDT");
  });
});

describe("portfolio feed", () => {
  it("look-alikes of any portfolio wallet are flagged; moves between them are not", () => {
    const second = "0x2222000000000000000000000000000000003333";
    const merged = mergeFeeds([
      { address: ME, transfers: [pay(second, { amount: "0" })], chains: [], hiddenTokens: [] },
      {
        address: second,
        transfers: [tr({ to: second, from: "0x2222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb3333", amount: "0", hash: H(8) })],
        chains: [],
        hiddenTokens: [],
      },
    ]);
    expect(merged.items.map((t) => t.suspicion?.kind ?? null).sort()).toEqual(["lookalike", null]);
  });
});

describe("transaction page", () => {
  const base = {
    chain: "bsc" as const,
    from: STRANGER,
    to: "0x7777777777777777777777777777777777777777",
    value: "0",
    tokens: {
      [USDT_BSC.toLowerCase()]: { address: USDT_BSC, name: "Tether USD", symbol: "USDT", decimals: 18 },
      [FAKE_TOKEN]: { address: FAKE_TOKEN, name: "Tether", symbol: "USDT", decimals: 6 },
    },
    prices: { [USDT_BSC.toLowerCase()]: 1 },
  };
  const t = (over: Partial<TxDetails["transfers"][number]>) => ({
    standard: "erc20" as const,
    token: USDT_BSC,
    from: ME,
    to: FAKE_FRIEND,
    amount: "0",
    logIndex: 0,
    ...over,
  });

  it("zero-value transferFrom out of someone else's wallet", () => {
    expect(suspiciousTx({ ...base, transfers: [t({})] })).toEqual([{ kind: "zero-value", count: 1, thirdParty: true }]);
    expect(suspiciousTx({ ...base, transfers: [t({ from: STRANGER })] })).toEqual([
      { kind: "zero-value", count: 1, thirdParty: false },
    ]);
  });

  it("a real transfer with a zero part, and plain transfers, raise nothing", () => {
    expect(suspiciousTx({ ...base, transfers: [t({}), t({ from: STRANGER, amount: "5000000000000000000" })] })).toEqual(
      [],
    );
    expect(
      suspiciousTx({ ...base, transfers: [t({ from: STRANGER, to: FRIEND, amount: "1" + "0".repeat(18) })] }),
    ).toEqual([]);
  });

  it("dust batches, fake tokens and look-alike pairs", () => {
    const dust = [0, 1, 2].map((i) =>
      t({ from: STRANGER, to: `0x${String(i + 1).repeat(40)}`, amount: "1000", logIndex: i }),
    );
    expect(suspiciousTx({ ...base, transfers: dust })).toEqual([{ kind: "dust-batch", recipients: 3 }]);
    const found = suspiciousTx({
      ...base,
      from: FAKE_FRIEND,
      transfers: [t({ token: FAKE_TOKEN, from: FAKE_FRIEND, to: FRIEND, amount: "1000000" })],
    });
    expect(found).toEqual([
      { kind: "fake-token", token: FAKE_TOKEN, symbol: "USDT", copies: "USDT" },
      { kind: "lookalike", a: FAKE_FRIEND, b: FRIEND },
    ]);
  });
});

describe("Telegram poisoning alerts", () => {
  const chain = { key: "bsc", name: "BNB Chain", nativeSymbol: "BNB" };
  const me = ME.toLowerCase();
  const target = (rules = ownWalletDefaults): WatchTarget => ({
    itemId: "i1",
    userId: "u1",
    label: "Main",
    address: me,
    rules,
  });
  const m = (over: Partial<PricedMovement>): PricedMovement => ({
    txHash: H(2),
    standard: "erc20",
    from: FAKE_FRIEND,
    to: me,
    amount: 0n,
    decimals: 18,
    symbol: "USDT",
    usd: 0,
    txFrom: FAKE_FRIEND,
    token: USDT_BSC.toLowerCase(),
    ...over,
  });
  const NOW = Date.UTC(2026, 11, 4, 12);

  it("defaults: on for own wallets, off for others; items saved before follow their approvals choice", () => {
    expect(poisoningOn(ownWalletDefaults)).toBe(true);
    expect(poisoningOn(watchOnlyDefaults)).toBe(false);
    const legacy = { ...ownWalletDefaults, poisoning: undefined };
    expect(poisoningOn(legacy)).toBe(true);
    expect(poisoningOn({ ...legacy, approvals: { on: false } })).toBe(false);
  });

  it("a look-alike of a remembered contact sends 0 tokens: one alert, deduplicated per wallet, network and day", () => {
    const memory: PeerMemory = new Map();
    const real = m({ txHash: H(1), from: me, to: FRIEND, amount: 10n ** 20n, usd: 100, txFrom: me });
    rememberPeers(memory, "bsc", [real], new Set([me]), NOW);
    const targets = new Map([[me, [target()]]]);
    const drafts = poisoningAlerts(chain, [real, m({})], targets, memory, NOW);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ kind: "poisoning", dedupeKey: "poison:bsc:2026-12-04:i1" });
    expect(drafts[0]!.details.lines[0]).toContain("looks like 0x1111222233…8899990000");
    // Off: nothing. Someone else's wallet with default rules: nothing.
    expect(
      poisoningAlerts(
        chain,
        [m({})],
        new Map([[me, [target({ ...ownWalletDefaults, poisoning: { on: false } })]]]),
        memory,
        NOW,
      ),
    ).toEqual([]);
    expect(poisoningAlerts(chain, [m({})], new Map([[me, [target(watchOnlyDefaults)]]]), memory, NOW)).toEqual([]);
  });

  it("zero-value out of the wallet sent by someone else alerts; sent by the wallet itself doesn't", () => {
    const targets = new Map([[me, [target()]]]);
    const out = m({ from: me, to: STRANGER, txFrom: STRANGER });
    expect(poisoningAlerts(chain, [out], targets, new Map(), NOW)).toHaveLength(1);
    expect(poisoningAlerts(chain, [{ ...out, txFrom: me }], targets, new Map(), NOW)).toEqual([]);
  });

  it("legit: a zero part of a real operation, and moves to the person's other watched wallet", () => {
    const targets = new Map([
      [me, [target()]],
      [FRIEND, [{ ...target(), itemId: "i2", address: FRIEND }]],
    ]);
    const realPart = m({ txHash: H(5), from: STRANGER, amount: 10n ** 19n, usd: 10 });
    expect(poisoningAlerts(chain, [realPart, m({ txHash: H(5) })], targets, new Map(), NOW)).toEqual([]);
    expect(poisoningAlerts(chain, [m({ from: FRIEND })], targets, new Map(), NOW)).toEqual([]);
  });

  it("a fake copy of a well-known token received alerts", () => {
    const fake = m({ from: STRANGER, token: FAKE_TOKEN, amount: 5n * 10n ** 18n, usd: null, symbol: "USDT" });
    const drafts = poisoningAlerts(chain, [fake], new Map([[me, [target()]]]), new Map(), NOW);
    expect(drafts[0]!.details.lines[0]).toContain("fake USDT");
  });
});
