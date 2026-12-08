import { describe, expect, it } from "vitest";
import {
  APPROVAL_FOR_ALL_TOPIC,
  APPROVAL_TOPIC,
  type RangeAnswer,
  type RawApprovalLog,
  leadsFromLogs,
  searchAllRanges,
  tooManyResults,
} from "@/lib/approvals/full-history";
import { LIMITS } from "@/lib/plans/plans";

const OWNER = `0x${"0".repeat(24)}${"ab".repeat(20)}`;
const word = (hex: string) => `0x${hex.padStart(64, "0")}`;
const SPENDER_A = "11".repeat(20);
const SPENDER_B = "22".repeat(20);
const TOKEN = `0x${"33".repeat(20)}`;
const NFT = `0x${"44".repeat(20)}`;

const log = (over: Partial<RawApprovalLog> & { topics: string[] }): RawApprovalLog => ({
  address: TOKEN,
  data: word("1"),
  blockNumber: "0x10",
  logIndex: "0x0",
  transactionHash: `0x${"aa".repeat(32)}`,
  ...over,
});

describe("full-history approval leads", () => {
  it("keeps the newest event per token and spender and drops cleared ones", () => {
    const leads = leadsFromLogs(
      [
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A)], blockNumber: "0x10" }),
        // Later: allowance set to 0, so this pair is no longer a lead.
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A)], blockNumber: "0x20", data: word("0") }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_B)], blockNumber: "0x15" }),
        log({ topics: [APPROVAL_FOR_ALL_TOPIC, OWNER, word(SPENDER_A)], address: NFT, blockNumber: "0x30" }),
        log({ topics: [APPROVAL_FOR_ALL_TOPIC, OWNER, word(SPENDER_B)], address: NFT, data: word("0") }),
      ],
      100,
    );
    expect(leads.map((l) => [l.kind, l.token, l.spender])).toEqual([
      ["nft-all", NFT, `0x${SPENDER_A}`],
      ["token", TOKEN, `0x${SPENDER_B}`],
    ]);
  });

  it("an item's newest approval decides, and a move to nobody clears it", () => {
    const leads = leadsFromLogs(
      [
        log({
          topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A), word("7")],
          address: NFT,
          data: "0x",
          blockNumber: "0x1",
        }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word("0"), word("7")], address: NFT, data: "0x", blockNumber: "0x2" }),
        log({
          topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_B), word("9")],
          address: NFT,
          data: "0x",
          blockNumber: "0x3",
        }),
      ],
      100,
    );
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ kind: "nft-one", tokenId: "9", spender: `0x${SPENDER_B}` });
  });

  it("skips malformed provider answers and keeps at most `max` leads", () => {
    const leads = leadsFromLogs(
      [
        log({ topics: [APPROVAL_TOPIC, OWNER, "0xnothex"] }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A)], address: "not an address" }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A)], blockNumber: "12" }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_A)] }),
        log({ topics: [APPROVAL_TOPIC, OWNER, word(SPENDER_B)] }),
      ],
      1,
    );
    expect(leads).toHaveLength(1);
  });
});

describe("full-history search ranges", () => {
  it("reads Alchemy's suggested range from a too-many-results refusal", () => {
    expect(
      tooManyResults(
        "Log response size exceeded. You can make eth_getLogs requests with up to a 2K block range and no limit on the response size, or you can request any block range with a cap of 10K logs in the response. Based on your parameters, this block range should work: [0x0, 0x1f4]",
      ),
    ).toEqual({ fits: { from: 0n, to: 500n } });
    // BNB Chain, busy wallet (seen 2026-12-08): Alchemy's 10 s query limit, with the range that would work.
    expect(
      tooManyResults(
        "Query timeout exceeded. Consider reducing your block range. Based on your parameters and the response size limit, this block range should work: [0x0, 0x41e3d26]",
      ),
    ).toEqual({ fits: { from: 0n, to: 0x41e3d26n } });
    expect(tooManyResults("query returned more than 10000 results")).toEqual({ fits: null });
    expect(tooManyResults("execution reverted")).toBeNull();
  });

  it("one search covers the whole history when it fits", async () => {
    const calls: [bigint, bigint][] = [];
    const result = await searchAllRanges(
      async (from, to) => {
        calls.push([from, to]);
        return { kind: "ok", logs: [] };
      },
      1_000n,
      12,
    );
    expect(calls).toEqual([[0n, 1_000n]]);
    expect(result.coverage).toEqual({ status: "complete", toBlock: "1000" });
  });

  it("splits at the suggested range, newest part first, until everything is covered", async () => {
    const calls: [bigint, bigint][] = [];
    const search = async (from: bigint, to: bigint): Promise<RangeAnswer> => {
      calls.push([from, to]);
      if (from === 0n && to === 1_000n) return { kind: "too-many", fits: { from: 0n, to: 400n } };
      if (from === 401n && to === 1_000n) return { kind: "too-many", fits: null };
      return { kind: "ok", logs: [] };
    };
    const result = await searchAllRanges(search, 1_000n, 12);
    expect(calls).toEqual([
      [0n, 1_000n],
      [401n, 1_000n],
      [701n, 1_000n],
      [401n, 700n],
      [0n, 400n],
    ]);
    expect(result.coverage.status).toBe("complete");
  });

  it("says how far back it reached when the search limit or a failure stops it", async () => {
    const limited = await searchAllRanges(
      async (from, to) => (to - from > 100n ? { kind: "too-many", fits: null } : { kind: "ok", logs: [] }),
      1_000n,
      6,
    );
    expect(limited.coverage.status).toBe("partial");
    if (limited.coverage.status === "partial") expect(limited.coverage.fromBlock).toBe("876");

    // No search starts after the deadline.
    let clock = 0;
    const timed = await searchAllRanges(
      async (from, to) => {
        clock += 10_000;
        return to - from > 100n ? { kind: "too-many", fits: null } : { kind: "ok", logs: [] };
      },
      1_000n,
      12,
      25_000,
      () => clock,
    );
    expect(timed.searches).toBe(3);

    const failed = await searchAllRanges(async () => ({ kind: "failed" }), 1_000n, 12);
    expect(failed.coverage).toEqual({ status: "unavailable" });
  });
});

describe("full-history search is Pro only", () => {
  it("only the Pro plan has it", () => {
    expect(LIMITS.visitor.fullApprovalHistory).toBe(false);
    expect(LIMITS.free.fullApprovalHistory).toBe(false);
    expect(LIMITS.pro.fullApprovalHistory).toBe(true);
  });
});
