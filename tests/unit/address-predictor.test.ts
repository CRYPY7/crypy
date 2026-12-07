import { describe, expect, it } from "vitest";
import { normalizeSalt, predictCreate, predictCreate2 } from "@/modules/tools/address-predictor/predict";

describe("contract address predictor (X-04)", () => {
  it("CREATE: deployer and nonce (documented example)", () => {
    expect(predictCreate("0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0", "0")).toEqual({
      ok: true,
      address: "0xcd234A471b72ba2F1Ccf0A70FCABA648a5eeCD8d",
    });
  });

  it("CREATE2: EIP-1014 test vectors, from init code or its hash", () => {
    const zero = "0x0000000000000000000000000000000000000000";
    const a = predictCreate2(zero, "0x00", "0x00", "init-code");
    expect(a).toMatchObject({ ok: true, address: "0x4D1A2e2bB4F88F0250f26Ffff098B0b30B26BF38" });
    expect(predictCreate2(zero, "0x00", (a as { initCodeHash: string }).initCodeHash, "init-code-hash")).toMatchObject({
      address: "0x4D1A2e2bB4F88F0250f26Ffff098B0b30B26BF38",
    });
    // EIP-1014 example 2: deployer 0xdeadbeef…, salt 0x…feed…, init code 0x00.
    expect(
      predictCreate2(
        "0xdeadbeef00000000000000000000000000000000",
        "0x000000000000000000000000feed000000000000000000000000000000000000",
        "0x00",
        "init-code",
      ),
    ).toMatchObject({ address: "0xD04116cDd17beBE565EB2422F2497E06cC1C9833" });
  });

  it("pads a short salt on the left to 32 bytes", () => {
    expect(normalizeSalt("0x1")).toBe(`0x${"0".repeat(63)}1`);
    expect(normalizeSalt("0x" + "f".repeat(65))).toBeNull();
    expect(normalizeSalt("123")).toBeNull();
  });

  it("names each bad input", () => {
    expect(predictCreate("0x123", "0")).toEqual({ ok: false, error: "badAddress" });
    expect(predictCreate("0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0", "-1")).toEqual({ ok: false, error: "badNonce" });
    expect(predictCreate("0x6ac7ea33f8831ea9dcc53393aaa88b25a785dbf0", "18446744073709551616")).toEqual({
      ok: false,
      error: "badNonce",
    });
    const f = "0x0000000000000000000000000000000000000000";
    expect(predictCreate2(f, "zz", "0x00", "init-code")).toEqual({ ok: false, error: "badSalt" });
    expect(predictCreate2(f, "0x00", "0x0", "init-code")).toEqual({ ok: false, error: "badCode" });
    expect(predictCreate2(f, "0x00", "0x1234", "init-code-hash")).toEqual({ ok: false, error: "badHash" });
  });
});
