import { type RawTransfer, ZERO, shareOf } from "./replay";

/**
 * Holder charts (F-066 distribution, F-067 holder growth), worked out from the data a Holder Snapshot already reads:
 * no extra provider calls. Pure and browser-safe.
 */

/** Size groups by share of the supply (the lower bound of each, largest first). */
export const DISTRIBUTION_BUCKETS = [
  { id: "over1", min: 0.01 },
  { id: "over01", min: 0.001 },
  { id: "over001", min: 0.0001 },
  { id: "over0001", min: 0.00001 },
  { id: "rest", min: 0 },
] as const;

export type BucketId = (typeof DISTRIBUTION_BUCKETS)[number]["id"];

export interface DistributionBucket {
  id: BucketId;
  /** Holders in the group. */
  holders: number;
  /** Share of the supply the group holds (0–1); of the held total when the supply is unknown. */
  share: number | null;
}

/**
 * How the supply is spread: holders grouped by the share each one holds. Pools, lock contracts and burn addresses are
 * counted like any holder here (the top-holders card is where they are left out); the page says so.
 */
export function distribution(rows: readonly { balance: string }[], totalSupply: bigint | null): DistributionBucket[] {
  const held = rows.reduce((sum, r) => sum + BigInt(r.balance), 0n);
  const base = totalSupply !== null && totalSupply > 0n ? totalSupply : held > 0n ? held : null;
  const groups = DISTRIBUTION_BUCKETS.map((b) => ({ id: b.id, min: b.min, holders: 0, amount: 0n }));
  for (const row of rows) {
    const balance = BigInt(row.balance);
    const share = base === null ? 0 : (shareOf(balance, base) ?? 0);
    const group = groups.find((g) => share >= g.min) ?? groups[groups.length - 1]!;
    group.holders++;
    group.amount += balance;
  }
  return groups.map((g) => ({ id: g.id, holders: g.holders, share: base === null ? null : shareOf(g.amount, base) }));
}

export interface GrowthPoint {
  /** UTC day, yyyy-mm-dd. */
  day: string;
  /** Addresses with a positive balance at the end of that day, from the transfer history. */
  holders: number;
}

/** Most points kept for the chart (older days are thinned out evenly; the first and last days always stay). */
export const MAX_GROWTH_POINTS = 180;

/**
 * Replays transfers in order while counting holders, and notes the count at the end of each day with transfers.
 * Keeps the running balances it is given up to date, so the snapshot's replay and this one are the same pass.
 */
export class HolderGrowth {
  private holders = 0;
  private day: string | null = null;
  private readonly points: GrowthPoint[] = [];

  constructor(private readonly balances: Map<string, bigint>) {}

  apply(transfers: readonly (RawTransfer & { day: string | null })[]): void {
    for (const t of transfers) {
      if (t.day && t.day !== this.day) {
        if (this.day !== null) this.points.push({ day: this.day, holders: this.holders });
        this.day = t.day;
      }
      if (t.value === 0n) continue;
      if (t.from !== ZERO) this.move(t.from, -t.value);
      if (t.to !== ZERO) this.move(t.to, t.value);
    }
  }

  private move(address: string, delta: bigint) {
    const before = this.balances.get(address) ?? 0n;
    const after = before + delta;
    this.balances.set(address, after);
    if (before <= 0n && after > 0n) this.holders++;
    else if (before > 0n && after <= 0n) this.holders--;
  }

  /** The day-end counts, thinned to at most `max` points. */
  series(max = MAX_GROWTH_POINTS): GrowthPoint[] {
    const all = this.day === null ? [...this.points] : [...this.points, { day: this.day, holders: this.holders }];
    return thin(all, max);
  }
}

export function thin<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max || max < 2) return [...points];
  const out: T[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]!);
  return out;
}

/** The UTC day of an ISO time from the transfer history (untrusted text), or null. */
export function dayOf(timestamp: unknown): string | null {
  if (typeof timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(timestamp)) return null;
  return timestamp.slice(0, 10);
}

export interface HolderCharts {
  distribution: DistributionBucket[];
  growth: GrowthPoint[];
}
