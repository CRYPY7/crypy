/**
 * Wallet-safety batch 2 (no network): address labels (F-014), Add Network/Token (X-03), ENS input (F-247),
 * verified-ABI reading and decoding (F-186, F-024) and the Excel writer (X-07).
 */
import { describe, expect, it, vi } from "vitest";
import { type AbiFunction, encodeFunctionData, parseAbi } from "viem";
import { chains } from "@/config/chains";
import {
  cleanFunctions,
  decodeWithAbi,
  isRead,
  mergeFunctions,
  outputFields,
  parseArg,
  selectorOf,
  signatureOf,
} from "@/lib/contracts/abi";
import { buildXlsx, columnName, crc32, zipStored } from "@/lib/export/xlsx";
import { classifySearch, isEnsName } from "@/lib/search/classify";
import { emptyBook, labelOf, matchAddress, setLabel } from "@/modules/tools/address-book/book";
import { addChainParams, addNetworkVia, addTokenVia } from "@/wallets/evm/wallet-add";

vi.mock("server-only", () => ({}));

const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

describe("address labels (F-014)", () => {
  it("adds, renames and removes a label; lower-case input finds the saved address", () => {
    let r = setLabel(emptyBook, VITALIK.toLowerCase(), "  Main  ");
    expect(r.ok).toBe(true);
    let book = (r as { book: typeof emptyBook }).book;
    expect(labelOf(book, VITALIK)?.label).toBe("Main");
    r = setLabel(book, VITALIK, "Cold wallet");
    book = (r as { book: typeof emptyBook }).book;
    expect(book.entries).toHaveLength(1);
    expect(labelOf(book, VITALIK.toLowerCase())?.label).toBe("Cold wallet");
    r = setLabel(book, VITALIK, "");
    expect((r as { book: typeof emptyBook }).book.entries).toHaveLength(0);
  });

  it("refuses secrets and bad input, and still spots a look-alike", () => {
    expect(setLabel(emptyBook, "not an address", "x")).toEqual({ ok: false, error: "invalid" });
    const book = (setLabel(emptyBook, VITALIK, "Main") as { book: typeof emptyBook }).book;
    const poisoned = `0xd8dA${"0".repeat(32)}6045`;
    expect(labelOf(book, poisoned)).toBeNull();
    expect(matchAddress(book, poisoned, "evm").kind).toBe("lookalike");
  });
});

describe("ENS names in the search box (F-247)", () => {
  it("recognises .eth names and nothing else", () => {
    for (const name of ["vitalik.eth", "pay.vitalik.eth", "VITALIK.ETH", "🦊.eth"]) expect(isEnsName(name)).toBe(true);
    for (const name of [".eth", "vitalik", "vitalik.com", "a b.eth", "x/y.eth", "https://x.eth", "vitalik.eth."])
      expect(isEnsName(name)).toBe(false);
    expect(classifySearch(" vitalik.eth ").kind).toBe("ens-name");
    expect(classifySearch(VITALIK).kind).toBe("evm-address");
  });

  it("normalizes names (ENSIP-15) and refuses invalid ones", async () => {
    const { normalizeEnsName } = await import("@/server/services/ens");
    expect(normalizeEnsName("Vitalik.ETH")).toBe("vitalik.eth");
    expect(normalizeEnsName("vit\u0000alik.eth")).toBeNull();
    expect(normalizeEnsName("x".repeat(300) + ".eth")).toBeNull();
  });
});

