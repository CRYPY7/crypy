import { describe, expect, it } from "vitest";
import { chainSlugs } from "@/config/seo-pages";
import { getChain } from "@/config/chains";
import {
  POPULAR_CHAIN_IDS,
  SLUG_OVERRIDES,
  buildChainList,
  cleanChain,
  cleanText,
  cleanUrl,
} from "@/lib/chainlist/build";
import { bestRpc, canAdd, judgeRpc, type RpcHealth } from "@/lib/chainlist/health";
import { chainLinkParams, searchChains } from "@/lib/chainlist/search";
import { privateAddress } from "@/server/chainlist/rpc-health";
import { knownRpcs, popularChains } from "@/server/chainlist/list";

const raw = (over: Record<string, unknown>) => ({
  name: "Example Chain",
  chainId: 777,
  shortName: "ex",
  rpc: ["https://rpc.example.org"],
  explorers: [{ name: "Example scan", url: "https://scan.example.org" }],
  nativeCurrency: { name: "Example", symbol: "EXA", decimals: 18 },
  ...over,
});

describe("chain list cleaning (task 7)", () => {
  it("keeps only https node URLs without key placeholders, logins or private hosts", () => {
    expect(cleanUrl("https://bsc-rpc.publicnode.com/")).toBe("https://bsc-rpc.publicnode.com");
    expect(cleanUrl("https://bsc.example.org/v1/${SWIFTNODES_API_KEY}")).toBeNull();
    expect(cleanUrl("wss://bsc.example.org")).toBeNull();
    expect(cleanUrl("http://bsc.example.org")).toBeNull();
    expect(cleanUrl("https://user:pw@bsc.example.org")).toBeNull();
    expect(cleanUrl("https://127.0.0.1:8545")).toBeNull();
    expect(cleanUrl("https://node.local")).toBeNull();
    expect(cleanUrl("https://localhost")).toBeNull();
    expect(cleanUrl("https://[::1]/")).toBeNull();
    expect(cleanUrl('https://x.org/"><script>')).toBeNull();
  });

  it("drops deprecated, flagged and unusable chains", () => {
    expect(cleanChain(raw({}))?.rpcs).toEqual(["https://rpc.example.org"]);
    expect(cleanChain(raw({ status: "deprecated" }))).toBeNull();
    expect(cleanChain(raw({ redFlags: ["reusedChainId"] }))).toBeNull();
    expect(cleanChain(raw({ rpc: ["https://x.org/${INFURA_API_KEY}", "wss://x.org"] }))).toBeNull();
    expect(cleanChain(raw({ explorers: [] }))).toBeNull();
    expect(cleanChain(raw({ nativeCurrency: { symbol: "EXA", decimals: 99 } }))).toBeNull();
    expect(cleanChain(raw({ chainId: "56" }))).toBeNull();
  });

  it("marks test networks and layer 2s, and cleans text", () => {
    expect(cleanChain(raw({ name: "Example Sepolia Testnet" }))?.testnet).toBe(true);
    expect(cleanChain(raw({ name: "Example Testnet2" }))?.testnet).toBe(true);
    expect(cleanChain(raw({ faucets: ["https://faucet.example.org"] }))?.testnet).toBe(false);
    expect(cleanChain(raw({}))?.testnet).toBe(false);
    expect(cleanChain(raw({ parent: { type: "L2", chain: "eip155-1" } }))?.l2).toBe(true);
    expect(cleanChain(raw({ name: "Sonic Mainnet" }))?.name).toBe("Sonic");
    expect(cleanChain(raw({ name: "OP Mainnet" }))?.name).toBe("OP Mainnet");
    expect(cleanText("Bad‮Name\u0000  x", 60)).toBe("BadName x");
  });

  it("keeps one entry per chain ID, popular chains first, with unique slugs", () => {
    const list = buildChainList(
      [
        raw({ chainId: 5, name: "Zeta" }),
        raw({ chainId: 5, name: "Dup" }),
        raw({ chainId: 6, name: "Zeta" }),
        raw({ chainId: 56, name: "BNB Smart Chain Mainnet" }),
      ],
      [56],
    );
    expect(list.map((c) => c.id)).toEqual([56, 5, 6]);
    expect(list[0]).toMatchObject({ slug: "bnb-chain", popular: 1 });
    expect(new Set(list.map((c) => c.slug)).size).toBe(3);
  });

  it("uses the site's page names for CRYPY's networks", () => {
    for (const [id, slug] of Object.entries(SLUG_OVERRIDES)) {
      const key = Object.keys(chainSlugs).find((k) => getChain(k)?.evmChainId === Number(id));
      expect(key && chainSlugs[key]).toBe(slug);
    }
  });

  it("bundles all 50 popular networks with nodes and explorers", () => {
    expect(popularChains.map((c) => c.id)).toEqual([...POPULAR_CHAIN_IDS]);
    for (const chain of popularChains) {
      expect(chain.rpcs.length).toBeGreaterThan(0);
      expect(chain.rpcs.every((u) => u.startsWith("https://") && !u.includes("${"))).toBe(true);
      expect(chain.testnet).toBe(false);
    }
  });
});

