import { describe, expect, it } from "vitest";
import type { ChainHoldings } from "@/lib/portfolio/holdings";
import { HOLDINGS_CSV_HEADER, holdingsCsv } from "@/lib/portfolio/holdings-csv";

const WALLET = "0xD8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const chain: ChainHoldings = {
  chain: "ethereum",
  coverage: "full",
  visible: [
    {
      chain: "ethereum",
      kind: "native",
      symbol: "ETH",
      name: "Ether",
      amount: { raw: "1500000000000000000", decimals: 18 },
      priceUsd: 3000,
      valueUsd: 4500,
    },
    {
      chain: "ethereum",
      kind: "token",
      address: "0xa0b8",
      symbol: "USDC",
      name: "USD Coin",
      amount: { raw: "1234567", decimals: 6 },
    },
  ],
  hidden: [
    {
      chain: "ethereum",
      kind: "token",
      address: "0xbad",
      symbol: "=HYPERLINK(1)",
      name: "Claim, now",
      amount: { raw: "1", decimals: 0 },
      spam: "bait-words",
    },
  ],
  unpricedCount: 1,
  totalUsd: 4500,
} as ChainHoldings;

describe("wallet export CSV (F-235)", () => {
  const lines = holdingsCsv(WALLET, [chain])
    .replace(/^\uFEFF/, "")
    .split("\r\n");

  it("starts with a BOM and the header", () => {
    expect(holdingsCsv(WALLET, [chain]).startsWith("\uFEFF")).toBe(true);
    expect(lines[0]).toBe(HOLDINGS_CSV_HEADER.join(","));
  });

  it("writes exact amounts, USD only when priced, and marks spam", () => {
    expect(lines[1]).toBe(`${WALLET.toLowerCase()},ethereum,ETH,Ether,native,1.5,3000,4500.00,no`);
    expect(lines[2]).toBe(`${WALLET.toLowerCase()},ethereum,USDC,USD Coin,0xa0b8,1.234567,,,no`);
  });

  it("neutralises formulas and quotes commas in third-party text", () => {
    expect(lines[3]).toBe(`${WALLET.toLowerCase()},ethereum,'=HYPERLINK(1),"Claim, now",0xbad,1,,,yes`);
  });
});
