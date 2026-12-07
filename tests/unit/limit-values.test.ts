import { describe, expect, it } from "vitest";
import { toFunctionSelector } from "viem";
import { limitGetters, readLimitValues } from "@/server/chains/evm/security/limit-values";

/** Fake bytecode: one PUSH4 per selector, as a compiled dispatcher has. */
const code = (...names: string[]) =>
  "0x6080" + names.map((n) => "63" + toFunctionSelector(`${n}()`).slice(2)).join("") + "00";

const TOKEN = "0x" + "ab".repeat(20);

describe("limit getters (F-053 current values)", () => {
  it("finds the first known getter of each kind in any code", () => {
    expect(limitGetters([code("maxWallet"), code("_maxTxAmount", "maxTx")])).toEqual({
      maxTx: "_maxTxAmount",
      maxWallet: "maxWallet",
    });
  });

  it("returns nulls when no known getter is present", () => {
    expect(limitGetters([code("totalSupply", "owner")])).toEqual({ maxTx: null, maxWallet: null });
    expect(limitGetters([])).toEqual({ maxTx: null, maxWallet: null });
  });

  it("ignores a selector hidden inside PUSH data", () => {
    const sel = toFunctionSelector("maxTx()").slice(2);
    expect(limitGetters(["0x7f" + "63" + sel + "00".repeat(27)]).maxTx).toBeNull();
  });
});

describe("readLimitValues", () => {
  const fake = (results: unknown[]) => {
    const calls: unknown[] = [];
    const client = {
      multicall: async (args: { contracts: unknown[] }) => {
        calls.push(args);
        return results;
      },
    };
    return { client: client as never, calls };
  };

  it("makes no call when the token has no such getter", async () => {
    const { client, calls } = fake([]);
    expect(await readLimitValues(client, TOKEN, [code("owner")])).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("reads both values in one multicall", async () => {
    const { client, calls } = fake([
      { status: "success", result: 1000n },
      { status: "success", result: 2000n },
    ]);
    expect(await readLimitValues(client, TOKEN, [code("maxTransactionAmount", "maxWalletSize")])).toEqual({
      maxTx: { getter: "maxTransactionAmount", raw: "1000" },
      maxWallet: { getter: "maxWalletSize", raw: "2000" },
    });
    expect(calls).toHaveLength(1);
  });

  it("drops failed or malformed answers", async () => {
    const { client } = fake([{ status: "failure" }, { status: "success", result: "123" }]);
    expect(await readLimitValues(client, TOKEN, [code("maxTx", "maxWallet")])).toBeNull();
    const one = fake([{ status: "failure" }, { status: "success", result: 5n }]);
    expect(await readLimitValues(one.client, TOKEN, [code("maxTx", "maxWallet")])).toEqual({
      maxTx: null,
      maxWallet: { getter: "maxWallet", raw: "5" },
    });
  });
});
