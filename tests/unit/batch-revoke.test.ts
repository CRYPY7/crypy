import { describe, expect, it } from "vitest";
import { TREASURY_ADDRESS } from "@/config/payments";
import { MAX_BATCH_REVOKES, assertBatch, buildBatchRevoke } from "@/wallets/evm/batch-revoke";
import type { PayQuote } from "@/wallets/evm/payment";
import { PERMIT2_ADDRESSES, REVOKE_SELECTORS } from "@/wallets/evm/revoke";
import type { RevokeRequest } from "@/wallets/types";

const OWNER = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const TOKEN = "0x55d398326f99059fF775485246999027B3197955";
const SPENDERS = Array.from({ length: 25 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, "a")}`);

const req = (i: number, set: Partial<RevokeRequest> = {}): RevokeRequest => ({
  chainId: 56,
  owner: OWNER,
  kind: "token",
  token: TOKEN,
  spender: SPENDERS[i]!,
  ...set,
});
const fee = (set: Partial<PayQuote> = {}): PayQuote => ({
  id: "q1",
  chain: "bsc",
  coin: "native",
  token: null,
  to: TREASURY_ADDRESS,
  payer: OWNER.toLowerCase(),
  amountRaw: "1600000000000000",
  ...set,
});

describe("batch revoke (X-27)", () => {
  it("builds the revokes in order, then the fee to the treasury as the last call", () => {
    const batch = buildBatchRevoke(
      [req(0), req(1, { kind: "nft-all" }), req(2, { kind: "permit2", permit2: PERMIT2_ADDRESSES[0] })],
      fee(),
    );
    expect(batch.chainId).toBe(56);
    expect(batch.calls).toHaveLength(4);
    expect(batch.calls.slice(0, 3).map((c) => c.data!.slice(0, 10))).toEqual([
      REVOKE_SELECTORS.approve,
      REVOKE_SELECTORS.setApprovalForAll,
      REVOKE_SELECTORS.permit2,
    ]);
    expect(batch.calls.slice(0, 3).every((c) => c.value === 0n)).toBe(true);
    const last = batch.calls[3]!;
    expect(last.to.toLowerCase()).toBe(TREASURY_ADDRESS.toLowerCase());
    expect(last.data).toBeUndefined();
    expect(last.value).toBe(1_600_000_000_000_000n);
  });

  it("has no fee call for Pro (fee null)", () => {
    const batch = buildBatchRevoke([req(0), req(1)], null);
    expect(batch.calls).toHaveLength(2);
    expect(batch.calls.every((c) => c.value === 0n && c.data)).toBe(true);
  });

  it("refuses too few, too many, repeated, mixed chains or mixed wallets", () => {
    expect(() => buildBatchRevoke([req(0)], null)).toThrow();
    expect(() =>
      buildBatchRevoke(
        Array.from({ length: MAX_BATCH_REVOKES + 1 }, (_, i) => req(i)),
        null,
      ),
    ).toThrow();
    expect(() => buildBatchRevoke([req(0), req(0)], null)).toThrow(/repeated/);
    expect(() => buildBatchRevoke([req(0), req(1, { chainId: 1 })], null)).toThrow(/one chain/);
    expect(() => buildBatchRevoke([req(0), req(1, { owner: SPENDERS[9]! })], null)).toThrow(/one chain/);
  });

  it("refuses a fee in a token, from another wallet, on another chain, or to another address", () => {
    const two = [req(0), req(1)];
    expect(() =>
      buildBatchRevoke(two, fee({ coin: "usdt", token: "0x55d398326f99059fF775485246999027B3197955" })),
    ).toThrow();
    expect(() => buildBatchRevoke(two, fee({ payer: SPENDERS[5]! }))).toThrow(/revoking wallet/);
    expect(() => buildBatchRevoke(two, fee({ chain: "ethereum" }))).toThrow(/another chain/);
    expect(() => buildBatchRevoke(two, fee({ to: SPENDERS[6]! }))).toThrow(/treasury/);
    expect(() => buildBatchRevoke(two, fee({ amountRaw: "0" }))).toThrow();
  });

  it("the final check refuses an added, changed or redirected call", () => {
    const two = [req(0), req(1)];
    const good = buildBatchRevoke(two, fee());
    const extra = { ...good, calls: [...good.calls, { to: SPENDERS[7]! as `0x${string}`, value: 1n }] };
    expect(() => assertBatch(extra, two, fee())).toThrow(/unexpected/);
    const moved = {
      ...good,
      calls: [...good.calls.slice(0, 2), { ...good.calls[2]!, to: SPENDERS[8]! as `0x${string}` }],
    };
    expect(() => assertBatch(moved, two, fee())).toThrow(/treasury/);
    const more = { ...good, calls: [...good.calls.slice(0, 2), { ...good.calls[2]!, value: 2n }] };
    expect(() => assertBatch(more, two, fee())).toThrow(/amount/);
    const paid = { ...good, calls: [{ ...good.calls[0]!, value: 5n }, ...good.calls.slice(1)] };
    expect(() => assertBatch(paid, two, fee())).toThrow();
    const swapped = { ...good, calls: [good.calls[1]!, good.calls[0]!, good.calls[2]!] };
    expect(() => assertBatch(swapped, two, fee())).toThrow();
    expect(() => assertBatch(good, two, fee())).not.toThrow();
  });
});
