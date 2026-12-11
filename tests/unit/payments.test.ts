import { eq } from "drizzle-orm";
import { decodeFunctionData, erc20Abi, getAddress } from "viem";
import { afterAll, describe, expect, it } from "vitest";
import { TREASURY_ADDRESS, payOption, payOptions } from "@/config/payments";
import { centsOf, creditFor, extendPlan, nativeAmount, stableAmount } from "@/lib/plans/payment-math";
import { LIMITS, PRODUCTS, nextUtcMidnight, scanCost, tierOf } from "@/lib/plans/plans";
import { buildPayment } from "@/wallets/evm/payment";

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const { payments, users } = await import("@/server/db/schema");
const access = await import("@/server/plans/access");
const credits = await import("@/server/plans/credits");
const svc = await import("@/server/payments/service");
const usage = await import("@/server/plans/usage");
const { reminderDue, reminderMessage, runProReminders } = await import("@/server/plans/reminders");
const { earnedCents } = await import("@/server/payments/admin");

const PAYER = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";
const DAY = 86_400_000;

async function newUser(set: Partial<typeof users.$inferInsert> = {}) {
  const db = await getDb();
  const [user] = await db.insert(users).values(set).returning();
  return { db, userId: user!.id };
}

afterAll(() => resetDb());

describe("plans", () => {
  it("Pro only while it lasts", () => {
    const now = new Date("2026-12-03T00:00:00Z");
    expect(tierOf(null, now)).toBe("visitor");
    expect(tierOf({ plan: "free", planUntil: null }, now)).toBe("free");
    expect(tierOf({ plan: "pro", planUntil: new Date(now.getTime() + 1000) }, now)).toBe("pro");
    expect(tierOf({ plan: "pro", planUntil: new Date(now.getTime() - 1000) }, now)).toBe("free");
    expect(tierOf({ plan: "pro", planUntil: null }, now)).toBe("free");
  });

  it("limits only grow from visitor to free to Pro", () => {
    // Views are ordered from least to most; numbers and true/false compare as they are.
    // watchEveryMinutes: fewer minutes is more.
    const rank = (key: string, v: unknown) =>
      typeof v === "string"
        ? ["warnings", "price", "findings", "liquidity", "full"].indexOf(v)
        : key === "watchEveryMinutes"
          ? -Number(v)
          : Number(v);
    for (const key of Object.keys(LIMITS.visitor) as (keyof typeof LIMITS.visitor)[]) {
      expect(rank(key, LIMITS.free[key]), key).toBeGreaterThanOrEqual(rank(key, LIMITS.visitor[key]));
      expect(rank(key, LIMITS.pro[key]), key).toBeGreaterThanOrEqual(rank(key, LIMITS.free[key]));
    }
    // Owner decision 2026-12-11: generous free limits while the site grows.
    expect(LIMITS.visitor.deepChecksPerDay).toBe(15);
    expect(LIMITS.free.deepChecksPerDay).toBe(40);
    expect(LIMITS.visitor.serverScanWallets).toBe(50);
    expect(LIMITS.free.watchItems).toBe(5);
    expect(LIMITS.free.activityRows).toBe(50);
    expect(LIMITS.visitor.tokenView).toBe("findings");
    expect(LIMITS.pro.extraChains).toBe(Infinity);
    expect(LIMITS.pro.serverScanWallets).toBe(10_000);
  });
});

