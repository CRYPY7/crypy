import { describe, expect, it } from "vitest";
import type { ChainActivity, Transfer } from "@/lib/activity/types";
import { addOlderPage, mergeFeeds } from "@/lib/portfolio/activity";

const A = "0x" + "a".repeat(40);
const B = "0x" + "b".repeat(40);
const X = "0x" + "c".repeat(40);
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");

const transfer = (over: Partial<Transfer> & { n: number }): Transfer => ({
  id: `${hash(over.n)}:0`,
  chain: "ethereum",
  hash: hash(over.n),
  block: over.n,
  time: 1_000 + over.n,
  direction: "in",
  kind: "coin",
  internal: false,
  from: X,
  to: A,
  asset: { address: null, symbol: "ETH", decimals: 18, tokenId: null },
  amount: "1000000000000000000",
  valueNowUsd: 3000,
  ...over,
});
const chain = (key: string, next: number | null): ChainActivity => ({
  chain: key,
  source: "history",
  next,
  first: null,
  internalIncluded: true,
});

describe("portfolio activity feed", () => {
  it("merges wallets newest first and shows a move between own wallets once, from the sender's side", () => {
    const move = { n: 5, from: A, to: B };
    const merged = mergeFeeds([
      {
        address: A,
        chains: [chain("ethereum", null)],
        hiddenTokens: [],
        transfers: [transfer({ n: 1 }), transfer({ ...move, direction: "out" })],
      },
      {
        address: B,
        chains: [chain("ethereum", null)],
        hiddenTokens: [],
        transfers: [transfer({ ...move, id: "other-id", direction: "in" }), transfer({ n: 3, to: B })],
      },
    ]);
    expect(merged.items.map((i) => [i.block, i.wallet, i.between])).toEqual([
      [5, A, B],
      [3, B, null],
      [1, A, null],
    ]);
    expect(merged.cutoff).toBeNull();
    expect(merged.more).toEqual([]);
  });

  it("keeps a move whose sender side wasn't read, under the sender", () => {
    const merged = mergeFeeds([
      { address: A, chains: [chain("ethereum", null)], hiddenTokens: [], transfers: [] },
      {
        address: B,
        chains: [chain("ethereum", null)],
        hiddenTokens: [],
        transfers: [transfer({ n: 2, from: A, to: B, direction: "in" })],
      },
    ]);
    expect(merged.items.map((i) => [i.wallet, i.between])).toEqual([[A, B]]);
  });

  it("holds back what is older than the newest unread boundary, and lists what to read next", () => {
    const merged = mergeFeeds([
      {
        address: A,
        chains: [chain("ethereum", 40), chain("bsc", null)],
        hiddenTokens: [],
        transfers: [transfer({ n: 50 }), transfer({ n: 45 }), transfer({ n: 10, chain: "bsc" })],
      },
      { address: B, chains: [chain("ethereum", null)], hiddenTokens: [], transfers: [transfer({ n: 30, to: B })] },
    ]);
    // A's Ethereum history is read down to time 1,045: anything older could be missing.
    expect(merged.cutoff).toBe(1_045);
    expect(merged.items.map((i) => i.block)).toEqual([50]);
    expect(merged.heldBack).toBe(3);
    expect(merged.more).toEqual([{ wallet: A, chain: "ethereum", next: 40 }]);
  });

  it("adds an older page once and updates only the networks that were read", () => {
    const feed = {
      address: A,
      chains: [chain("ethereum", 40), chain("bsc", 7)],
      hiddenTokens: [],
      transfers: [transfer({ n: 45 })],
    };
    const next = addOlderPage(
      feed,
      { transfers: [transfer({ n: 45 }), transfer({ n: 40 })], chains: [chain("ethereum", null)] },
      ["ethereum"],
    );
    expect(next.transfers.map((t) => t.block)).toEqual([45, 40]);
    expect(next.chains).toEqual([chain("ethereum", null), chain("bsc", 7)]);
  });

  it("flags spam per wallet as the Activity tab does", () => {
    const merged = mergeFeeds([
      {
        address: A,
        chains: [chain("ethereum", null)],
        hiddenTokens: [],
        transfers: [
          transfer({
            n: 1,
            kind: "token",
            asset: { address: X, symbol: "Claim at evil.com", decimals: 18, tokenId: null },
          }),
        ],
      },
    ]);
    expect(merged.items[0]!.spam).toBe("link-in-name");
  });
});
