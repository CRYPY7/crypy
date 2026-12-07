/**
 * Realized profit and loss (F-097): what a wallet bought and sold during a period, and the profit or loss already
 * taken, by the average-cost method. Pure and browser-safe; the server supplies the wallet's transfers, each day's
 * closing prices (foundation A) and the balances held when the period began.
 *
 * How each figure is made (shown on the page):
 *  - A swap is one transaction in which the wallet sent one asset and received another. What was bought costs the
 *    value of what was given (at that day's closing prices); what was sold brought the value of what came back.
 *  - Holdings at the start are valued at the closing price of the day before the period.
 *  - Coins and tokens received outside a swap (from someone else) join at that day's price; ones sent outside a swap
 *    leave at their average cost, with no profit or loss.
 *  - Realized = what a sale brought − the average cost of the amount sold. A sale of more than was known to be held
 *    has an unknown cost and is not added up.
 */
import { lastClosedDays } from "@/lib/prices/days";

export type PnlRange = "7d" | "30d" | "90d";
export const PNL_RANGES: readonly PnlRange[] = ["7d", "30d", "90d"];
/** Days each range covers (the plan limit `realizedPnlDays` decides which ranges a plan may open). */
export const PNL_RANGE_DAYS: Record<PnlRange, number> = { "7d": 7, "30d": 30, "90d": 90 };
/** Transfer-index pages read each way per range (1,000 transfers a page). */
export const PNL_PAGES: Record<PnlRange, number> = { "7d": 1, "30d": 2, "90d": 3 };
/** Most tokens followed per wallet and network. */
export const MAX_PNL_TOKENS = 60;
export const NATIVE_TOKEN = "native";

/** The period's days, oldest first, and the day before it (whose close values the starting holdings). */
export function pnlDays(range: PnlRange, now = Date.now()): { openDay: string; days: string[] } {
  const all = lastClosedDays(PNL_RANGE_DAYS[range] + 1, now);
  return { openDay: all[0]!, days: all.slice(1) };
}

export interface Leg {
  hash: string;
  block: number;
  direction: "in" | "out" | "self";
  /** Lower-case token address, or "native". */
  token: string;
  raw: bigint;
  decimals: number | null;
  symbol: string;
  /** The other side: who sent it (in) or who received it (out), lower case. */
  counterparty: string;
}

export interface PnlRow {
  token: string;
  symbol: string;
  /** Held when the period began, and what that was worth then (null without a price). */
  opening: number;
  openingCost: number | null;
  bought: number;
  /** Null when some buys couldn't be valued. */
  boughtCost: number | null;
  sold: number;
  proceeds: number | null;
  /** Received or sent outside a swap. */
  received: number;
  sent: number;
  /** Profit or loss taken on the sales whose cost is known. */
  realized: number;
  /** Some sales had no known cost (sold more than was known to be held, or unpriced buys): not in `realized`. */
  costUnknown: boolean;
  swaps: number;
}

export interface ChainPnl {
  chain: string;
  rows: PnlRow[];
  realized: number;
  swaps: number;
  /** Token transfers out on a network whose index doesn't show coins paid back by contracts: maybe sales. */
  possibleSales: { count: number; usd: number };
  /** Swap sides without a price that day (spam, or no pool deep enough). */
  unpricedLegs: number;
  /** Some transfers or tokens may be missing (the transfer list or the token list was cut off). */
  partial: boolean;
}

/** A raw amount as a number of whole tokens (8 significant decimals kept exactly before the division). */
export function wholeAmount(raw: bigint, decimals: number | null): number {
  if (raw <= 0n || decimals === null) return 0;
  const scale = 10n ** BigInt(Math.max(0, decimals - 8));
  return Number(raw / scale) / 10 ** Math.min(decimals, 8);
}

interface State {
  amount: number;
  /** Total cost of `amount`; null once some part had no price. */
  cost: number | null;
}

const EPSILON = 1e-9;

export interface RealizedInput {
  chain: string;
  legs: readonly Leg[];
  /** The day a block belongs to (its UTC day); null when unknown (after the period). */
  dayOf: (block: number) => string | null;
  /** USD price of a whole token at a day's close: number, null (no reliable price) or undefined (not worked out yet). */
  price: (day: string, token: string) => number | null | undefined;
  openDay: string;
  /** Held when the period began (raw, decimals). */
  opening: ReadonlyMap<string, { raw: bigint; decimals: number | null; symbol: string }>;
  /** The visitor's other wallets: transfers with them are moves, never sales. */
  own: ReadonlySet<string>;
  /** Coins paid back by contracts are in the transfer list on this network. */
  internalIncluded: boolean;
  partial: boolean;
}

