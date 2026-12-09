import { describe, expect, it } from "vitest";
import { getChain } from "@/config/chains";
import { EXPLORER_PAGE_SIZE, mergeExplorerLists, parseExplorerRow } from "@/server/chains/evm/explorer-history";

const eth = getChain("ethereum")!;
const me = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const other = "0x1111111111111111111111111111111111111111";
const token = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

describe("backup history explorers (Etherscan / Blockscout)", () => {
  it("reads coin, internal, token and NFT rows; skips failed and foreign ones", () => {
    const coin = parseExplorerRow(
      "txlist",
      { blockNumber: "100", timeStamp: "1700000000", hash: hash(1), from: me, to: other, value: "5", isError: "0" },
      eth,
      me,
    );
    expect(coin).toMatchObject({ kind: "coin", direction: "out", amount: "5", block: 100, time: 1700000000 });
    expect(
      parseExplorerRow(
        "txlist",
        { blockNumber: "1", hash: hash(2), from: me, to: other, value: "5", isError: "1" },
        eth,
        me,
      ),
    ).toBeNull();
    expect(
      parseExplorerRow("txlist", { blockNumber: "1", hash: hash(2), from: other, to: other, value: "5" }, eth, me),
    ).toBeNull();
    // Blockscout names the hash transactionHash; zero-value internal calls aren't transfers.
    const internal = parseExplorerRow(
      "txlistinternal",
      { blockNumber: "7", transactionHash: hash(3), from: other, to: me, value: "9", index: "2" },
      eth,
      me,
    );
    expect(internal).toMatchObject({ kind: "coin", internal: true, direction: "in" });
    expect(
      parseExplorerRow("txlistinternal", { blockNumber: "7", hash: hash(3), from: other, to: me, value: "0" }, eth, me),
    ).toBeNull();
    const tok = parseExplorerRow(
      "tokentx",
      {
        blockNumber: "8",
        hash: hash(4),
        from: other,
        to: me,
        value: "1000000",
        contractAddress: token.toLowerCase(),
        tokenSymbol: "USDC",
        tokenDecimal: "6",
        logIndex: "3",
      },
      eth,
      me,
    );
    expect(tok?.asset).toMatchObject({ address: token, decimals: 6 });
    const nft = parseExplorerRow(
      "token1155tx",
      { blockNumber: "9", hash: hash(5), from: other, to: me, contractAddress: token, tokenID: "12", tokenValue: "3" },
      eth,
      me,
    );
    expect(nft).toMatchObject({ kind: "nft", amount: "3", asset: { tokenId: "12", decimals: 0 } });
  });

  it("pages like Alchemy: a full list cuts the page where it is complete", () => {
    const rows = Array.from({ length: EXPLORER_PAGE_SIZE }, (_, i) => ({
      blockNumber: String(1000 - i),
      hash: hash(i + 10),
      from: me,
      to: other,
      value: "1",
    }));
    const page = mergeExplorerLists(
      [
        { action: "txlist", rows },
        { action: "tokentx", rows: [] },
      ],
      eth,
      me,
    );
    expect(page.next).toBe(1000 - EXPLORER_PAGE_SIZE + 1);
    expect(page.list.every((t) => t.block > page.next!)).toBe(true);
    expect(page.list[0]!.block).toBe(1000);
    const short = mergeExplorerLists([{ action: "txlist", rows: rows.slice(0, 3) }], eth, me);
    expect(short.next).toBeNull();
    expect(short.list).toHaveLength(3);
  });
});
