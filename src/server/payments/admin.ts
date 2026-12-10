import "server-only";
import { desc, inArray } from "drizzle-orm";
import { PRODUCTS, type ProductId } from "@/lib/plans/plans";
import { type Db, getDb } from "@/server/db/client";
import { payments } from "@/server/db/schema";

const DAY = 86_400_000;

export interface AdminPayment {
  id: string;
  at: string;
  product: string;
  chain: string;
  coin: string;
  payer: string;
  status: string;
  note: string | null;
  txHash: string | null;
  quotedCents: number;
  /** Value credited (a short or late payment is credited by value). */
  earnedCents: number;
}

export interface AdminPayments {
  totals: Record<"today" | "week" | "month" | "all", { count: number; cents: number }>;
  days: { day: string; count: number; cents: number }[];
  recent: AdminPayment[];
  needsLook: AdminPayment[];
}

/** Value actually credited: the quoted price, or its share when a payment was credited by value. Pure. */
export function earnedCents(row: {
  product: string;
  cents: number;
  status: string;
  creditedDays: number | null;
  creditedScans: number | null;
  creditedStatements?: number | null;
}): number {
  if (row.status !== "paid") return 0;
  const product = PRODUCTS[row.product as ProductId];
  if (!product) return row.cents;
  // A short payment for a single statement became scan credits worth what was paid.
  if (product.statements && !row.creditedStatements) {
    const credits = PRODUCTS["scan-credits"];
    return Math.min(row.cents, Math.round(((row.creditedScans ?? 0) * credits.cents) / credits.scanCredits!));
  }
  const share = product.proDays
    ? (row.creditedDays ?? 0) / product.proDays
    : product.scanCredits
      ? (row.creditedScans ?? 0) / product.scanCredits
      : 1;
  return Math.round(row.cents * Math.min(1, share));
}

/** The admin dashboard's payments section: earnings, the last 14 days, recent payments and ones to look at. */
export async function adminPayments(options: { db?: Db; now?: number } = {}): Promise<AdminPayments> {
  const db = options.db ?? (await getDb());
  const now = options.now ?? Date.now();
  const rows = await db
    .select()
    .from(payments)
    .where(inArray(payments.status, ["submitted", "paid", "failed"]))
    .orderBy(desc(payments.createdAt))
    .limit(5_000);
  const view = (r: (typeof rows)[number]): AdminPayment => ({
    id: r.id,
    at: (r.paidAt ?? r.createdAt).toISOString(),
    product: r.product,
    chain: r.chain,
    coin: r.coin,
    payer: r.payer,
    status: r.status,
    note: r.note,
    txHash: r.txHash,
    quotedCents: r.cents,
    earnedCents: earnedCents(r),
  });
  const all = rows.map(view);
  const paid = all.filter((p) => p.status === "paid");
  const startOfDay = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const startOfMonth = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
  const sum = (from: number) => {
    const list = paid.filter((p) => Date.parse(p.at) >= from);
    return { count: list.length, cents: list.reduce((s, p) => s + p.earnedCents, 0) };
  };
  const days = Array.from({ length: 14 }, (_, i) => {
    const from = startOfDay - (13 - i) * DAY;
    const list = paid.filter((p) => Date.parse(p.at) >= from && Date.parse(p.at) < from + DAY);
    return {
      day: new Date(from).toISOString().slice(0, 10),
      count: list.length,
      cents: list.reduce((s, p) => s + p.earnedCents, 0),
    };
  });
  return {
    totals: { today: sum(startOfDay), week: sum(now - 7 * DAY), month: sum(startOfMonth), all: sum(0) },
    days,
    recent: all.slice(0, 30),
    needsLook: all.filter(
      (p) => (p.status === "failed" || p.note || p.status === "submitted") && Date.parse(p.at) >= now - 30 * DAY,
    ),
  };
}
