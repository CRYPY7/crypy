import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { pad, toHex } from "viem";
import { type ApprovalEvent, TOPICS, buildHistories, readApprovalLogs, statusOf } from "@/lib/approvals/history";

const OWNER = "0x" + "a".repeat(40);
const OTHER = "0x" + "9".repeat(40);
const TOKEN = "0x" + "1".repeat(40);
const NFT = "0x" + "2".repeat(40);
const ROUTER = "0x" + "3".repeat(40);
const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
const t = (a: string) => pad(a as `0x${string}`);
const n = (v: bigint) => pad(toHex(v));
const base = { chain: "ethereum", tx: "0x" + "f".repeat(64), block: 10, time: 1_000, ownTx: true };
const MAX = 2n ** 256n - 1n;

describe("reading approval logs", () => {
  it("reads token, approve-all, single-NFT and Permit2 events of the wallet only", () => {
    const events = readApprovalLogs(
      [
        { address: TOKEN, topics: [TOPICS.approval, t(OWNER), t(ROUTER)], data: n(MAX), logIndex: 0 },
        { address: TOKEN, topics: [TOPICS.approval, t(OTHER), t(ROUTER)], data: n(5n), logIndex: 1 },
        { address: NFT, topics: [TOPICS.approvalForAll, t(OWNER), t(ROUTER)], data: n(1n), logIndex: 2 },
        { address: NFT, topics: [TOPICS.approval, t(OWNER), t(ROUTER), n(42n)], data: "0x", logIndex: 3 },
        {
          address: PERMIT2,
          topics: [TOPICS.permit2Approval, t(OWNER), t(TOKEN), t(ROUTER)],
          data: n(1000n) + n(2_000n).slice(2),
          logIndex: 4,
        },
        {
          address: PERMIT2,
          topics: [TOPICS.permit2Lockdown, t(OWNER)],
          data: t(TOKEN) + t(ROUTER).slice(2),
          logIndex: 5,
        },
        { address: TOKEN, topics: [TOPICS.approval, t(OWNER)], data: n(1n), logIndex: 6 },
        { address: TOKEN, topics: [TOPICS.approval, t(OWNER), t(ROUTER)], data: "0x12", logIndex: 7 },
      ],
      OWNER,
      base,
      [PERMIT2],
    );
    expect(events.map((e) => [e.kind, e.token, e.spender, e.amount, e.expiration, e.logIndex])).toEqual([
      ["token", TOKEN, ROUTER, MAX.toString(), null, 0],
      ["nft-all", NFT, ROUTER, "1", null, 2],
      ["nft-one", NFT, ROUTER, "42", null, 3],
      ["permit2", TOKEN, ROUTER, "1000", 2000, 4],
      ["permit2", TOKEN, ROUTER, "0", 0, 5],
    ]);
  });
});

const event = (over: Partial<ApprovalEvent> & { block: number }): ApprovalEvent => ({
  chain: "ethereum",
  tx: `0x${over.block.toString(16).padStart(64, "0")}`,
  time: 1_000 + over.block,
  logIndex: 0,
  kind: "token",
  token: TOKEN,
  spender: ROUTER,
  amount: "0",
  expiration: null,
  ownTx: true,
  viaPermit2: false,
  ...over,
});

describe("approval timelines", () => {
  it("names each change and counts spends separately", () => {
    const [h] = buildHistories([
      event({ block: 5, amount: "100" }),
      event({ block: 6, amount: "60", ownTx: false }), // spent 40
      event({ block: 7, amount: "500" }),
      event({ block: 8, amount: "200" }),
      event({ block: 9, amount: "0" }),
      event({ block: 3, amount: "0" }), // a revoke before any grant
    ]);
    expect(h!.steps.map((s) => s.step)).toEqual(["revoked", "granted", "raised", "lowered", "revoked"]);
    expect(h!.spends).toBe(1);
    expect(h!.lastUsed).toBe(1_006);
  });

  it("marks signed permits and drops spends with no grant in view", () => {
    const histories = buildHistories([
      event({ block: 4, amount: "70", ownTx: false, token: NFT }),
      event({ block: 5, amount: "100", ownTx: false }),
    ]);
    expect(histories).toHaveLength(2);
    expect(histories.find((h) => h.token === TOKEN)!.steps[0]!.step).toBe("permit");
  });

  it("works out today's status", () => {
    const [h] = buildHistories([event({ block: 5, amount: "100" })]);
    expect(statusOf(h!, 100n, 0)).toBe("active");
    expect(statusOf(h!, 0n, 0)).toBe("used-up");
    expect(statusOf(h!, null, 0)).toBe("unknown");
    const [r] = buildHistories([event({ block: 5, amount: "100" }), event({ block: 6, amount: "0" })]);
    expect(statusOf(r!, 0n, 0)).toBe("revoked");
    expect(statusOf(r!, 5n, 0)).toBe("active");
    const [p] = buildHistories([event({ block: 5, kind: "permit2", amount: "100", expiration: 1_500 })]);
    expect(statusOf(p!, 100n, 2_000)).toBe("expired");
    expect(statusOf(p!, 100n, 1_000)).toBe("active");
  });
});

describe("leads for the Approvals list", () => {
  it("keeps what may still hold, newest first, leaves out revoked ones and single NFTs no longer approved", async () => {
    const { leadsOf } = await import("@/server/approval-history/service");
    const histories = buildHistories([
      event({ block: 5, amount: "100" }),
      event({ block: 6, spender: OTHER, amount: "100" }),
      event({ block: 7, spender: OTHER, amount: "0" }),
      event({ block: 8, kind: "nft-one", token: NFT, amount: "7" }),
      event({ block: 9, kind: "nft-all", token: NFT, amount: "1" }),
      // An item approved earlier that has since moved (its approval is cleared on-chain).
      event({ block: 4, kind: "nft-one", token: NFT, spender: OTHER, amount: "9" }),
    ]);
    const rows = histories.map((h) => ({
      ...h,
      status: statusOf(h, h.lastAmount === "0" || (h.kind === "nft-one" && h.spender === OTHER) ? 0n : 1n, 0),
      allowanceNow: null,
      tokenSymbol: null,
      tokenDecimals: null,
      spenderName: null,
      spenderFlagged: false,
    }));
    expect(leadsOf(rows)).toEqual([
      { kind: "nft-all", token: NFT, spender: ROUTER },
      { kind: "nft-one", token: NFT, spender: ROUTER, tokenId: "7" },
      { kind: "token", token: TOKEN, spender: ROUTER },
    ]);
  });
});
