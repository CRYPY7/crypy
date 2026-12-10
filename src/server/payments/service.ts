import "server-only";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { type Hash, type PublicClient, decodeEventLog, getAddress, parseAbi } from "viem";
import { getChain } from "@/config/chains";
import { PAY_CONFIRMATIONS, QUOTE_MINUTES, TREASURY_ADDRESS, payOption } from "@/config/payments";
import { centsOf, creditFor, extendPlan, nativeAmount, stableAmount } from "@/lib/plans/payment-math";
import { PRODUCTS, type ProductId, SHOP_PRODUCTS } from "@/lib/plans/plans";
import { getOnchainPrices } from "@/server/chains/evm/prices";
import { getEvmClient } from "@/server/chains/evm/providers";
import { type Db, getDb } from "@/server/db/client";
import { payments, users } from "@/server/db/schema";

/**
 * Payments (X-26). Flow: quote → the payer's wallet sends the exact amount to TREASURY_ADDRESS → the browser reports
 * the transaction hash → the server reads the transaction from the chain and credits the account. The worker re-checks
 * reported payments every minute, so closing the page never loses one.
 *
 * Checked on-chain: the transaction succeeded, it is deep enough (PAY_CONFIRMATIONS), it was sent by the account's
 * own wallet, and it moved the coin (or token, by its Transfer events from the token contract itself) to the
 * treasury. A transaction hash can be credited once (unique in the database).
 */
export type PaymentRow = typeof payments.$inferSelect;

const MAX_OPEN_QUOTES = 5;
/** A reported transaction that never appears is given up after this long. */
const GIVE_UP_MS = 6 * 3_600_000;
/** A payment mined this long after its quote expired still counts in full (the wallet may have been slow). */
const LATE_GRACE_MS = 30 * 60_000;

const transferAbi = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);

export type QuoteResult =
  { ok: true; payment: PaymentView } | { ok: false; reason: "product" | "option" | "price" | "too-many" };

export interface PaymentView {
  id: string;
  product: ProductId;
  chain: string;
  coin: string;
  token: string | null;
  to: string;
  payer: string;
  amountRaw: string;
  decimals: number;
  cents: number;
  status: string;
  txHash: string | null;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  creditedDays: number | null;
  creditedScans: number | null;
  creditedStatements: number | null;
  /** A code the page translates: not-found, reverted, wrong-sender, no-payment, short, late. */
  note: string | null;
}

export function viewOf(row: PaymentRow): PaymentView {
  return {
    id: row.id,
    product: row.product as ProductId,
    chain: row.chain,
    coin: row.coin,
    token: row.tokenAddress,
    to: row.treasury,
    payer: row.payer,
    amountRaw: row.amountRaw,
    decimals: row.decimals,
    cents: row.cents,
    status: row.status,
    txHash: row.txHash,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    creditedDays: row.creditedDays,
    creditedScans: row.creditedScans,
    creditedStatements: row.creditedStatements,
    note: row.note,
  };
}

async function nativeUsd(chainKey: string): Promise<number | null> {
  const chain = getChain(chainKey);
  if (!chain) return null;
  const prices = await getOnchainPrices(getEvmClient(chain), chain, []).catch(() => null);
  const usd = prices?.native?.usd;
  return usd && usd > 0 ? usd : null;
}

