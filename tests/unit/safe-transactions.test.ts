import { describe, expect, it } from "vitest";
import { parseSafeTx, parseSafeTxPage, stillPending } from "@/lib/safe/transactions";

/** Safe Transaction Service answers (shape checked 2026-12-07 on api.safe.global) are untrusted input. */
const executed = {
  safe: "0x164cb3676F4A465403F269730F0B4dE0E9D47298",
  to: "0x164cb3676F4A465403F269730F0B4dE0E9D47298",
  value: "0",
  operation: 0,
  nonce: 1,
  executionDate: "2021-05-24T12:19:03Z",
  submissionDate: "2021-05-03T20:39:25.435076Z",
  transactionHash: "0xdaa8e003712947c419009e68aa29902bf9a3d1e7fa6b22cd0c4e4a86b508ccff",
  safeTxHash: "0xef8bb99dd110016063bcc660771ebc86e82d077a0998fdafe8f9ae2ae9697d6e",
  isExecuted: true,
  isSuccessful: true,
  dataDecoded: { method: "addOwnerWithThreshold", parameters: [] },
  confirmationsRequired: 3,
  confirmations: [{}, {}, {}],
};
const queued = (nonce: number, extra: Record<string, unknown> = {}) => ({
  ...executed,
  nonce,
  isExecuted: false,
  isSuccessful: null,
  transactionHash: null,
  executionDate: null,
  value: "1500000000000000000",
  dataDecoded: null,
  confirmations: [{}],
  safeTxHash: `0x${String(nonce).padStart(64, "0")}`,
  ...extra,
});

describe("Safe transactions", () => {
  it("reads an executed transaction", () => {
    const tx = parseSafeTx(executed)!;
    expect(tx).toMatchObject({
      nonce: "1",
      to: "0x164cb3676f4a465403f269730f0b4de0e9d47298",
      method: "addOwnerWithThreshold",
      executed: true,
      successful: true,
      confirmations: 3,
      confirmationsRequired: 3,
      delegateCall: false,
    });
    expect(tx.executedAt).toBe(Date.parse("2021-05-24T12:19:03Z"));
  });

  it("drops malformed entries and never shows unsafe method text", () => {
    expect(parseSafeTx({ ...executed, to: "0x123" })).toBeNull();
    expect(parseSafeTx({ ...executed, value: "-1" })).toBeNull();
    expect(parseSafeTx({ ...executed, safeTxHash: "nope" })).toBeNull();
    expect(parseSafeTx({ ...executed, confirmationsRequired: -2 })).toBeNull();
    expect(parseSafeTx({ ...executed, dataDecoded: { method: "<img src=x>" } })!.method).toBeNull();
    expect(parseSafeTx({ ...executed, operation: 1 })!.delegateCall).toBe(true);
    expect(parseSafeTxPage({ results: "x" })).toBeNull();
    expect(parseSafeTxPage({ results: [executed, { bad: true }], next: "https://x" })).toMatchObject({ more: true });
  });

  it("pending: only nonces still ahead of the Safe's own, oldest first", () => {
    const page = parseSafeTxPage({ results: [queued(9), queued(7), queued(4), executed] })!;
    const pending = stillPending(page.items, "7");
    expect(pending.map((t) => t.nonce)).toEqual(["7", "9"]);
    expect(pending[0]!.successful).toBeNull();
    expect(pending[0]!.transactionHash).toBeNull();
  });
});