describe("payment math", () => {
  it("stablecoin amounts are exact", () => {
    expect(stableAmount(600, 6)).toBe(6_000_000n);
    expect(stableAmount(4900, 18)).toBe(49n * 10n ** 18n);
    expect(() => stableAmount(0, 6)).toThrow();
  });

  it("coin amounts never fall below the price and are tidy", () => {
    const raw = nativeAmount(600, 3123.45, 18);
    expect(raw.toString().replace(/0+$/, "").length).toBeLessThanOrEqual(6);
    expect(centsOf(raw, 18, false, 3123.45)).toBeGreaterThanOrEqual(600);
    expect(centsOf(raw, 18, false, 3123.45)).toBeLessThan(602);
    expect(() => nativeAmount(600, 0, 18)).toThrow();
    expect(() => nativeAmount(600, Number.NaN, 18)).toThrow();
  });

  it("full credit when on time and enough; otherwise by value, never more", () => {
    const year = PRODUCTS["pro-year"];
    const quoted = stableAmount(year.cents, 6);
    expect(creditFor(year, quoted, quoted, { stable: true, onTime: true, receivedCents: 4900 })).toEqual({
      days: 365,
      scans: 0,
      statements: 0,
      full: true,
    });
    // Half the price: half the days.
    expect(creditFor(year, quoted, quoted / 2n, { stable: true, onTime: true, receivedCents: 2450 })).toEqual({
      days: 182,
      scans: 0,
      statements: 0,
      full: false,
    });
    // Late, even if in full: by value.
    expect(creditFor(year, quoted, quoted, { stable: true, onTime: false, receivedCents: 4900 }).full).toBe(false);
    // Overpaying never gives more than the product.
    expect(creditFor(year, quoted, quoted * 3n, { stable: true, onTime: false, receivedCents: 14_700 }).days).toBe(365);
    // Coins: up to 2% short still counts in full.
    const coin = 10n ** 18n;
    expect(creditFor(year, coin, (coin * 985n) / 1000n, { stable: false, onTime: true, receivedCents: 0 }).full).toBe(
      true,
    );
    expect(creditFor(year, coin, (coin * 97n) / 100n, { stable: false, onTime: true, receivedCents: 4753 }).full).toBe(
      false,
    );
  });

  it("a single statement: given in full, by value when short, and never two", () => {
    const one = PRODUCTS.statement;
    const quoted = stableAmount(one.cents, 6);
    const pay = (raw: bigint, onTime: boolean, receivedCents: number) =>
      creditFor(one, quoted, raw, { stable: true, onTime, receivedCents });
    expect(pay(quoted, true, 299)).toEqual({ days: 0, scans: 0, statements: 1, full: true });
    expect(pay(quoted * 3n, false, 897).statements).toBe(1);
    const short = pay(quoted / 2n, true, 149);
    expect(short).toMatchObject({ statements: 0, days: 0, full: false });
    expect(short.scans).toBeGreaterThan(0);
  });

  it("Pro time adds to what is left", () => {
    const now = new Date("2026-12-03T00:00:00Z");
    expect(extendPlan(null, 30, now).getTime()).toBe(now.getTime() + 30 * DAY);
    expect(extendPlan(new Date(now.getTime() + 10 * DAY), 30, now).getTime()).toBe(now.getTime() + 40 * DAY);
    expect(extendPlan(new Date(now.getTime() - 10 * DAY), 30, now).getTime()).toBe(now.getTime() + 30 * DAY);
  });
});

describe("the payment a wallet is asked to make", () => {
  const usdt = payOption("bsc", "usdt")!;

  it("goes to the treasury, in the configured coin, for the quoted amount", () => {
    const native = buildPayment({
      id: "1",
      chain: "ethereum",
      coin: "native",
      token: null,
      to: TREASURY_ADDRESS.toLowerCase(),
      payer: PAYER,
      amountRaw: "1000",
    });
    expect(native).toEqual({ chainId: 1, to: getAddress(TREASURY_ADDRESS), value: 1000n });

    const token = buildPayment({
      id: "2",
      chain: "bsc",
      coin: "usdt",
      token: usdt.token!.toLowerCase(),
      to: TREASURY_ADDRESS,
      payer: PAYER,
      amountRaw: "6000000000000000000",
    });
    expect(token.to).toBe(getAddress(usdt.token!));
    expect(token.value).toBe(0n);
    const call = decodeFunctionData({ abi: erc20Abi, data: token.data! });
    expect(call.functionName).toBe("transfer");
    expect(call.args).toEqual([getAddress(TREASURY_ADDRESS), 6_000_000_000_000_000_000n]);
  });

  it("refuses another receiver, another token, or a strange amount", () => {
    const base = { id: "1", chain: "bsc", coin: "usdt", token: usdt.token, to: TREASURY_ADDRESS, payer: PAYER };
    expect(() => buildPayment({ ...base, to: PAYER, amountRaw: "1" })).toThrow(/treasury/);
    expect(() => buildPayment({ ...base, token: PAYER, amountRaw: "1" })).toThrow(/token/);
    expect(() => buildPayment({ ...base, amountRaw: "0" })).toThrow(/amount/);
    expect(() => buildPayment({ ...base, amountRaw: "-5" })).toThrow(/amount/);
    expect(() => buildPayment({ ...base, chain: "solana", amountRaw: "1" })).toThrow();
  });

  it("is offered on the eight networks, in the coin and USDT/USDC", () => {
    expect(new Set(payOptions.map((o) => o.chain))).toEqual(
      new Set(["ethereum", "bsc", "base", "arbitrum", "polygon", "optimism", "avalanche", "linea"]),
    );
    expect(payOptions.filter((o) => o.coin === "native")).toHaveLength(8);
    expect(payOptions.filter((o) => o.stable)).toHaveLength(16);
    for (const o of payOptions) expect(o.stable).toBe(o.coin !== "native");
  });
});