export function computeRealized(input: RealizedInput): ChainPnl & { pending: boolean } {
  let pending = false;
  const priceOf = (day: string | null, token: string): number | null => {
    if (!day) return null;
    const p = input.price(day, token);
    if (p === undefined) {
      pending = true;
      return null;
    }
    return p;
  };
  const states = new Map<string, State>();
  const rows = new Map<string, PnlRow>();
  const row = (token: string, symbol: string) => {
    let r = rows.get(token);
    if (!r) {
      r = {
        token,
        symbol,
        opening: 0,
        openingCost: 0,
        bought: 0,
        boughtCost: 0,
        sold: 0,
        proceeds: 0,
        received: 0,
        sent: 0,
        realized: 0,
        costUnknown: false,
        swaps: 0,
      };
      rows.set(token, r);
    }
    return r;
  };
  const state = (token: string) => {
    let s = states.get(token);
    if (!s) {
      s = { amount: 0, cost: 0 };
      states.set(token, s);
    }
    return s;
  };

  for (const [token, held] of input.opening) {
    const amount = wholeAmount(held.raw, held.decimals);
    if (amount <= 0) continue;
    const p = priceOf(input.openDay, token);
    const cost = p === null ? null : amount * p;
    states.set(token, { amount, cost });
    const r = row(token, held.symbol);
    r.opening = amount;
    r.openingCost = cost;
  }

  const add = (token: string, amount: number, cost: number | null) => {
    const s = state(token);
    s.amount += amount;
    s.cost = s.cost === null || cost === null ? null : s.cost + cost;
  };
  /** Takes `amount` out at average cost; returns that cost, or null when it isn't known. */
  const take = (token: string, amount: number): number | null => {
    const s = state(token);
    const known = s.cost !== null && amount <= s.amount * (1 + 1e-6) + EPSILON;
    const share = s.amount > 0 ? Math.min(1, amount / s.amount) : 0;
    const cost = known ? (s.cost ?? 0) * share : null;
    if (s.cost !== null) s.cost -= s.cost * share;
    s.amount = Math.max(0, s.amount - amount);
    if (s.amount <= EPSILON) {
      s.amount = 0;
      s.cost = 0;
    }
    return cost;
  };

  let swaps = 0;
  let unpricedLegs = 0;
  const possibleSales = { count: 0, usd: 0 };
  const byTx = new Map<string, Leg[]>();
  for (const leg of input.legs) {
    if (leg.direction === "self" || leg.raw <= 0n) continue;
    const list = byTx.get(leg.hash);
    if (list) list.push(leg);
    else byTx.set(leg.hash, [leg]);
  }
  const ordered = [...byTx.values()].sort((a, b) => a[0]!.block - b[0]!.block);

  for (const legs of ordered) {
    const day = input.dayOf(legs[0]!.block);
    const amountOf = (l: Leg) => wholeAmount(l.raw, l.decimals);
    const valueOf = (l: Leg) => {
      const p = priceOf(day, l.token);
      return p === null ? null : amountOf(l) * p;
    };
    const ownMove = (l: Leg) => input.own.has(l.counterparty);
    const outs = legs.filter((l) => l.direction === "out" && !ownMove(l));
    const ins = legs.filter((l) => l.direction === "in" && !ownMove(l));
    const isSwap = outs.length > 0 && ins.length > 0 && outs.some((o) => ins.some((i) => i.token !== o.token));

    if (isSwap) {
      swaps++;
      const outValues = outs.map(valueOf);
      const inValues = ins.map(valueOf);
      unpricedLegs += [...outValues, ...inValues].filter((v) => v === null).length;
      const sum = (vs: (number | null)[]) =>
        vs.some((v) => v === null) ? null : vs.reduce<number>((a, v) => a + v!, 0);
      const given = sum(outValues);
      const got = sum(inValues);
      // Each side's part of the other side's value: by value when known, all of it when it is the only leg.
      const part = (values: (number | null)[], i: number, total: number | null) =>
        values.length === 1 ? 1 : total && values[i] !== null ? values[i]! / total : null;
      outs.forEach((l, i) => {
        const r = row(l.token, l.symbol);
        const amount = amountOf(l);
        const share = part(outValues, i, given);
        const proceeds = got !== null && share !== null ? got * share : (outValues[i] ?? null);
        const cost = take(l.token, amount);
        r.sold += amount;
        r.swaps++;
        r.proceeds = r.proceeds === null || proceeds === null ? null : r.proceeds + proceeds;
        if (cost === null || proceeds === null) r.costUnknown = true;
        else r.realized += proceeds - cost;
      });
      ins.forEach((l, i) => {
        const r = row(l.token, l.symbol);
        const amount = amountOf(l);
        const share = part(inValues, i, got);
        const cost = given !== null && share !== null ? given * share : (inValues[i] ?? null);
        add(l.token, amount, cost);
        r.bought += amount;
        r.swaps++;
        r.boughtCost = r.boughtCost === null || cost === null ? null : r.boughtCost + cost;
      });
      // Legs with the visitor's own wallets in the same transaction are moves.
      for (const l of legs.filter(ownMove)) {
        if (l.direction === "in") add(l.token, amountOf(l), valueOf(l));
        else take(l.token, amountOf(l));
      }
      continue;
    }

    for (const l of legs) {
      const r = row(l.token, l.symbol);
      const amount = amountOf(l);
      if (l.direction === "in") {
        add(l.token, amount, valueOf(l));
        r.received += amount;
      } else {
        take(l.token, amount);
        r.sent += amount;
        if (!input.internalIncluded && l.token !== NATIVE_TOKEN && !ownMove(l)) {
          possibleSales.count++;
          possibleSales.usd += valueOf(l) ?? 0;
        }
      }
    }
  }

  const list = [...rows.values()]
    .filter((r) => r.bought > 0 || r.sold > 0 || r.received > 0 || r.sent > 0)
    .sort((a, b) => Math.abs(b.realized) - Math.abs(a.realized) || (b.proceeds ?? 0) - (a.proceeds ?? 0));
  return {
    chain: input.chain,
    rows: list,
    realized: list.reduce((s, r) => s + r.realized, 0),
    swaps,
    possibleSales,
    unpricedLegs,
    partial: input.partial,
    pending,
  };
}

