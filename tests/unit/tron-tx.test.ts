/** The Tron transaction reader (step 1 part C) with fixed answers shaped like Tron's HTTP API. */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const USDT_HEX = "a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const ALICE = "f33b2a9c9c79fddde2f0533dbc0d2f5b14457d13";
const BOB = "29228e5d382b7a2c2a0dbc05e6d6507f4dbb3bbe";
const ID = "6c27ada7e46877a474de2cd7cd34cb3c0d894e795d2a3214e745ee104b2c8a1b";
const word = (hex: string) => hex.padStart(64, "0");
const TRANSFER = "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const APPROVAL = "8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";

const call = (ret: string, extra: object = {}) => ({
  txID: ID,
  ret: [{ contractRet: ret }],
  raw_data: {
    timestamp: 1796744170000,
    contract: [
      {
        type: "TriggerSmartContract",
        parameter: {
          value: {
            owner_address: `41${ALICE}`,
            contract_address: `41${USDT_HEX}`,
            data: `a9059cbb${word(BOB)}${word("44b034")}`,
            ...extra,
          },
        },
      },
    ],
  },
});

describe("Tron transactions", () => {
  it("a USDT transfer: function, cost, and the TRC-20 transfer from its log", async () => {
    const { readTronTx } = await import("@/server/chains/tron/tx");
    const { tronFromHex } = await import("@/lib/chains/tron-address");
    const tx = readTronTx(ID, call("SUCCESS"), {
      id: ID,
      blockNumber: 88689868,
      blockTimeStamp: 1796744172000,
      receipt: {
        energy_usage: 64284,
        origin_energy_usage: 1,
        energy_usage_total: 64285,
        net_usage: 345,
        result: "SUCCESS",
      },
      log: [
        { address: USDT_HEX, topics: [TRANSFER, word(ALICE), word(BOB)], data: word("44b034") },
        // An NFT-style event (4 topics) and a malformed one are skipped.
        { address: USDT_HEX, topics: [TRANSFER, word(ALICE), word(BOB), word("1")], data: "" },
        { address: USDT_HEX, topics: [TRANSFER, "ff".repeat(32), word(BOB)], data: word("1") },
        { address: USDT_HEX, topics: [APPROVAL, word(ALICE), word(BOB)], data: "f".repeat(64) },
      ],
    })!;
    expect(tx).toMatchObject({
      status: "success",
      failure: null,
      type: "TriggerSmartContract",
      call: true,
      method: "a9059cbb",
      from: tronFromHex(`41${ALICE}`),
      to: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
      amountSun: "0",
      blockNumber: "88689868",
      time: 1796744172000,
      fee: { burnedSun: "0", energyTotal: 64285, energyStaked: 64284, energyByContract: 1, bandwidth: 345 },
      logsCut: false,
    });
    expect(tx.transfers).toEqual([
      {
        token: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
        from: tronFromHex(`41${ALICE}`),
        to: tronFromHex(`41${BOB}`),
        raw: "4501556",
      },
    ]);
    expect(tx.approvals).toEqual([
      {
        token: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
        owner: tronFromHex(`41${ALICE}`),
        spender: tronFromHex(`41${BOB}`),
        raw: (2n ** 256n - 1n).toString(),
      },
    ]);
  });

  it("a failed call says why; a transaction not yet in a block is pending", async () => {
    const { readTronTx } = await import("@/server/chains/tron/tx");
    const failed = readTronTx(ID, call("OUT_OF_ENERGY"), {
      id: ID,
      blockNumber: 1,
      fee: 2_500_000,
      result: "FAILED",
      receipt: { energy_fee: 2_500_000, result: "OUT_OF_ENERGY" },
    })!;
    expect(failed.status).toBe("reverted");
    expect(failed.failure).toBe("OUT_OF_ENERGY");
    expect(failed.fee).toMatchObject({ burnedSun: "2500000", energyBurnedSun: "2500000" });
    const pending = readTronTx(ID, call("SUCCESS"), {})!;
    expect(pending.status).toBe("pending");
    expect(pending.blockNumber).toBeNull();
    expect(pending.time).toBe(1796744170000);
  });

  it("a TRX transfer and a TRC-10 transfer; a different txID is refused", async () => {
    const { readTronTx } = await import("@/server/chains/tron/tx");
    const plain = (type: string, value: object) => ({
      txID: ID,
      ret: [{ contractRet: "SUCCESS" }],
      raw_data: { contract: [{ type, parameter: { value: { owner_address: `41${ALICE}`, ...value } } }] },
    });
    const trx = readTronTx(ID, plain("TransferContract", { to_address: `41${BOB}`, amount: 2_000_000 }), {
      blockNumber: 5,
      fee: 267_000,
      receipt: { net_fee: 267_000 },
    })!;
    expect(trx).toMatchObject({ call: false, method: null, amountSun: "2000000", trc10: null });
    expect(trx.fee).toMatchObject({ burnedSun: "267000", bandwidth: 0, bandwidthBurnedSun: "267000" });
    const trc10 = readTronTx(
      ID,
      plain("TransferAssetContract", { to_address: `41${BOB}`, amount: 9_999_999, asset_name: "31303035323130" }),
      { blockNumber: 5 },
    )!;
    expect(trc10.trc10).toEqual({ id: "1005210", raw: "9999999" });
    expect(readTronTx("ab".repeat(32), plain("TransferContract", {}), {})).toBeNull();
  });
});