describe("daily uses and scan credits", () => {
  it("takes uses up to the limit, one day at a time", async () => {
    const { db } = await newUser();
    const now = new Date("2026-12-03T10:00:00Z");
    const subject = access.visitorSubject("1.2.3.4", now);
    expect(subject).not.toContain("1.2.3.4");
    expect(access.visitorSubject("1.2.3.4", new Date("2026-12-04T10:00:00Z"))).not.toBe(subject);
    for (let i = 0; i < 3; i++) expect(await access.takeUse(subject, "server-scan", 3, { db, now })).toBe(true);
    expect(await access.takeUse(subject, "server-scan", 3, { db, now })).toBe(false);
    expect(await access.usedToday(subject, "server-scan", { db, now })).toBe(3);
    await access.returnUse(subject, "server-scan", { db, now });
    expect(await access.takeUse(subject, "server-scan", 3, { db, now })).toBe(true);
    // A new day starts again; no uses at all for a limit of 0.
    expect(await access.takeUse(subject, "server-scan", 3, { db, now: new Date("2026-12-04T00:00:01Z") })).toBe(true);
    expect(await access.takeUse(subject, "watch", 0, { db, now })).toBe(false);
    expect(await access.takeUse(subject, "x", Infinity, { db, now })).toBe(true);
    await access.pruneUsage({ db, now: new Date("2026-12-20T00:00:00Z") });
    expect(await access.usedToday(subject, "server-scan", { db, now })).toBe(0);
  });

  it("the plan comes from the database; Pro ends on its date", async () => {
    const now = new Date();
    const { db, userId } = await newUser({ plan: "pro", planUntil: new Date(now.getTime() + DAY), scanCredits: 7 });
    const pro = await access.accessFor({ userId, address: PAYER }, "k", { db, now });
    expect(pro).toMatchObject({ tier: "pro", scanCredits: 7, subject: `u:${userId}` });
    const later = await access.accessFor({ userId, address: PAYER }, "k", {
      db,
      now: new Date(now.getTime() + 2 * DAY),
    });
    expect(later.tier).toBe("free");
    expect((await access.accessFor(null, "k", { db, now })).tier).toBe("visitor");
  });

  it("scan credits are never taken below zero", async () => {
    const { db, userId } = await newUser({ scanCredits: 100 });
    expect(await credits.takeScanCredits(userId, 60, { db })).toBe(true);
    expect(await credits.takeScanCredits(userId, 60, { db })).toBe(false);
    await credits.returnScanCredits(userId, 60, { db });
    const [row] = await db.select({ c: users.scanCredits }).from(users).where(eq(users.id, userId));
    expect(row!.c).toBe(100);
  });
});