export async function createQuote(
  input: { userId: string; payer: string; product: string; chain: string; coin: string },
  options: { db?: Db; now?: Date; priceOf?: (chain: string) => Promise<number | null> } = {},
): Promise<QuoteResult> {
  if (!SHOP_PRODUCTS.includes(input.product as ProductId)) return { ok: false, reason: "product" };
  const product = PRODUCTS[input.product as ProductId];
  const option = payOption(input.chain, input.coin);
  if (!option) return { ok: false, reason: "option" };
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const open = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(payments)
    .where(and(eq(payments.userId, input.userId), eq(payments.status, "quoted"), sql`${payments.expiresAt} > ${now}`));
  if ((open[0]?.n ?? 0) >= MAX_OPEN_QUOTES) return { ok: false, reason: "too-many" };
  let amount: bigint;
  if (option.stable) amount = stableAmount(product.cents, option.decimals);
  else {
    const usd = await (options.priceOf ?? nativeUsd)(input.chain);
    if (!usd) return { ok: false, reason: "price" };
    amount = nativeAmount(product.cents, usd, option.decimals);
  }
  const [row] = await db
    .insert(payments)
    .values({
      userId: input.userId,
      product: product.id,
      chain: option.chain,
      coin: option.coin,
      tokenAddress: option.token?.toLowerCase() ?? null,
      treasury: TREASURY_ADDRESS.toLowerCase(),
      payer: input.payer.toLowerCase(),
      amountRaw: amount.toString(),
      decimals: option.decimals,
      cents: product.cents,
      status: "quoted",
      expiresAt: new Date(now.getTime() + QUOTE_MINUTES * 60_000),
      createdAt: now,
    })
    .returning();
  return { ok: true, payment: viewOf(row!) };
}

/**
 * The batch revoke fee (X-27): $1 in the network's own coin, paid inside the batch itself. No account is needed (the
 * person may not be signed in); open quotes are limited per paying wallet instead.
 */
export async function createBatchFeeQuote(
  input: { userId: string | null; payer: string; chain: string },
  options: { db?: Db; now?: Date; priceOf?: (chain: string) => Promise<number | null> } = {},
): Promise<QuoteResult> {
  const product = PRODUCTS["batch-revoke"];
  const option = payOption(input.chain, "native");
  if (!option) return { ok: false, reason: "option" };
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const payer = input.payer.toLowerCase();
  const open = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(payments)
    .where(and(eq(payments.payer, payer), eq(payments.status, "quoted"), sql`${payments.expiresAt} > ${now}`));
  if ((open[0]?.n ?? 0) >= MAX_OPEN_QUOTES) return { ok: false, reason: "too-many" };
  const usd = await (options.priceOf ?? nativeUsd)(input.chain);
  if (!usd) return { ok: false, reason: "price" };
  const [row] = await db
    .insert(payments)
    .values({
      userId: input.userId,
      product: product.id,
      chain: option.chain,
      coin: option.coin,
      tokenAddress: null,
      treasury: TREASURY_ADDRESS.toLowerCase(),
      payer,
      amountRaw: nativeAmount(product.cents, usd, option.decimals).toString(),
      decimals: option.decimals,
      cents: product.cents,
      status: "quoted",
      expiresAt: new Date(now.getTime() + QUOTE_MINUTES * 60_000),
      createdAt: now,
    })
    .returning();
  return { ok: true, payment: viewOf(row!) };
}

/** A batch revoke fee by id (reported without an account: the on-chain check proves who paid). */
export async function batchFeeFor(id: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.id, id), eq(payments.product, "batch-revoke")));
  return row ?? null;
}

export async function paymentFor(userId: string, id: string, options: { db?: Db } = {}) {
  const db = options.db ?? (await getDb());
  const [row] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.id, id), eq(payments.userId, userId)));
  return row ?? null;
}

export async function recentPayments(userId: string, options: { db?: Db; limit?: number } = {}) {
  const db = options.db ?? (await getDb());
  const rows = await db
    .select()
    .from(payments)
    .where(and(eq(payments.userId, userId), inArray(payments.status, ["submitted", "paid", "failed"])))
    .orderBy(desc(payments.createdAt))
    .limit(options.limit ?? 20);
  return rows.map(viewOf);
}