describe("chain search (task 7)", () => {
  const list = buildChainList(
    [
      raw({
        chainId: 56,
        name: "BNB Smart Chain Mainnet",
        nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
      }),
      raw({
        chainId: 97,
        name: "BNB Smart Chain Testnet",
        nativeCurrency: { name: "BNB", symbol: "tBNB", decimals: 18 },
      }),
      raw({ chainId: 5600, name: "Other Chain" }),
      raw({
        chainId: 8453,
        name: "Base",
        parent: { type: "L2" },
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      }),
    ],
    [56, 8453],
  );
  const supported = new Set([56, 8453]);
  const find = (text: string, filter = "all" as const, testnets = false) =>
    searchChains(list, { text, filter, testnets }, supported).map((c) => c.id);

  it("finds a chain ID first", () => {
    expect(find("56")).toEqual([56, 5600]);
    expect(find("97")).toEqual([97]); // typed exactly: shown even though it is a test network
  });
  it("matches names and coins, hiding test networks unless asked", () => {
    expect(find("bnb")).toEqual([56]);
    expect(find("bnb", "all", true)).toEqual([56, 97]);
    expect(find("eth")).toEqual([8453]);
    expect(find("nothing here")).toEqual([]);
  });
  it("filters", () => {
    expect(searchChains(list, { text: "", filter: "l2", testnets: false }, supported).map((c) => c.id)).toEqual([8453]);
    expect(searchChains(list, { text: "", filter: "testnets", testnets: false }, supported).map((c) => c.id)).toEqual([
      97,
    ]);
    expect(searchChains(list, { text: "", filter: "supported", testnets: false }, supported).map((c) => c.id)).toEqual([
      56, 8453,
    ]);
  });
  it("reads share links without acting on them", () => {
    expect(chainLinkParams("?chain=56&search=bnb")).toEqual({ text: "bnb", chain: 56 });
    expect(chainLinkParams("?chain=-1")).toEqual({ text: "", chain: null });
    expect(chainLinkParams("?chain=abc")).toEqual({ text: "", chain: null });
  });
});

