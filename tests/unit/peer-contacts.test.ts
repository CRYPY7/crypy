/** F-051 follow-up: the Watchlist checker's real contacts, seeded from saved activity and reported when new. */
import { describe, expect, it } from "vitest";
import type { Transfer } from "@/lib/activity/types";
import { PEER_DAYS, type PeerMemory, type PricedMovement, peersFromActivity, rememberPeers } from "@/lib/alerts/build";

const ME = "0x4b2e000000000000000000000000000000091c7a";
const FRIEND = "0x1111222233334444555566667777888899990000";
const FAKE_FRIEND = "0x1111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa0000";
const SHOP = "0x2222222222222222222222222222222222222222";
const OLD = "0x3333333333333333333333333333333333333333";
const USDT_BSC = "0x55d398326f99059fF775485246999027B3197955";
const NOW = 1_790_000_000_000;
const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

const tr = (over: Partial<Transfer>): Transfer => ({
  id: Math.random().toString(36),
  chain: "bsc",
  hash: H(9),
  block: 10,
  time: NOW / 1000 - 3600,
  direction: "out",
  kind: "token",
  internal: false,
  from: ME,
  to: FRIEND,
  asset: { address: USDT_BSC, symbol: "USDT", decimals: 18, tokenId: null },
  amount: "5000000000000000000",
  valueNowUsd: 5,
  ...over,
});

describe("contacts from saved activity", () => {
  it("keeps real counterparties of the last 30 days, never poisoners, spam, zero or dust", () => {
    const peers = peersFromActivity(
      ME,
      [
        tr({ hash: H(1), block: 1 }),
        tr({ direction: "in", from: SHOP, to: ME, hash: H(2), block: 2 }),
        // A look-alike of FRIEND sends 0: suspicious, never a contact.
        tr({ direction: "in", from: FAKE_FRIEND, to: ME, amount: "0", hash: H(3), block: 3 }),
        // Dust from a stranger.
        tr({ direction: "in", from: OLD, to: ME, amount: "1", valueNowUsd: 0.000001, hash: H(4), block: 4 }),
        // Too old.
        tr({ to: OLD, hash: H(5), block: 0, time: NOW / 1000 - (PEER_DAYS + 1) * 86_400 }),
      ],
      NOW,
    );
    expect([...peers.keys()].sort()).toEqual([FRIEND, SHOP].sort());
    expect(peers.get(FRIEND)).toBe(NOW - 3_600_000);
  });

  it("nothing saved: no contacts", () => {
    expect(peersFromActivity(ME, [], NOW).size).toBe(0);
  });
});

describe("rememberPeers", () => {
  const m = (to: string): PricedMovement =>
    ({
      standard: "erc20",
      token: USDT_BSC,
      symbol: "USDT",
      from: ME,
      to,
      amount: 10n ** 20n,
      usd: 100,
      txHash: H(1),
      txFrom: ME,
    }) as unknown as PricedMovement;

  it("reports the wallets that gained a contact, not ones that only saw a known contact again", () => {
    const memory: PeerMemory = new Map();
    expect([...rememberPeers(memory, "bsc", [m(FRIEND)], new Set([ME]), NOW)]).toEqual([ME]);
    expect(rememberPeers(memory, "bsc", [m(FRIEND)], new Set([ME]), NOW + 1).size).toBe(0);
    expect(memory.get(ME)?.get(FRIEND)).toBe(NOW + 1);
  });
});