/** The payer reports their transaction. False when the hash was already used for another payment. */
export async function reportTransaction(
  row: PaymentRow,
  txHash: string,
  options: { db?: Db } = {},
): Promise<"ok" | "used" | "state"> {
  // An expired quote can still be reported: a payment that arrives late is credited by value, never lost.
  if (row.status !== "quoted" && row.status !== "expired" && !(row.status === "submitted" && row.txHash === txHash))
    return "state";
  const db = options.db ?? (await getDb());
  try {
    await db
      .update(payments)
      .set({ txHash: txHash.toLowerCase(), status: "submitted" })
      .where(and(eq(payments.id, row.id), inArray(payments.status, ["quoted", "expired", "submitted"])));
    return "ok";
  } catch {
    return "used";
  }
}

/** What the chain says about a reported payment. */
export type ChainFacts =
  | { state: "not-found" }
  | { state: "pending"; confirmations: number }
  | { state: "reverted" }
  /** Mined, but what reached the treasury can't be read (old state on a non-archive node): retried, then given up. */
  | { state: "unreadable" }
  | { state: "mined"; from: string; received: bigint; blockTime: Date };

export async function readPayment(row: PaymentRow, client?: PublicClient): Promise<ChainFacts> {
  const chain = getChain(row.chain);
  if (!chain || !row.txHash) return { state: "not-found" };
  const c = client ?? getEvmClient(chain);
  const hash = row.txHash as Hash;
  const receipt = await c.getTransactionReceipt({ hash }).catch((error: unknown) => {
    if ((error as { name?: string }).name === "TransactionReceiptNotFoundError") return null;
    throw error;
  });
  if (!receipt) return { state: "not-found" };
  if (receipt.status !== "success") return { state: "reverted" };
  const head = await c.getBlockNumber();
  const confirmations = Number(head - receipt.blockNumber) + 1;
  const needed = PAY_CONFIRMATIONS[chain.key] ?? 5;
  if (confirmations < needed) return { state: "pending", confirmations };
  const [tx, block] = await Promise.all([c.getTransaction({ hash }), c.getBlock({ blockNumber: receipt.blockNumber })]);
  const treasury = row.treasury.toLowerCase();
  let received = 0n;
  if (!row.tokenAddress) {
    if (tx.to?.toLowerCase() === treasury) received = tx.value;
    else if (row.product === "batch-revoke" && tx.from.toLowerCase() === row.payer) {
      // Inside a batch (EIP-5792 / EIP-7702) the coin moves in an internal call, so the transaction isn't addressed
      // to the treasury: the treasury's balance change across that block is what it received (batch fee only).
      // Free nodes keep recent state only, so this is read soon after the report (and by the worker each minute).
      const balances = await Promise.all([
        c.getBalance({ address: treasury as `0x${string}`, blockNumber: receipt.blockNumber }),
        c.getBalance({ address: treasury as `0x${string}`, blockNumber: receipt.blockNumber - 1n }),
      ]).catch(() => null);
      if (!balances) return { state: "unreadable" };
      const [after, before] = balances;
      received = after > before ? after - before : 0n;
    }
  } else {
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== row.tokenAddress) continue;
      try {
        const event = decodeEventLog({ abi: transferAbi, data: log.data, topics: log.topics });
        if (
          event.eventName === "Transfer" &&
          event.args.to.toLowerCase() === treasury &&
          event.args.from.toLowerCase() === row.payer
        )
          received += event.args.value;
      } catch {
        // Not a standard Transfer event.
      }
    }
  }
  return {
    state: "mined",
    from: tx.from.toLowerCase(),
    received,
    blockTime: new Date(Number(block.timestamp) * 1000),
  };
}