describe("node checks (task 7)", () => {
  const now = 1_800_000_000;
  const hex = (n: number) => `0x${n.toString(16)}`;

  it("blocks a node answering for another chain", () => {
    const h = judgeRpc(56, { chainIdHex: "0x1", latencyMs: 100, blockTimestampHex: hex(now), nowSec: now });
    expect(h).toEqual({ status: "mismatch", latencyMs: 100, answeredChainId: 1 });
    expect(canAdd(h)).toBe(false);
  });
  it("rates speed and block age; bad answers count as down", () => {
    expect(
      judgeRpc(56, { chainIdHex: "0x38", latencyMs: 200, blockTimestampHex: hex(now - 3), nowSec: now }).status,
    ).toBe("ok");
    expect(
      judgeRpc(56, { chainIdHex: "0x38", latencyMs: 2_000, blockTimestampHex: hex(now), nowSec: now }).status,
    ).toBe("slow");
    expect(
      judgeRpc(56, { chainIdHex: "0x38", latencyMs: 200, blockTimestampHex: hex(now - 3_600), nowSec: now }).status,
    ).toBe("stale");
    expect(judgeRpc(56, { chainIdHex: "garbage", latencyMs: 1, blockTimestampHex: null, nowSec: now }).status).toBe(
      "down",
    );
    expect(canAdd(undefined)).toBe(false);
  });
  it("offers the fastest working node", () => {
    const results = new Map<string, RpcHealth>([
      ["a", { status: "slow", latencyMs: 1_600, blockAgeSec: 1 }],
      ["b", { status: "ok", latencyMs: 400, blockAgeSec: 1 }],
      ["c", { status: "ok", latencyMs: 120, blockAgeSec: 1 }],
      ["d", { status: "mismatch", latencyMs: 10, answeredChainId: 1 }],
    ]);
    expect(bestRpc(results)).toBe("c");
    expect(bestRpc(new Map([["d", { status: "down" }]]))).toBeNull();
  });
  it("never contacts private addresses, and only listed nodes", async () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.1.1",
      "172.20.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "::1",
      "fd00::1",
      "::ffff:127.0.0.1",
    ])
      expect(privateAddress(ip)).toBe(true);
    expect(privateAddress("104.18.1.1")).toBe(false);
    const known = await knownRpcs(56);
    expect(known.has("https://bsc-rpc.publicnode.com")).toBe(true);
    expect(known.has("https://evil.example.org")).toBe(false);
    expect((await knownRpcs(999_999_999_999)).size).toBe(0);
  });
});

describe("node check address pinning (DNS rebinding)", () => {
  it("refuses a host when any record is private, even after a public one", async () => {
    const { vetHost } = await import("@/server/chainlist/rpc-health");
    const mixed = async () => [
      { address: "104.18.1.1", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];
    expect(await vetHost("rpc.example.org", mixed)).toBeNull();
    expect(await vetHost("rpc.example.org", async () => [])).toBeNull();
    expect(await vetHost("10.0.0.5", async () => [{ address: "104.18.1.1", family: 4 }])).toBeNull();
    expect(await vetHost("rpc.example.org", async () => [{ address: "104.18.1.1", family: 4 }])).toEqual({
      address: "104.18.1.1",
      family: 4,
    });
  });

  it("connects only to the vetted address, whatever a later lookup would say", async () => {
    const { pinnedLookup } = await import("@/server/chainlist/rpc-health");
    const lookup = pinnedLookup("104.18.1.1", 4) as unknown as (
      host: string,
      options: { all?: boolean },
      callback: (...args: unknown[]) => void,
    ) => void;
    const one = await new Promise((r) => lookup("rpc.example.org", {}, (...args) => r(args)));
    expect(one).toEqual([null, "104.18.1.1", 4]);
    const all = await new Promise((r) => lookup("rpc.example.org", { all: true }, (...args) => r(args)));
    expect(all).toEqual([null, [{ address: "104.18.1.1", family: 4 }]]);
  });

  it("a rebinding resolver (public first, private second) never gets a request out", async () => {
    const { checkRpc } = await import("@/server/chainlist/rpc-health");
    let calls = 0;
    const rebinding = async () => {
      calls++;
      return calls === 1
        ? [
            { address: "104.18.1.1", family: 4 },
            { address: "127.0.0.1", family: 4 },
          ]
        : [{ address: "127.0.0.1", family: 4 }];
    };
    expect(await checkRpc(424242, "https://rebind.example.org", rebinding)).toEqual({ status: "down" });
    expect(calls).toBe(1);
  });

  it("runs at most MAX_CONCURRENT checks at once", async () => {
    const { checkRpc, MAX_CONCURRENT } = await import("@/server/chainlist/rpc-health");
    let now = 0;
    let peak = 0;
    const slow = async () => {
      now++;
      peak = Math.max(peak, now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return [{ address: "10.0.0.1", family: 4 }]; // private: refused before any request
    };
    await Promise.all(Array.from({ length: 25 }, (_, i) => checkRpc(5000 + i, `https://n${i}.example.org`, slow)));
    expect(peak).toBe(MAX_CONCURRENT);
  });
});