/** Wallets and networks together: rows of the same network and token added up. */
export function combinePnl(parts: readonly ChainPnl[]): {
  rows: (PnlRow & { chain: string })[];
  realized: number;
  swaps: number;
  possibleSales: { count: number; usd: number };
  unpricedLegs: number;
  partial: boolean;
} {
  const rows = new Map<string, PnlRow & { chain: string }>();
  const nullSum = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
  for (const p of parts)
    for (const r of p.rows) {
      const key = `${p.chain}:${r.token}`;
      const was = rows.get(key);
      rows.set(
        key,
        was
          ? {
              ...was,
              opening: was.opening + r.opening,
              openingCost: nullSum(was.openingCost, r.openingCost),
              bought: was.bought + r.bought,
              boughtCost: nullSum(was.boughtCost, r.boughtCost),
              sold: was.sold + r.sold,
              proceeds: nullSum(was.proceeds, r.proceeds),
              received: was.received + r.received,
              sent: was.sent + r.sent,
              realized: was.realized + r.realized,
              costUnknown: was.costUnknown || r.costUnknown,
              swaps: was.swaps + r.swaps,
            }
          : { ...r, chain: p.chain },
      );
    }
  const list = [...rows.values()].sort(
    (a, b) => Math.abs(b.realized) - Math.abs(a.realized) || (b.proceeds ?? 0) - (a.proceeds ?? 0),
  );
  return {
    rows: list,
    realized: list.reduce((s, r) => s + r.realized, 0),
    swaps: parts.reduce((s, p) => s + p.swaps, 0),
    possibleSales: parts.reduce(
      (s, p) => ({ count: s.count + p.possibleSales.count, usd: s.usd + p.possibleSales.usd }),
      { count: 0, usd: 0 },
    ),
    unpricedLegs: parts.reduce((s, p) => s + p.unpricedLegs, 0),
    partial: parts.some((p) => p.partial),
  };
}
