/** Tron addresses (Tron step 1): base58check both ways, checksum, the hex forms. Vectors checked against Tronscan. */
import { describe, expect, it } from "vitest";
import { isTronAddress, parseTronAddress, tronFromHex, tronToEvmHex } from "@/lib/chains/tron-address";

const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const USDT_HEX = "a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const WTRX = "TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR";
const WTRX_HEX = "891cdb91d149f23b1a45d9c5ca78a88d0cb44c18";

describe("Tron addresses", () => {
  it("base58check to hex and back", () => {
    expect(tronToEvmHex(USDT)).toBe(`0x${USDT_HEX}`);
    expect(tronToEvmHex(WTRX)).toBe(`0x${WTRX_HEX}`);
    expect(tronFromHex(`0x${USDT_HEX}`)).toBe(USDT);
    expect(tronFromHex(`41${WTRX_HEX}`)).toBe(WTRX);
    expect(tronFromHex(USDT_HEX.toUpperCase())).toBe(USDT);
  });

  it("checks the checksum", () => {
    expect(parseTronAddress(USDT)).toEqual({ normalized: USDT, checksumValid: true });
    expect(isTronAddress(USDT)).toBe(true);
    // One character changed: the shape still fits, the checksum doesn't.
    const typo = USDT.slice(0, -1) + "u";
    expect(parseTronAddress(typo)).toEqual({ normalized: typo, checksumValid: false });
    expect(isTronAddress(typo)).toBe(false);
    expect(() => tronToEvmHex(typo)).toThrow();
  });

  it("accepts the 41… hex form and refuses other shapes", () => {
    expect(parseTronAddress(`41${USDT_HEX}`)).toEqual({ normalized: USDT, checksumValid: null });
    expect(parseTronAddress(`0x41${USDT_HEX}`)).toEqual({ normalized: USDT, checksumValid: null });
    for (const bad of [
      "",
      `0x${USDT_HEX}`, // an EVM address: not Tron's to claim
      "T" + "0".repeat(33), // 0 isn't base58
      USDT.slice(1),
      USDT + "1",
      "  ",
      "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6tTR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
    ])
      expect(parseTronAddress(bad)).toBeNull();
  });

  it("an address with leading zero bytes keeps them", () => {
    const zero = tronFromHex("0".repeat(40));
    expect(zero).toMatch(/^T/);
    expect(tronToEvmHex(zero)).toBe(`0x${"0".repeat(40)}`);
  });
});

describe("search box format check (Tron on)", () => {
  it("knows Tron addresses and bare 64-hex transaction ids; EVM forms are unchanged", async () => {
    const { classifySearch, isAddressKind } = await import("@/lib/search/classify");
    expect(classifySearch(" TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t ").kind).toBe("tron-address");
    expect(classifySearch("1b831cd9ae122bd3ec3d86d3f208510cd67504b129e725bd07a6918f1570b009").kind).toBe("tron-tx");
    expect(classifySearch(`0x${"ab".repeat(32)}`).kind).toBe("evm-tx");
    expect(classifySearch(`0x${"ab".repeat(20)}`).kind).toBe("evm-address");
    // Base58 has no 0, O, I or l; wrong length is not an address.
    expect(classifySearch("T0R7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6").kind).toBe("invalid");
    expect(classifySearch("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6").kind).toBe("invalid");
    expect(isAddressKind("tron-address") && isAddressKind("evm-address") && !isAddressKind("tron-tx")).toBe(true);
  });
});
