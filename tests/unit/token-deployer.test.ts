/** F-069 token deployer: finding the creating transaction, the creation block, and the wallet's other creations. */
import { describe, expect, it } from "vitest";
import { type Receipt, creationReceipt, firstBlockWith } from "@/lib/security/deployer";
import { creationHashes, parseReceipts } from "@/server/chains/evm/deployer";

const TOKEN = "0x6982508145454Ce325dDbE47a25d4ec3d2311933";
const WALLET = "0xfbfeaf0da0f2fde5c66df570133ae35f3eb58c9a";
const FACTORY = "0x2222222222222222222222222222222222222222";
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const receipt = (over: Partial<Receipt>): Receipt => ({
  transactionHash: h(1),
  from: WALLET,
  to: FACTORY,
  contractAddress: null,
  logs: [],
  ...over,
});

describe("creationReceipt", () => {
  it("a direct deployment: the receipt whose contractAddress is the token", () => {
    const found = creationReceipt(
      [receipt({}), receipt({ transactionHash: h(2), to: null, contractAddress: TOKEN.toLowerCase() })],
      TOKEN,
    );
    expect(found).toEqual({ tx: h(2), creator: WALLET, factory: null });
  });

  it("made by a factory: the transaction whose logs the token emitted, with the factory", () => {
    const found = creationReceipt([receipt({ transactionHash: h(3), logs: [{ address: TOKEN }] })], TOKEN);
    expect(found).toEqual({ tx: h(3), creator: WALLET, factory: FACTORY });
  });

  it("nothing matching: null (the page says it wasn't found)", () => {
    expect(creationReceipt([receipt({})], TOKEN)).toBeNull();
  });
});

describe("firstBlockWith", () => {
  it("finds the first block with code by halving", async () => {
    let reads = 0;
    const block = await firstBlockWith(async (b) => {
      reads++;
      return b >= 17_046_105n;
    }, 26_000_000n);
    expect(block).toBe(17_046_105n);
    expect(reads).toBeLessThanOrEqual(26);
  });
});

describe("parsing untrusted answers", () => {
  it("drops malformed receipts and keeps the fields used", () => {
    const list = parseReceipts([
      { transactionHash: h(1), from: WALLET, to: null, contractAddress: TOKEN, logs: [{ address: TOKEN }, null] },
      { transactionHash: "0x12", from: WALLET, to: null, logs: [] },
      { transactionHash: h(2), from: WALLET, to: "nope", logs: [] },
      null,
    ]);
    expect(list).toEqual([
      { transactionHash: h(1), from: WALLET, to: null, contractAddress: TOKEN, logs: [{ address: TOKEN }] },
    ]);
    expect(parseReceipts("x")).toEqual([]);
  });

  it("contract creations are the transfers with no recipient", () => {
    expect(
      creationHashes([
        { to: "", hash: h(5), blockNum: "0x10" },
        { to: null, hash: h(6), blockNum: "0x11" },
        { to: FACTORY, hash: h(7), blockNum: "0x12" },
        { to: "", hash: "bad", blockNum: "0x13" },
      ]),
    ).toEqual([
      { hash: h(5), block: 16 },
      { hash: h(6), block: 17 },
    ]);
  });
});
