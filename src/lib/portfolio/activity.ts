/**
 * Portfolio activity: the transfers of every wallet in a portfolio, on every network, in one newest-first feed.
 *
 * Each wallet's feed comes from the Activity API (each network gives its newest transfers, with a cursor for older
 * ones). Merging several such feeds is only complete back to the newest point where any (wallet, network) still has
 * older transfers unread: below it, that wallet's older transfers would be missing, so they are shown only after
 * "Load older" reads further. Transfers between two wallets of the portfolio appear in both feeds; they become one
 * row marked as a move between your own wallets. Pure and browser-safe.
 */
import { type RatedTransfer, rateTransfers } from "@/lib/activity/evaluate";
import type { ChainActivity, Transfer } from "@/lib/activity/types";

export interface WalletFeed {
  address: string;
  transfers: Transfer[];
  chains: ChainActivity[];
  hiddenTokens: string[];
}

export interface FeedItem extends RatedTransfer {
  /** The portfolio wallet this row belongs to (lower-case): the sender for moves between own wallets. */
  wallet: string;
  /** For a move between two portfolio wallets: the other wallet (lower-case). */
  between: string | null;
}

export interface MergedFeed {
  /** Complete rows, newest first. */
  items: FeedItem[];
  /** Rows older than this time (Unix seconds) may be missing; null when every feed was read to the end. */
  cutoff: number | null;
  /** Rows read but held back below the cut-off. */
  heldBack: number;
  /** (wallet, network) pairs with older transfers to read, and their cursors. */
  more: { wallet: string; chain: string; next: number }[];
}

const counterparty = (t: Transfer) => (t.direction === "in" ? t.from : t.to).toLowerCase();

/** The oldest time read for each (wallet, network) that has more: the merged feed is complete only above the newest of these. */
function boundaries(feeds: readonly WalletFeed[]) {
  const out: { wallet: string; chain: string; next: number; time: number | null }[] = [];
  for (const feed of feeds) {
    for (const c of feed.chains) {
      if (c.next === null) continue;
      const times = feed.transfers.filter((t) => t.chain === c.chain && t.time !== null).map((t) => t.time!);
      out.push({
        wallet: feed.address.toLowerCase(),
        chain: c.chain,
        next: c.next,
        time: times.length ? Math.min(...times) : null,
      });
    }
  }
  return out;
}

/**
 * `book`: the visitor's address-book addresses, for the look-alike check (F-051). Every portfolio wallet counts as the
 * person's own: look-alikes of any of them are flagged, and moves between them never are.
 */
export function mergeFeeds(feeds: readonly WalletFeed[], options: { book?: readonly string[] } = {}): MergedFeed {
  const own = new Set(feeds.map((f) => f.address.toLowerCase()));
  const ownWallets = [...own];
  const byKey = new Map<string, FeedItem>();
  for (const feed of feeds) {
    const me = feed.address.toLowerCase();
    const rated = rateTransfers(feed.address, feed.transfers, new Set(feed.hiddenTokens.map((a) => a.toLowerCase())), {
      ownWallets,
      book: options.book,
    });
    for (const t of rated) {
      const other = counterparty(t);
      const between = t.direction !== "self" && own.has(other) && other !== me ? other : null;
      // A move between own wallets is the same transfer in both feeds: one key from what it moved, not whose feed.
      const key = between
        ? `${t.chain}:${t.hash}:${t.asset.address ?? "coin"}:${t.asset.tokenId ?? ""}:${t.amount ?? ""}:${t.from.toLowerCase()}:${t.to.toLowerCase()}`
        : `${me}:${t.chain}:${t.id}`;
      const existing = byKey.get(key);
      // Keep the sender's side of an own move (it reads "moved to …").
      if (existing && !(between && existing.direction === "in" && t.direction === "out")) continue;
      byKey.set(key, {
        ...t,
        wallet: between && t.direction === "in" ? other : me,
        between: between && t.direction === "in" ? me : between,
      });
    }
  }
  const all = [...byKey.values()].sort((a, b) => (b.time ?? 0) - (a.time ?? 0) || b.block - a.block);
  const open = boundaries(feeds);
  const known = open.map((b) => b.time).filter((t): t is number => t !== null);
  // A network with more to read but no dated transfer yet gives no boundary of its own.
  const cutoff = known.length ? Math.max(...known) : null;
  const complete = (t: FeedItem) => cutoff === null || (t.time !== null && t.time > cutoff);
  const items = all.filter(complete);
  return {
    items,
    cutoff,
    heldBack: all.length - items.length,
    more: open.map(({ wallet, chain, next }) => ({ wallet, chain, next })),
  };
}

/** Adds an older page of one wallet to its feed: new transfers appended once, the read networks' cursors updated. */
export function addOlderPage(
  feed: WalletFeed,
  page: { transfers: Transfer[]; chains: ChainActivity[] },
  readChains: readonly string[],
): WalletFeed {
  const seen = new Set(feed.transfers.map((t) => `${t.chain}:${t.id}`));
  return {
    ...feed,
    transfers: [...feed.transfers, ...page.transfers.filter((t) => !seen.has(`${t.chain}:${t.id}`))],
    chains: feed.chains.map((c) =>
      readChains.includes(c.chain) ? (page.chains.find((p) => p.chain === c.chain) ?? { ...c, next: null }) : c,
    ),
  };
}
