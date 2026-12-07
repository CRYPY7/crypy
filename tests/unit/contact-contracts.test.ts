import { describe, expect, it } from "vitest";
import { contactCandidates, contactFindings } from "@/lib/activity/contact-contracts";
import type { Transfer } from "@/lib/activity/types";

const ME = "0x" + "aa".repeat(20);
const A = "0x" + "01".repeat(20);
const B = "0x" + "02".repeat(20);
const KNOWN = "0x" + "03".repeat(20);

const tr = (over: Partial<Transfer>): Transfer => ({
  id: Math.random().toString(),
  chain: "bsc",
  hash: "0x" + "11".repeat(32),
  block: 1,
  time: 1_000,
  direction: "out",
  kind: "token",
  internal: false,
  from: ME,
  to: A,
  asset: { address: null, symbol: "BNB", decimals: 18, tokenId: null },
  amount: "1",
  valueNowUsd: null,
  ...over,
});

describe("contracts the wallet sent to (F-049 follow-up)", () => {
  it("collects only outgoing recipients, newest first, merged per network and address, minus exclusions", () => {
    const list = contactCandidates(
      ME,
      [
        tr({ to: A, block: 5, time: 500 }),
        tr({ to: A, block: 9, time: 900, hash: "0x" + "22".repeat(32) }),
        tr({ to: B, block: 7, time: 700 }),
        tr({ to: KNOWN, block: 8, time: 800 }),
        tr({ direction: "in", from: B, to: ME, block: 10, time: 1_000 }),
        tr({ to: "0x" + "00".repeat(20), block: 11, time: 1_100 }),
      ],
      (_chain, a) => a === KNOWN,
    );
    expect(list.map((c) => [c.address, c.count])).toEqual([
      [A, 2],
      [B, 1],
    ]);
    expect(list[0]!.last).toEqual({ hash: "0x" + "22".repeat(32), time: 900, block: 9 });
  });

  it("flags unpublished code and contracts younger than 30 days at the latest transfer, nothing else", () => {
    const day = 86_400;
    const candidates = [
      { chain: "bsc", address: A, count: 1, last: { hash: "0x1", time: 100 * day, block: 1 } },
      { chain: "bsc", address: B, count: 1, last: { hash: "0x2", time: 100 * day, block: 2 } },
      { chain: "bsc", address: KNOWN, count: 1, last: { hash: "0x3", time: 100 * day, block: 3 } },
    ];
    const findings = contactFindings(candidates, [
      { chain: "bsc", address: A, verified: false, createdAt: 10 * day },
      { chain: "bsc", address: B, verified: null, createdAt: 95 * day },
      { chain: "bsc", address: KNOWN, verified: true, createdAt: 99 * day - 1 },
    ]);
    expect(findings.map((f) => [f.address, f.unverified, f.newDays])).toEqual([
      [A, true, null],
      [B, false, 5],
      [KNOWN, false, 1],
    ]);
    // Unknown facts give no finding.
    expect(contactFindings(candidates, [{ chain: "bsc", address: A, verified: null, createdAt: null }])).toEqual([]);
  });
});