describe("Add Network / Add Token (X-03)", () => {
  const bsc = chains.find((c) => c.key === "bsc")!;

  it("builds EIP-3085 parameters from CRYPY's chain list", () => {
    expect(addChainParams(bsc)).toEqual({
      chainId: "0x38",
      chainName: bsc.name,
      nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
      rpcUrls: bsc.publicRpcUrls,
      blockExplorerUrls: ["https://bscscan.com"],
    });
  });

  it("selects a known network, adds an unknown one, and reports a cancel", async () => {
    const known = vi.fn().mockResolvedValue(null);
    expect(await addNetworkVia(known, bsc)).toEqual({ status: "already" });
    expect(known.mock.calls.map((c) => c[0].method)).toEqual(["wallet_switchEthereumChain"]);

    const unknown = vi.fn(async ({ method }: { method: string }) => {
      if (method === "wallet_switchEthereumChain") throw Object.assign(new Error("Unrecognized chain"), { code: 4902 });
      return null;
    });
    expect(await addNetworkVia(unknown, bsc)).toEqual({ status: "added" });
    expect(unknown.mock.calls.map((c) => c[0].method)).toEqual([
      "wallet_switchEthereumChain",
      "wallet_addEthereumChain",
    ]);

    const cancel = vi.fn().mockRejectedValue({ code: 4001 });
    expect(await addNetworkVia(cancel, bsc)).toEqual({ status: "rejected" });
    const unsupported = vi.fn().mockRejectedValue({ code: -32601 });
    expect(await addNetworkVia(unsupported, bsc)).toEqual({ status: "unsupported" });
  });

  it("switches to the token's network before asking the wallet to show it", async () => {
    const request = vi.fn(async ({ method }: { method: string }) => (method === "wallet_watchAsset" ? true : null));
    const token = { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", decimals: 18 };
    expect(await addTokenVia(request, bsc, token)).toEqual({ status: "added" });
    expect(request.mock.calls[1]![0]).toEqual({
      method: "wallet_watchAsset",
      params: { type: "ERC20", options: token },
    });
    const declined = vi.fn(async ({ method }: { method: string }) => (method === "wallet_watchAsset" ? false : null));
    expect(await addTokenVia(declined, bsc, token)).toEqual({ status: "rejected" });
  });
});

describe("verified ABIs (F-186, F-024)", () => {
  const raw = [
    {
      type: "function",
      name: "balanceOf",
      stateMutability: "view",
      inputs: [{ name: "account", type: "address" }],
      outputs: [{ name: "", type: "uint256" }],
    },
    {
      type: "function",
      name: "transfer",
      stateMutability: "nonpayable",
      inputs: [
        { name: "to", type: "address" },
        { name: "amount", type: "uint256" },
      ],
      outputs: [{ name: "", type: "bool" }],
    },
    {
      type: "function",
      name: "submit",
      stateMutability: "payable",
      inputs: [
        {
          name: "order",
          type: "tuple",
          components: [
            { name: "maker", type: "address" },
            { name: "amounts", type: "uint256[]" },
          ],
        },
      ],
      outputs: [],
    },
    { type: "event", name: "Transfer", inputs: [] },
    { type: "function", name: "bad name", stateMutability: "view", inputs: [], outputs: [] },
    { type: "function", name: "weird", stateMutability: "view", inputs: [{ name: "x", type: "uint7" }], outputs: [] },
    "junk",
  ];
  const fns = cleanFunctions(raw);

  it("keeps only well-formed functions", () => {
    expect(fns.map((f) => f.name)).toEqual(["balanceOf", "transfer", "submit"]);
    expect(cleanFunctions("nope")).toEqual([]);
    expect(fns.filter(isRead).map((f) => f.name)).toEqual(["balanceOf"]);
  });

  it("makes canonical signatures (tuples included) and real selectors", () => {
    expect(signatureOf(fns[0]!)).toBe("balanceOf(address)");
    expect(signatureOf(fns[2]!)).toBe("submit((address,uint256[]))");
    expect(selectorOf(fns[1]!)).toBe("0xa9059cbb");
  });

  it("decodes call data against the contract's functions", () => {
    const data = encodeFunctionData({
      abi: [fns[2]!],
      functionName: "submit",
      args: [{ maker: VITALIK, amounts: [1n, 2n] }],
    });
    const result = decodeWithAbi(data, fns);
    expect(result).toMatchObject({ status: "decoded", name: "submit", signature: "submit((address,uint256[]))" });
    expect(result.status === "decoded" && result.params[0]).toEqual({
      name: "order",
      type: "(address,uint256[])",
      value: {
        kind: "tuple",
        fields: [
          { name: "maker", type: "address", value: { kind: "address", value: VITALIK } },
          {
            name: "amounts",
            type: "uint256[]",
            value: {
              kind: "list",
              items: [
                { kind: "number", value: "1" },
                { kind: "number", value: "2" },
              ],
            },
          },
        ],
      },
    });
    expect(decodeWithAbi("0x12345678", fns)).toEqual({ status: "no-match", selector: "0x12345678" });
    expect(decodeWithAbi("0xa9059cbb00", fns).status).toBe("mismatch");
  });

  it("checks typed inputs strictly", () => {
    const p = (type: string) => ({ name: "x", type }) as never;
    expect(parseArg(p("address"), VITALIK.toLowerCase())).toEqual({ ok: true, value: VITALIK });
    expect(parseArg(p("address"), VITALIK.replace("dA6B", "Da6B")).ok).toBe(false); // bad checksum
    expect(parseArg(p("uint8"), "255")).toEqual({ ok: true, value: 255n });
    expect(parseArg(p("uint8"), "256").ok).toBe(false);
    expect(parseArg(p("int8"), "-128")).toEqual({ ok: true, value: -128n });
    expect(parseArg(p("uint256"), "0xff")).toEqual({ ok: true, value: 255n });
    expect(parseArg(p("uint256"), "1.5").ok).toBe(false);
    expect(parseArg(p("bool"), "true")).toEqual({ ok: true, value: true });
    expect(parseArg(p("bytes4"), "0xa9059cbb")).toEqual({ ok: true, value: "0xa9059cbb" });
    expect(parseArg(p("bytes4"), "0xa9").ok).toBe(false);
    expect(parseArg(p("uint256[]"), '["1", "0x2"]')).toEqual({ ok: true, value: [1n, 2n] });
    expect(parseArg(p("uint256[2]"), '["1"]').ok).toBe(false);
    expect(parseArg(fns[2]!.inputs[0]!, `["${VITALIK}", ["3"]]`)).toEqual({ ok: true, value: [VITALIK, [3n]] });
    expect(parseArg(p("string"), "  hi ")).toEqual({ ok: true, value: "  hi " });
  });

  it("returns outputs as named, JSON-safe fields", () => {
    const [fn] = parseAbi([
      "function getReserves() view returns (uint112 a, uint112 b, uint32 t)",
    ]) as unknown as AbiFunction[];
    expect(outputFields(fn!, [5n, 6n, 7])).toEqual([
      { name: "a", type: "uint112", value: { kind: "number", value: "5" } },
      { name: "b", type: "uint112", value: { kind: "number", value: "6" } },
      { name: "t", type: "uint32", value: { kind: "number", value: "7" } },
    ]);
    expect(JSON.stringify(outputFields(fns[0]!, 10n ** 30n))).toContain('"1000000000000000000000000000000"');
  });

  it("merges a proxy's functions with its implementation's, once per signature", () => {
    const merged = mergeFunctions(fns, cleanFunctions([raw[0], { ...(raw[0] as object), name: "upgradeTo" }]));
    expect(merged.map((f) => f.name)).toEqual(["balanceOf", "transfer", "submit", "upgradeTo"]);
  });
});

describe("Excel writer (X-07)", () => {
  it("names columns and computes CRC-32", () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes a valid stored ZIP with every package part", () => {
    const bytes = buildXlsx(
      [
        ["Label", "Amount"],
        ['=HYPERLINK("x") & <b>', 1.5],
        ["bad\u0001char", null],
      ],
      { sheetName: "Balances" },
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(6);
    const text = new TextDecoder().decode(bytes);
    for (const part of ["[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/styles.xml"])
      expect(text).toContain(part);
    // Text is escaped and stored as inline strings (never a formula); control characters are dropped.
    expect(text).toContain('<t xml:space="preserve">=HYPERLINK(&quot;x&quot;) &amp; &lt;b&gt;</t>');
    expect(text).not.toContain("<f>");
    expect(text).toContain('<c r="B2"><v>1.5</v></c>');
    expect(text).toContain(">badchar<");
    expect(text).toContain('name="Balances"');
  });

  it("stores each file with its CRC", () => {
    const data = new TextEncoder().encode("hello");
    const zip = zipStored([["a.txt", data]]);
    const view = new DataView(zip.buffer);
    expect(view.getUint32(14, true)).toBe(crc32(data));
    expect(view.getUint32(18, true)).toBe(5);
  });
});
