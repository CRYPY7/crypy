import { beforeEach, describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { runForStatement, runInBackground } from "@/server/background";
import {
  alchemyLimitToday,
  alchemyUnits,
  budgetExhausted,
  historyShareUsedUp,
  providerLabel,
  recordHistoryUsage,
  providersFor,
  recordUsage,
  resetUsage,
  statementShareUsedUp,
  usageSnapshot,
} from "@/server/chains/evm/providers";

describe("provider rotation", () => {
  beforeEach(() => resetUsage());

  it("labels providers by host name only, never exposing keys in paths or queries", () => {
    expect(providerLabel("https://rpc.ankr.com/bsc/SECRETKEY")).toBe("ankr.com");
    expect(providerLabel("https://lb.drpc.org/ogrpc?network=bsc&dkey=SECRET")).toBe("drpc.org");
    expect(providerLabel("https://bsc-mainnet.core.chainstack.com/SECRET")).toBe("chainstack.com");
    expect(providerLabel("not a url")).toBe("custom");
  });

  it("always ends with the free public nodes", () => {
    const list = providersFor(getChain("bsc")!);
    expect(list.at(-1)?.kind).toBe("public");
    expect(list.filter((p) => p.kind === "public").length).toBeGreaterThan(0);
  });

  it("uses Alchemy's published compute-unit costs", () => {
    expect(alchemyUnits("eth_call")).toBe(26);
    expect(alchemyUnits("eth_getBalance")).toBe(20);
    expect(alchemyUnits("alchemy_getTokenBalances")).toBe(20);
    // Alchemy's table (2026-12-04): the Portfolio API's balances-by-wallet call costs 200, not the 1,000 once assumed.
    expect(alchemyUnits("portfolio_balancesByAddress")).toBe(200);
    expect(alchemyUnits("eth_simulateV1")).toBe(40);
    expect(alchemyUnits("eth_feeHistory")).toBe(10);
  });

  it("skips a provider once its daily budget is used, but never a public node", () => {
    const alchemy = { name: "alchemy", kind: "alchemy" as const, url: "https://x.invalid" };
    const extra = { name: "custom.example", kind: "extra" as const, url: "https://x.invalid" };
    const pub = { name: "public:publicnode.com", kind: "public" as const, url: "https://x.invalid" };
    // Defaults: a normal day of the monthly plan for Alchemy and 50,000 requests a day for an unknown extra provider.
    const calls = Math.ceil(alchemyLimitToday() / 26);
    for (let i = 0; i < calls; i++) recordUsage(alchemy, "eth_call");
    expect(budgetExhausted(alchemy)).toBe(true);
    for (let i = 0; i < 49_999; i++) recordUsage(extra, "eth_call");
    expect(budgetExhausted(extra)).toBe(false);
    recordUsage(extra, "eth_call");
    expect(budgetExhausted(extra)).toBe(true);
    for (let i = 0; i < 100_000; i++) recordUsage(pub, "eth_call");
    expect(budgetExhausted(pub)).toBe(false);
    expect(usageSnapshot().find((u) => u.provider === "alchemy")).toMatchObject({ requests: calls });
  });
});

describe("Alchemy budget tiers", () => {
  beforeEach(() => resetUsage());
  const alchemy = { name: "alchemy", kind: "alchemy" as const, url: "https://x.invalid" };
  // Spends eth_calls (26 units each) until the day's total reaches `units`.
  const spendTo = (units: number) => {
    let spent = usageSnapshot().find((u) => u.provider === "alchemy")?.units ?? 0;
    while (spent < units) {
      recordUsage(alchemy, "eth_call");
      spent += 26;
    }
  };

  it("ordinary reads stop using Alchemy at 30% of the day; Alchemy-only calls go on", () => {
    const day = alchemyLimitToday();
    spendTo(day * 0.3 - 30);
    expect(budgetExhausted(alchemy, true)).toBe(false);
    spendTo(day * 0.3);
    expect(budgetExhausted(alchemy, true)).toBe(true);
    expect(budgetExhausted(alchemy)).toBe(false);
  });

  it("background work stops at 50%; visitors keep the rest", () => {
    const day = alchemyLimitToday();
    spendTo(day * 0.5);
    expect(budgetExhausted(alchemy)).toBe(false);
    expect(runInBackground(() => budgetExhausted(alchemy))).toBe(true);
    spendTo(day);
    expect(budgetExhausted(alchemy)).toBe(true);
  });

  it("keeps a part of the day for wallet statements, however busy the rest of the site is", () => {
    const day = alchemyLimitToday();
    spendTo(day * 0.9);
    expect(budgetExhausted(alchemy)).toBe(true);
    expect(runForStatement(() => budgetExhausted(alchemy))).toBe(false);
    expect(statementShareUsedUp()).toBe(false);
    spendTo(day);
    expect(runForStatement(() => budgetExhausted(alchemy))).toBe(true);
  });

  it("counts units by method and the part spent by background work", async () => {
    recordUsage(alchemy, "alchemy_getTokenBalances");
    runInBackground(() => recordUsage(alchemy, "alchemy_getAssetTransfers"));
    // Background is kept across awaits inside the task.
    await runInBackground(async () => {
      await new Promise((r) => setTimeout(r, 1));
      recordUsage(alchemy, "alchemy_getAssetTransfers");
    });
    const row = usageSnapshot().find((u) => u.provider === "alchemy")!;
    expect(row.units).toBe(20 + 2 * alchemyUnits("alchemy_getAssetTransfers"));
    expect(row.alchemy?.backgroundUnits).toBe(2 * alchemyUnits("alchemy_getAssetTransfers"));
    expect(row.alchemy?.methods[0]).toEqual({
      method: "alchemy_getAssetTransfers",
      units: 2 * alchemyUnits("alchemy_getAssetTransfers"),
    });
    expect(row.alchemy).toMatchObject({
      ordinaryLimit: Math.round(alchemyLimitToday() * 0.3),
      backgroundLimit: Math.round(alchemyLimitToday() * 0.5),
    });
  });

  it("wallet activity lists stop using Alchemy at 30% of the day (site health 2026-12-09)", () => {
    resetUsage();
    const calls = Math.ceil((alchemyLimitToday() * 0.3) / alchemyUnits("alchemy_getAssetTransfers"));
    for (let i = 0; i < calls - 1; i++) recordHistoryUsage("alchemy_getAssetTransfers");
    expect(historyShareUsedUp()).toBe(false);
    recordHistoryUsage("alchemy_getAssetTransfers");
    expect(historyShareUsedUp()).toBe(true);
    const rows = usageSnapshot();
    // Shown inside Alchemy's line, never as a provider of its own.
    expect(rows.some((r) => r.provider === "alchemy:history")).toBe(false);
  });
});

describe("unreachable providers", () => {
  it("only connection problems count, never a node's answer", async () => {
    const { isUnreachable } = await import("@/server/chains/evm/providers");
    const named = (name: string, extra: Record<string, unknown> = {}) =>
      Object.assign(new Error("x"), { name, ...extra });
    expect(isUnreachable(named("TimeoutError"))).toBe(true);
    expect(isUnreachable(named("HttpRequestError"))).toBe(true);
    expect(isUnreachable(named("HttpRequestError", { status: 503 }))).toBe(true);
    expect(isUnreachable(named("HttpRequestError", { status: 429 }))).toBe(true);
    expect(isUnreachable(named("HttpRequestError", { status: 400 }))).toBe(false);
    expect(isUnreachable(named("ContractFunctionRevertedError"))).toBe(false);
    expect(isUnreachable(named("RpcRequestError"))).toBe(false);
  });

  it("a provider that timed out is skipped for a while, then tried again", async () => {
    const { COOL_DOWN_MS, isCoolingDown, meteredHttp, resetCoolDown } = await import("@/server/chains/evm/providers");
    resetCoolDown();
    const provider = { name: "test", kind: "extra" as const, url: "http://127.0.0.1:9/never" };
    const transport = meteredHttp(provider, 200)({ chain: undefined, retryCount: 0 });
    await expect(transport.request({ method: "eth_blockNumber" })).rejects.toThrow();
    expect(isCoolingDown(provider)).toBe(true);
    await expect(transport.request({ method: "eth_blockNumber" })).rejects.toThrow(/skipped for a moment/);
    expect(isCoolingDown(provider, Date.now() + COOL_DOWN_MS + 1)).toBe(false);
    resetCoolDown();
  });
});

describe("speed ranking", () => {
  const alchemy = { name: "alchemy", kind: "alchemy" as const, url: "https://alchemy.test" };
  const extra = { name: "extra", kind: "extra" as const, url: "https://extra.test" };
  const pub = { name: "public", kind: "public" as const, url: "https://public.test" };

  it("asks the cheapest first: public nodes, then keyed free plans, then Alchemy (U5)", async () => {
    const { rankProviders, resetSpeeds, resetCoolDown, resetUsage } = await import("@/server/chains/evm/providers");
    resetSpeeds();
    resetCoolDown();
    resetUsage();
    expect(rankProviders([alchemy, extra, pub]).map((p) => p.name)).toEqual(["public", "extra", "alchemy"]);
  });

  it("puts the fastest measured provider of a tier first and forgets old measurements", async () => {
    const { rankProviders, recordLatency, resetSpeeds, resetUsage } = await import("@/server/chains/evm/providers");
    resetSpeeds();
    resetUsage();
    const pub2 = { name: "public2", kind: "public" as const, url: "https://public2.test" };
    const now = 1_000_000;
    recordLatency(pub, 2_500, now);
    recordLatency(pub2, 300, now);
    expect(rankProviders([alchemy, extra, pub, pub2], now).map((p) => p.name)).toEqual([
      "public2",
      "public",
      "extra",
      "alchemy",
    ]);
    // Ten minutes later the slow measurement is forgotten: both back to their starting estimate (450 ms).
    expect(rankProviders([pub2, pub], now + 11 * 60_000).map((p) => p.name)).toEqual(["public2", "public"]);
    resetSpeeds();
  });

  it("hedges to a provider with a quota only after a long silence (U6)", async () => {
    const { hedgeDelayBefore, METERED_HEDGE_MS, resetSpeeds } = await import("@/server/chains/evm/providers");
    resetSpeeds();
    expect(hedgeDelayBefore(pub, pub)).toBeLessThan(METERED_HEDGE_MS);
    expect(hedgeDelayBefore(pub, extra)).toBe(METERED_HEDGE_MS);
    expect(hedgeDelayBefore(pub, alchemy)).toBe(METERED_HEDGE_MS);
  });

  it("averages measurements so one slow answer doesn't flip the order", async () => {
    const { expectedLatency, recordLatency, resetSpeeds } = await import("@/server/chains/evm/providers");
    resetSpeeds();
    recordLatency(pub, 400, 1);
    recordLatency(pub, 2_000, 2);
    expect(expectedLatency(pub, 3)).toBe(880);
    resetSpeeds();
  });
});