describe("payments", () => {
  const price = async () => 600;
  const now = new Date("2026-12-03T12:00:00Z");

  async function quote(product = "pro-month", chain = "bsc", coin = "usdt") {
    const { db, userId } = await newUser();
    const result = await svc.createQuote({ userId, payer: PAYER, product, chain, coin }, { db, now, priceOf: price });
    if (!result.ok) throw new Error(result.reason);
    const [row] = await db.select().from(payments).where(eq(payments.id, result.payment.id));
    return { db, userId, row: row!, view: result.payment };
  }
  const mined = (received: bigint, at = now, from = PAYER) =>
    ({ state: "mined", from, received, blockTime: at }) as const;
  const report = async (db: Awaited<ReturnType<typeof getDb>>, id: string, hash: string) => {
    const [row] = await db.select().from(payments).where(eq(payments.id, id));
    expect(await svc.reportTransaction(row!, hash, { db })).toBe("ok");
    const [next] = await db.select().from(payments).where(eq(payments.id, id));
    return next!;
  };
  const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
  const userRow = async (db: Awaited<ReturnType<typeof getDb>>, id: string) =>
    (await db.select().from(users).where(eq(users.id, id)))[0]!;

  it("quotes the exact amount to the treasury, and refuses unknown products and coins", async () => {
    const { view } = await quote();
    expect(view).toMatchObject({ product: "pro-month", chain: "bsc", coin: "usdt", status: "quoted", cents: 600 });
    expect(view.to).toBe(TREASURY_ADDRESS.toLowerCase());
    expect(BigInt(view.amountRaw)).toBe(stableAmount(600, payOption("bsc", "usdt")!.decimals));
    expect(new Date(view.expiresAt).getTime() - now.getTime()).toBe(15 * 60_000);
    const { db, userId } = await newUser();
    const input = { userId, payer: PAYER, chain: "bsc", coin: "usdt" };
    expect(await svc.createQuote({ ...input, product: "batch-revoke" }, { db, now })).toEqual({
      ok: false,
      reason: "product",
    });
    expect(await svc.createQuote({ ...input, product: "pro-month", coin: "dai" }, { db, now })).toEqual({
      ok: false,
      reason: "option",
    });
    expect(
      await svc.createQuote({ ...input, product: "pro-month", coin: "native" }, { db, now, priceOf: async () => null }),
    ).toEqual({ ok: false, reason: "price" });
  });

  it("at most 5 open quotes per person", async () => {
    const { db, userId } = await newUser();
    const input = { userId, payer: PAYER, product: "pro-month", chain: "bsc", coin: "usdt" };
    for (let i = 0; i < 5; i++) expect((await svc.createQuote(input, { db, now })).ok).toBe(true);
    expect(await svc.createQuote(input, { db, now })).toEqual({ ok: false, reason: "too-many" });
  });

  it("a full payment starts Pro once, and its transaction can't be used twice", async () => {
    const { db, userId, row } = await quote("pro-year");
    const submitted = await report(db, row.id, hash(1));
    expect(submitted.status).toBe("submitted");
    expect(await svc.settlePayment(submitted, { state: "pending", confirmations: 1 }, { db, now })).toBe(submitted);
    const paid = await svc.settlePayment(submitted, mined(BigInt(row.amountRaw)), { db, now });
    expect(paid).toMatchObject({ status: "paid", creditedDays: 365, creditedScans: 0, note: null });
    const user = await userRow(db, userId);
    expect(user.plan).toBe("pro");
    expect(user.planUntil!.getTime()).toBe(now.getTime() + 365 * DAY);
    // Settling again changes nothing.
    await svc.settlePayment(submitted, mined(BigInt(row.amountRaw)), { db, now });
    expect((await userRow(db, userId)).planUntil!.getTime()).toBe(now.getTime() + 365 * DAY);
    // The same transaction for another quote is refused.
    const other = await quote();
    expect(await svc.reportTransaction(other.row, hash(1), { db })).toBe("used");
  });

  it("scan credits are added; a short or late payment is credited by value", async () => {
    const credits = await quote("scan-credits");
    const paid = await svc.settlePayment(
      await report(credits.db, credits.row.id, hash(2)),
      mined(BigInt(credits.row.amountRaw)),
      { db: credits.db, now },
    );
    expect(paid.creditedScans).toBe(5000);
    expect((await userRow(credits.db, credits.userId)).scanCredits).toBe(5000);

    const short = await quote("pro-month");
    const half = await svc.settlePayment(
      await report(short.db, short.row.id, hash(3)),
      mined(BigInt(short.row.amountRaw) / 2n),
      { db: short.db, now },
    );
    expect(half).toMatchObject({ status: "paid", creditedDays: 15, note: "short" });

    const late = await quote("pro-month");
    // The worker expired the quote; the late report still counts.
    await svc.paymentRound({ db: late.db, now: new Date(now.getTime() + 20 * 60_000) });
    const [expired] = await late.db.select().from(payments).where(eq(payments.id, late.row.id));
    expect(expired!.status).toBe("expired");
    const result = await svc.settlePayment(
      await report(late.db, late.row.id, hash(4)),
      mined(BigInt(late.row.amountRaw), new Date(now.getTime() + 2 * 3_600_000)),
      { db: late.db, now },
    );
    expect(result).toMatchObject({ status: "paid", creditedDays: 30, note: "late" });
  });

  it("a coin payment short by more than the margin waits for a price, never credits zero", async () => {
    const { db, row } = await quote("pro-month", "ethereum", "native");
    const submitted = await report(db, row.id, hash(5));
    const short = (BigInt(row.amountRaw) * 90n) / 100n;
    const waiting = await svc.settlePayment(submitted, mined(short), { db, now, priceOf: async () => null });
    expect(waiting.status).toBe("submitted");
    const paid = await svc.settlePayment(submitted, mined(short), { db, now, priceOf: price });
    expect(paid.status).toBe("paid");
    expect(paid.creditedDays).toBeGreaterThanOrEqual(26);
    expect(paid.creditedDays).toBeLessThanOrEqual(27);
  });

  it("refuses a failed transaction, another sender or nothing received; gives up after 6 hours", async () => {
    const cases = [
      [{ state: "reverted" } as const, "reverted"],
      [mined(10n ** 18n, now, "0x000000000000000000000000000000000000dead"), "wrong-sender"],
      [mined(0n), "no-payment"],
    ] as const;
    let n = 10;
    for (const [facts, note] of cases) {
      const { db, userId, row } = await quote();
      const result = await svc.settlePayment(await report(db, row.id, hash(n++)), facts, { db, now });
      expect(result).toMatchObject({ status: "failed", note });
      expect((await userRow(db, userId)).plan).not.toBe("pro");
    }
    const { db, row } = await quote();
    const submitted = await report(db, row.id, hash(n));
    expect((await svc.settlePayment(submitted, { state: "not-found" }, { db, now })).status).toBe("submitted");
    const gone = await svc.settlePayment(
      submitted,
      { state: "not-found" },
      {
        db,
        now: new Date(now.getTime() + 7 * 3_600_000),
      },
    );
    expect(gone).toMatchObject({ status: "failed", note: "not-found" });
  });

  it("payment records stay when the account is deleted", async () => {
    const { db, userId, row } = await quote();
    await db.delete(users).where(eq(users.id, userId));
    const [kept] = await db.select().from(payments).where(eq(payments.id, row.id));
    expect(kept).toMatchObject({ id: row.id, userId: null });
  });
  it("batch revoke fee: native only, no account needed, limited per paying wallet", async () => {
    const db = await getDb();
    const payer = "0x00000000000000000000000000000000000b0a7c";
    const first = await svc.createBatchFeeQuote({ userId: null, payer, chain: "bsc" }, { db, now, priceOf: price });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.payment).toMatchObject({ product: "batch-revoke", coin: "native", token: null, cents: 100, payer });
    expect(first.payment.to.toLowerCase()).toBe(TREASURY_ADDRESS.toLowerCase());
    expect(BigInt(first.payment.amountRaw)).toBe(nativeAmount(100, 600, 18));
    expect(await svc.createBatchFeeQuote({ userId: null, payer, chain: "nope" }, { db, now })).toEqual({
      ok: false,
      reason: "option",
    });
    expect(
      await svc.createBatchFeeQuote({ userId: null, payer, chain: "bsc" }, { db, now, priceOf: async () => null }),
    ).toEqual({ ok: false, reason: "price" });
    for (let i = 0; i < 4; i++)
      expect(
        (await svc.createBatchFeeQuote({ userId: null, payer, chain: "bsc" }, { db, now, priceOf: price })).ok,
      ).toBe(true);
    expect(await svc.createBatchFeeQuote({ userId: null, payer, chain: "bsc" }, { db, now, priceOf: price })).toEqual({
      ok: false,
      reason: "too-many",
    });
    expect((await svc.batchFeeFor(first.payment.id, { db }))?.id).toBe(first.payment.id);
  });

  it("batch revoke fee inside a batch: read from the treasury's balance change in that block", async () => {
    const db = await getDb();
    const payer = "0x00000000000000000000000000000000000b0a7d";
    const q = await svc.createBatchFeeQuote({ userId: null, payer, chain: "bsc" }, { db, now, priceOf: price });
    if (!q.ok) throw new Error(q.reason);
    const submitted = await report(db, q.payment.id, hash(9001));
    const amount = BigInt(q.payment.amountRaw);
    const client = (balances: [bigint, bigint] | null, txTo = payer, from = payer) =>
      ({
        getTransactionReceipt: async () => ({ status: "success", blockNumber: 100n, logs: [] }),
        getBlockNumber: async () => 200n,
        getTransaction: async () => ({ to: txTo, from, value: 0n }),
        getBlock: async () => ({ timestamp: BigInt(Math.floor(now.getTime() / 1000)) }),
        getBalance: async ({ blockNumber }: { blockNumber: bigint }) => {
          if (!balances) throw new Error("missing trie node");
          return blockNumber === 100n ? balances[0] : balances[1];
        },
      }) as never;
    expect(await svc.readPayment(submitted, client([5n + amount, 5n]))).toMatchObject({
      state: "mined",
      received: amount,
    });
    // Another wallet's batch, or a balance that fell: nothing counted.
    expect(await svc.readPayment(submitted, client([5n + amount, 5n], payer, PAYER))).toMatchObject({ received: 0n });
    expect(await svc.readPayment(submitted, client([1n, 5n]))).toMatchObject({ received: 0n });
    // Old state a free node no longer keeps: retried, then given up after hours (never credited unseen).
    expect(await svc.readPayment(submitted, client(null))).toEqual({ state: "unreadable" });
    expect((await svc.settlePayment(submitted, { state: "unreadable" }, { db, now })).status).toBe("submitted");
    const later = new Date(now.getTime() + 7 * 3_600_000);
    expect(await svc.settlePayment(submitted, { state: "unreadable" }, { db, now: later })).toMatchObject({
      status: "failed",
      note: "unreadable",
    });
    // The balance rule is for the batch fee only: a Pro payment not addressed to the treasury still counts nothing.
    const pro = await quote("pro-month", "bsc", "native");
    const proSubmitted = await report(pro.db, pro.row.id, hash(9002));
    expect(await svc.readPayment(proSubmitted, client([5n + amount, 5n], PAYER, PAYER))).toMatchObject({
      received: 0n,
    });
  });
});