/** Decide and record a reported payment from what the chain says. Crediting and marking paid happen together. */
export async function settlePayment(
  row: PaymentRow,
  facts: ChainFacts,
  options: { db?: Db; now?: Date; priceOf?: (chain: string) => Promise<number | null> } = {},
): Promise<PaymentRow> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  const update = async (set: Partial<PaymentRow>) => {
    const [next] = await db
      .update(payments)
      .set(set)
      .where(and(eq(payments.id, row.id), eq(payments.status, "submitted")))
      .returning();
    return next ?? row;
  };
  if (facts.state === "pending") return row;
  if (facts.state === "not-found") {
    return now.getTime() - row.createdAt.getTime() > GIVE_UP_MS ? update({ status: "failed", note: "not-found" }) : row;
  }
  if (facts.state === "reverted") return update({ status: "failed", note: "reverted" });
  if (facts.state === "unreadable") {
    return now.getTime() - row.createdAt.getTime() > GIVE_UP_MS
      ? update({ status: "failed", note: "unreadable" })
      : row;
  }
  if (facts.from !== row.payer) return update({ status: "failed", note: "wrong-sender" });
  if (facts.received === 0n) return update({ status: "failed", note: "no-payment" });

  const product = PRODUCTS[row.product as ProductId];
  const stable = row.coin !== "native";
  const onTime = facts.blockTime.getTime() <= row.expiresAt.getTime() + LATE_GRACE_MS;
  let credit = creditFor(product, BigInt(row.amountRaw), facts.received, { stable, onTime, receivedCents: row.cents });
  if (!credit.full) {
    // Credited by value: a coin's value needs today's price. Without one, wait and try again (never credit zero).
    const usd = stable ? 1 : await (options.priceOf ?? nativeUsd)(row.chain);
    if (!usd) return row;
    const receivedCents = centsOf(facts.received, row.decimals, stable, usd);
    credit = creditFor(product, BigInt(row.amountRaw), facts.received, { stable, onTime, receivedCents });
  }

  return db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(payments)
      .set({
        status: "paid",
        paidAt: now,
        receivedRaw: facts.received.toString(),
        creditedDays: credit.days,
        creditedScans: credit.scans,
        creditedStatements: credit.statements,
        note: credit.full ? null : onTime ? "short" : "late",
      })
      .where(and(eq(payments.id, row.id), eq(payments.status, "submitted")))
      .returning();
    if (!claimed || !claimed.userId) return claimed ?? row;
    const [user] = await tx.select({ planUntil: users.planUntil }).from(users).where(eq(users.id, claimed.userId));
    if (user) {
      await tx
        .update(users)
        .set({
          ...(credit.days > 0 ? { plan: "pro", planUntil: extendPlan(user.planUntil, credit.days, now) } : {}),
          scanCredits: sql`${users.scanCredits} + ${credit.scans}`,
          statementCredits: sql`${users.statementCredits} + ${credit.statements}`,
        })
        .where(eq(users.id, claimed.userId));
    }
    return claimed;
  });
}

/** Reads the chain and settles one payment (used by the API after a report, and by the worker). */
export async function checkPayment(row: PaymentRow, options: { db?: Db; now?: Date } = {}): Promise<PaymentRow> {
  if (row.status !== "submitted") return row;
  const facts = await readPayment(row);
  return settlePayment(row, facts, options);
}

/** Worker, every minute: reported payments re-checked; old quotes marked expired. */
export async function paymentRound(options: { db?: Db; now?: Date } = {}) {
  const db = options.db ?? (await getDb());
  const now = options.now ?? new Date();
  await db
    .update(payments)
    .set({ status: "expired" })
    .where(and(eq(payments.status, "quoted"), lt(payments.expiresAt, now)));
  const open = await db.select().from(payments).where(eq(payments.status, "submitted")).limit(50);
  let paid = 0;
  const errors: string[] = [];
  for (const row of open) {
    try {
      const next = await checkPayment(row, { db, now });
      if (next.status === "paid") paid++;
    } catch (error) {
      errors.push(`${row.chain}: ${error instanceof Error ? error.name : "error"}`);
    }
  }
  return { paid, errors };
}

/** Checksummed treasury address for pages. */
export const treasuryAddress = () => getAddress(TREASURY_ADDRESS);
