/** F-166 Safe multisig viewer: reading Safe's storage words and version strings. */
import { describe, expect, it } from "vitest";
import { addressFromSlot, isSafeVersion } from "@/lib/safe/types";

describe("Safe helpers", () => {
  it("reads an address from a storage word, and nothing from zero or junk", () => {
    expect(addressFromSlot(`0x${"0".repeat(24)}${"ab".repeat(20)}`)).toBe(`0x${"ab".repeat(20)}`);
    expect(addressFromSlot("0x0")).toBeNull();
    expect(addressFromSlot(`0x${"0".repeat(64)}`)).toBeNull();
    expect(addressFromSlot(`0x${"f".repeat(64)}`)).toBeNull();
    expect(addressFromSlot("hello")).toBeNull();
    expect(addressFromSlot(null)).toBeNull();
  });

  it("accepts Safe version strings only", () => {
    for (const v of ["1.1.1", "1.3.0", "1.4.1", "1.3.0+L2"]) expect(isSafeVersion(v)).toBe(true);
    for (const v of ["2.0.0", "v1.3.0", "", 1, "1.3"]) expect(isSafeVersion(v)).toBe(false);
  });
});
