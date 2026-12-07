import { describe, expect, it } from "vitest";
import { addressFromQr } from "@/lib/search/qr-address";

const V = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";

describe("address QR reader (F-213)", () => {
  it("reads a plain address (checksummed or lower case)", () => {
    expect(addressFromQr(V)).toBe(V);
    expect(addressFromQr(` ${V.toLowerCase()} `)).toBe(V);
  });

  it("reads EIP-681 links, including a token transfer's recipient", () => {
    expect(addressFromQr(`ethereum:${V}`)).toBe(V);
    expect(addressFromQr(`ethereum:${V}@56`)).toBe(V);
    expect(addressFromQr(`ethereum:pay-${V}@1?value=1e18`)).toBe(V);
    expect(addressFromQr(`ethereum:${USDT}@1/transfer?address=${V}&uint256=1000000`)).toBe(V);
    expect(addressFromQr(`ethereum:${USDT}@1/transfer?uint256=1`)).toBeNull();
  });

  it("refuses a damaged checksum, two addresses, junk and over-long text", () => {
    expect(addressFromQr(V.replace("d8dA", "d8Da"))).toBeNull();
    expect(addressFromQr(`${V} ${USDT}`)).toBeNull();
    expect(addressFromQr("hello")).toBeNull();
    expect(addressFromQr(`x${"a".repeat(3000)}${V}`)).toBeNull();
    expect(addressFromQr(`Send to: ${V}`)).toBe(V);
  });
});
