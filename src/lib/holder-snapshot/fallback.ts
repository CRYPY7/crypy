import type { HolderLabel, HolderRow, HolderType } from "./replay";
import { CONCENTRATION_COUNT, concentration } from "./top-holders";

/**
 * Top holders for big tokens (task 8). A Holder Snapshot replays every transfer, up to SNAPSHOT_MAX_TRANSFERS; tokens
 * with more (CAKE, USDT…) fall back to GoPlus's list of the largest holders, whose balances are read from the token
 * now (one multicall), so every amount shown is on-chain at read time. Pure: decisions and math only.
 */
export const SNAPSHOT_MAX_TRANSFERS = 150_000;

/** Where the list comes from. */
export type HolderSource = "snapshot" | "goplus";

/**
 * Which source to use first. Every holder received at least one transfer, so more holders than the snapshot's
 * transfer limit means the snapshot can't finish: GoPlus is used straight away, without spending a daily snapshot.
 * A token that already failed with "too many" here is remembered the same way.
 */
export function firstSource(input: {
  holderCount: number | null;
  knownTooBig: boolean;
  snapshotAvailable: boolean;
}): HolderSource {
  if (!input.snapshotAvailable || input.knownTooBig) return "goplus";
  if (input.holderCount !== null && input.holderCount > SNAPSHOT_MAX_TRANSFERS) return "goplus";
  return "snapshot";
}

/** Snapshot failures that switch to GoPlus's list (the token's size, or our own limits), never the token's fault. */
export const FALLBACK_ERRORS: ReadonlySet<string> = new Set(["too-many", "budget", "unavailable", "busy", "error"]);

/** What a top-holder row says about the address, beyond the snapshot's labels. */
export type HolderRole = "owner" | "creator";

export interface ListedHolder extends HolderRow {
  role: HolderRole | null;
  /** The balance was read from the token now (false: only GoPlus's figure was available). */
  checked: boolean;
}

export interface GoPlusLead {
  address: string;
  percent: number | null;
  isContract: boolean | null;
  isLocked: boolean | null;
  tag: string | null;
}

/**
 * GoPlus's leads turned into rows: on-chain balances (where read) decide the amount, the share and the order; GoPlus's
 * figure is used only when the read failed, and the row says so. Labels: CRYPY's own first, then GoPlus's lock flag
 * and tag. Addresses with nothing left are dropped.
 */
export function rowsFromGoPlus(input: {
  leads: readonly GoPlusLead[];
  balances: readonly (bigint | null)[];
  supply: bigint | null;
  types: readonly (HolderType | null)[];
  labels: ReadonlyMap<string, { label: HolderLabel; name: string | null }>;
  owner: string | null;
  creator: string | null;
}): ListedHolder[] {
  const rows = input.leads.map((lead, i) => {
    const onChain = input.balances[i] ?? null;
    const own = input.labels.get(lead.address);
    const label: HolderLabel | null = own?.label ?? (lead.isLocked ? "locker" : lead.tag ? "known" : null);
    const share =
      onChain !== null
        ? input.supply && input.supply > 0n
          ? Number((onChain * 1_000_000_000n) / input.supply) / 1_000_000_000
          : null
        : lead.percent;
    return {
      address: lead.address,
      balance: onChain !== null ? onChain.toString() : "",
      share,
      type: input.types[i] ?? (lead.isContract === null ? null : lead.isContract ? "contract" : "wallet"),
      label,
      labelName: own ? own.name : label ? lead.tag : null,
      corrected: false,
      role:
        lead.address === input.owner
          ? ("owner" as const)
          : lead.address === input.creator
            ? ("creator" as const)
            : null,
      checked: onChain !== null,
      sortKey: onChain,
    };
  });
  return rows
    .filter((r) => r.sortKey === null || r.sortKey > 0n)
    .sort((a, b) => (b.share ?? -1) - (a.share ?? -1))
    .map((row, i) => {
      const { sortKey, ...rest } = row;
      void sortKey;
      return { ...rest, rank: i + 1 };
    });
}

/** "Top 10 hold 62% · excluding LP, burn and lockers: 18%". */
export function concentrationSummary(rows: readonly Pick<HolderRow, "label" | "share">[]): {
  gross: number | null;
  net: number | null;
  skipped: number;
} {
  const top = rows.slice(0, CONCENTRATION_COUNT);
  const gross = top.some((r) => r.share === null)
    ? null
    : Math.min(
        1,
        top.reduce((s, r) => s + (r.share ?? 0), 0),
      );
  const net = concentration(rows);
  return { gross, net: net.share, skipped: net.skipped };
}

/** The explorer's holder page for a token (Etherscan-family explorers), shown when no list can be read. */
export function explorerHoldersUrl(explorer: string, token: string): string {
  return `${explorer.replace(/\/$/, "")}/token/${token}#balances`;
}