describe("scan cost (shared by the page and the server)", () => {
  const base = { limits: LIMITS.free, signedIn: true, credits: 0 };
  it("free while free scans last, credits only above the per-scan limit", () => {
    expect(scanCost({ ...base, usedToday: 0, wallets: 200 })).toEqual({ ok: true, freeUse: true, credits: 0 });
    expect(scanCost({ ...base, credits: 50, usedToday: 4, wallets: 230 })).toEqual({
      ok: true,
      freeUse: true,
      credits: 30,
    });
    expect(scanCost({ ...base, credits: 10, usedToday: 0, wallets: 230 })).toEqual({
      ok: false,
      reason: "plan-limit",
      creditsNeeded: 30,
    });
  });
  it("after the free scans, every wallet costs a credit; visitors are refused", () => {
    expect(scanCost({ ...base, credits: 5000, usedToday: 5, wallets: 6 })).toEqual({
      ok: true,
      freeUse: false,
      credits: 6,
    });
    expect(scanCost({ ...base, credits: 5, usedToday: 5, wallets: 6 })).toEqual({
      ok: false,
      reason: "daily-scans",
      creditsNeeded: 6,
    });
    expect(scanCost({ limits: LIMITS.visitor, signedIn: false, credits: 0, usedToday: 2, wallets: 1 })).toMatchObject({
      ok: false,
      reason: "daily-scans",
    });
    expect(nextUtcMidnight(new Date("2026-12-03T05:00:00Z")).toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });
});

describe("Pro reminders and admin earnings", () => {
  const until = new Date("2026-12-20T12:00:00Z");
  it("reminds 7 days and 1 day before, once each", () => {
    expect(reminderDue(until, new Date("2026-12-10T12:00:00Z"), null)).toBeNull();
    expect(reminderDue(until, new Date("2026-12-14T12:00:00Z"), null)).toBe("7:2026-12-20");
    expect(reminderDue(until, new Date("2026-12-15T12:00:00Z"), "7:2026-12-20")).toBeNull();
    expect(reminderDue(until, new Date("2026-12-20T00:00:00Z"), "7:2026-12-20")).toBe("1:2026-12-20");
    expect(reminderDue(until, new Date("2026-12-20T06:00:00Z"), "1:2026-12-20")).toBeNull();
    expect(reminderDue(until, new Date("2026-12-21T00:00:00Z"), null)).toBeNull();
    // A renewed plan (new end date) is reminded again.
    expect(reminderDue(new Date("2027-01-19T12:00:00Z"), new Date("2027-01-15T12:00:00Z"), "1:2026-12-20")).toBe(
      "7:2027-01-19",
    );
    const text = reminderMessage(until, new Date("2026-12-14T12:00:00Z"), new URL("https://crypy.org"));
    expect(text).toContain("in 6 days");
    expect(text).toContain("https://crypy.org/en/pro#buy");
  });

  it("sends each reminder once to linked Telegram chats", async () => {
    const db = await getDb();
    const now = new Date();
    const [user] = await db
      .insert(users)
      .values({ plan: "pro", planUntil: new Date(now.getTime() + 3 * DAY), telegramChatId: `chat-${Math.random()}` })
      .returning();
    const sent: string[] = [];
    const send = async (chat: string) => void sent.push(chat);
    expect(await runProReminders({ db, now, send })).toBeGreaterThanOrEqual(1);
    expect(sent).toContain(user!.telegramChatId);
    const before = sent.length;
    await runProReminders({ db, now, send });
    expect(sent.length).toBe(before);
  });

  it("earnings count what was credited", () => {
    const row = { product: "pro-year", cents: 4900, status: "paid", creditedDays: 365, creditedScans: null };
    expect(earnedCents(row)).toBe(4900);
    expect(earnedCents({ ...row, creditedDays: 182 })).toBe(Math.round(4900 * (182 / 365)));
    expect(earnedCents({ ...row, status: "failed" })).toBe(0);
    expect(
      earnedCents({ product: "scan-credits", cents: 100, status: "paid", creditedDays: null, creditedScans: 5000 }),
    ).toBe(100);
  });

  it("usage history lists the newest first", async () => {
    const db = await getDb();
    const [user] = await db.insert(users).values({}).returning();
    await usage.recordUsage(
      user!.id,
      { kind: "server-scan", wallets: 6, chains: 5, freeUse: false, credits: 6 },
      { db, now: new Date("2026-12-01T00:00:00Z") },
    );
    await usage.recordUsage(
      user!.id,
      { kind: "server-scan", wallets: 2, chains: 1, freeUse: true, credits: 0 },
      { db, now: new Date("2026-12-02T00:00:00Z") },
    );
    const list = await usage.usageHistory(user!.id, { db });
    expect(list.map((e) => e.wallets)).toEqual([2, 6]);
    await usage.pruneUsageEvents({ db, now: new Date("2028-06-01T00:00:00Z") });
    expect(await usage.usageHistory(user!.id, { db })).toEqual([]);
  });
});
