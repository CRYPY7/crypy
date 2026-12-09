import { describe, expect, it } from "vitest";
import { toolIds } from "@/config/tools";
import { TOOL_KEYWORDS } from "@/config/tool-keywords";
import { rankPopular, MIN_COUNTED, POPULAR_FALLBACK } from "@/lib/home/popular";
import {
  buildPalette,
  detectEntity,
  matchGuides,
  matchTools,
  normalize,
  type PaletteGuide,
  type PaletteTool,
} from "@/lib/search/palette";

const tool = (id: PaletteTool["id"], name: string, question = "", description = ""): PaletteTool => ({
  id,
  name,
  question,
  description,
  categoryLabel: "",
  href: `/en/tools/${id}`,
  status: "live",
  statusLabel: "",
});

const TOOLS: PaletteTool[] = [
  tool("token-security", "Token Security Scanner", "Is this token a scam?", "Checks a token's contract and market."),
  tool("approval-checker", "Approval Checker", "Who can spend my tokens?", "Lists every approval of a wallet."),
  tool("token-creator", "Token Creator", "Create your own token", "Make a standard or tax token."),
  tool("token-lock", "Token Lock", "Lock tokens or liquidity", "Lock until a date."),
  tool("gas-tracker", "Gas Tracker", "How much does a transaction cost?", "Live network fees."),
  tool("abi-encoder", "ABI Encoder", "Encode function calls", "Encode and decode."),
  tool("contract-reader", "Contract Reader", "Read any contract", "Call functions without code."),
  tool("calldata-gas", "Calldata Gas Calculator", "What does calldata cost?", ""),
];

const GUIDES: PaletteGuide[] = [
  {
    slug: "honeypot-token",
    title: "What is a honeypot token?",
    summary: "Tokens you can buy but not sell.",
    href: "/en/learn/honeypot-token",
  },
  {
    slug: "token-approvals",
    title: "Token approvals explained",
    summary: "Who can spend your tokens.",
    href: "/en/learn/token-approvals",
  },
];

const ids = (list: PaletteTool[]) => list.map((t) => t.id);

describe("search palette: tool matching", () => {
  it("finds tools by name, prefix and synonyms", () => {
    expect(ids(matchTools(TOOLS, "revoke"))[0]).toBe("approval-checker");
    expect(ids(matchTools(TOOLS, "honeypot"))[0]).toBe("token-security");
    expect(ids(matchTools(TOOLS, "create token"))[0]).toBe("token-creator");
    expect(ids(matchTools(TOOLS, "lock"))[0]).toBe("token-lock");
    expect(ids(matchTools(TOOLS, "gas"))[0]).toBe("gas-tracker");
    expect(ids(matchTools(TOOLS, "abi"))).toEqual(expect.arrayContaining(["abi-encoder", "contract-reader"]));
    expect(ids(matchTools(TOOLS, "Approv"))[0]).toBe("approval-checker");
  });

  it("is case- and accent-insensitive, and finds nothing for nonsense", () => {
    expect(normalize("Revóke  Approvals!")).toBe("revoke approvals");
    expect(matchTools(TOOLS, "zzqqxx")).toEqual([]);
    expect(matchTools(TOOLS, "")).toEqual([]);
  });

  it("every keyword list belongs to a real tool", () => {
    for (const id of Object.keys(TOOL_KEYWORDS)) expect(toolIds).toContain(id);
  });

  it("matches Learn guides by title and summary", () => {
    expect(matchGuides(GUIDES, "honeypot").map((g) => g.slug)).toEqual(["honeypot-token"]);
    expect(matchGuides(GUIDES, "spend").map((g) => g.slug)).toEqual(["token-approvals"]);
  });
});

describe("search palette: grouped results", () => {
  const data = { tools: TOOLS, guides: GUIDES, recent: ["vitalik.eth"] };

  it("detects addresses, names and transaction hashes", () => {
    expect(detectEntity("0x55d398326f99059fF775485246999027B3197955")?.kind).toBe("address");
    expect(detectEntity("vitalik.eth")?.kind).toBe("name");
    expect(detectEntity(`0x${"a".repeat(64)}`)?.kind).toBe("tx");
    expect(detectEntity("revoke")).toBeNull();
  });

  it("an address offers Go to only; a word offers tools and guides", () => {
    const address = buildPalette("0x55d398326f99059fF775485246999027B3197955", data);
    expect(address.map((g) => g.key)).toEqual(["goTo"]);
    const word = buildPalette("honeypot", data);
    expect(word.map((g) => g.key)).toEqual(["tools", "learn"]);
  });

  it("an empty box shows recent searches", () => {
    expect(buildPalette("", data)).toEqual([
      { key: "recent", items: [{ type: "recent", id: "r:vitalik.eth", value: "vitalik.eth" }] },
    ]);
    expect(buildPalette("", { ...data, recent: [] })).toEqual([]);
  });
});

describe("homepage: popular tools", () => {
  const available = new Set<string>(toolIds);

  it("uses the fixed list until enough visits are counted", () => {
    expect(rankPopular([{ tool: "gas", total: MIN_COUNTED - 1 }], available)).toEqual(POPULAR_FALLBACK.slice(0, 8));
  });

  it("orders by counted use, merging API names into tool pages, then fills up", () => {
    const ranked = rankPopular(
      [
        { tool: "gas", total: 500 },
        { tool: "contract-read", total: 300 },
        { tool: "contract-abi", total: 250 },
        { tool: "account", total: 9999 },
      ],
      available,
    );
    expect(ranked.slice(0, 2)).toEqual(["contract-reader", "gas-tracker"]);
    expect(ranked).toHaveLength(8);
    expect(new Set(ranked).size).toBe(8);
  });

  it("never lists a tool that isn't shown on the site", () => {
    const ranked = rankPopular([], new Set(["gas-tracker", "portfolio"]));
    expect(ranked).toEqual(["portfolio", "gas-tracker"]);
  });
});
