import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChain } from "@/config/chains";

const env = vi.hoisted(() => ({ values: {} as Record<string, string | undefined>, urls: [] as URL[] }));
const answer = vi.hoisted(() => ({ fn: (() => new Response("{}")) as (url: URL) => Response }));

vi.mock("@/server/env", async (original) => {
  const real = await original<{ serverEnv: Record<string, unknown> }>();
  return {
    serverEnv: new Proxy(real.serverEnv, {
      get: (target, key: string) => (key in env.values ? env.values[key] : target[key]),
    }),
  };
});
vi.mock("@/server/http/limit", () => ({
  limitedFetch: async (url: string) => {
    const parsed = new URL(url);
    env.urls.push(parsed);
    return answer.fn(parsed);
  },
}));
vi.mock("@/server/contracts/etherscan", () => ({ waitForEtherscanSlot: async () => true }));

import {
  bookBlockscout,
  explorerHistoryPage,
  explorerHistorySupported,
  explorerSources,
  resetExplorers,
} from "@/server/chains/evm/explorer-history";
import { recordUsage, resetUsage, usageSnapshot } from "@/server/chains/evm/providers";

const owner = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const other = "0x1111111111111111111111111111111111111111";
const KEY = "proapi_TESTKEY0123456789";
const coin = {
  blockNumber: "100",
  timeStamp: "1700000000",
  hash: `0x${"1".repeat(64)}`,
  from: other,
  to: owner,
  value: "5",
  isError: "0",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const list = (url: URL, status = "1") =>
  json({ status, message: "OK", result: url.searchParams.get("action") === "txlist" ? [coin] : [] });
const hosts = () => [...new Set(env.urls.map((u) => u.host))];
const page = (chain: string) => explorerHistoryPage(getChain(chain)!, owner, null);
const blockscoutUsage = () => usageSnapshot().find((u) => u.provider === "blockscout.com");

beforeEach(() => {
  env.values = { ETHERSCAN_API_KEY: "TESTKEY0123456789ABCDEF", BLOCKSCOUT_API_KEY: KEY };
  env.urls.length = 0;
  answer.fn = (url) => list(url);
  resetExplorers();
  resetUsage();
});

describe("which backup explorer answers for which chain", () => {
  it("lists only chains the explorers' free plans serve", () => {
    expect(explorerSources("ethereum")).toEqual(["etherscan", "blockscout-key", "blockscout"]);
    expect(explorerSources("arbitrum")).toEqual(["etherscan", "blockscout-key"]);
    // Polygon answered 402 to the free key (2026-12-10).
    expect(explorerSources("polygon")).toEqual(["etherscan"]);
    expect(explorerSources("optimism")).toEqual(["blockscout-key", "blockscout"]);
    for (const chain of ["bsc", "base", "avalanche", "linea"])
      expect(explorerHistorySupported(getChain(chain)!), chain).toBe(false);
  });

  it("works without any key only where a public Blockscout explorer answers", () => {
    env.values = { ETHERSCAN_API_KEY: undefined, BLOCKSCOUT_API_KEY: undefined };
    expect(explorerSources("ethereum")).toEqual(["blockscout"]);
    expect(explorerHistorySupported(getChain("arbitrum")!)).toBe(false);
  });
});

describe("Blockscout as the backup", () => {
  it("isn't asked while Etherscan answers", async () => {
    expect((await page("ethereum")).via).toBe("etherscan");
    expect(hosts()).toEqual(["api.etherscan.io"]);
    expect(blockscoutUsage()).toBeUndefined();
  });

  it("answers when Etherscan refuses, with the chain id, and counts its credits", async () => {
    answer.fn = (url) =>
      url.host === "api.etherscan.io" ? json({ status: "0", message: "NOTOK", result: "Max rate limit" }) : list(url);
    const result = await page("arbitrum");
    expect(result).toMatchObject({ via: "blockscout", internalComplete: true });
    expect(result.list).toHaveLength(1);
    const asked = env.urls.filter((u) => u.host === "api.blockscout.com");
    expect(asked).toHaveLength(5);
    expect(asked[0]!.searchParams.get("chain_id")).toBe("42161");
    expect(asked[0]!.searchParams.get("apikey")).toBe(KEY);
    expect(blockscoutUsage()).toMatchObject({ units: 100, limit: 90_000, unit: "credits" });
  });

  it("says when internal transfers aren't all processed yet", async () => {
    answer.fn = (url) => list(url, url.searchParams.get("action") === "txlistinternal" ? "2" : "1");
    expect((await page("optimism")).internalComplete).toBe(false);
  });

  it("is skipped once the day's credits are used", async () => {
    const provider = { name: "blockscout.com", kind: "extra" as const, url: "" };
    for (let i = 0; i < 4_500; i++) recordUsage(provider, "txlist");
    expect((await page("optimism")).via).toBe("blockscout");
    expect(hosts()).toEqual(["explorer.optimism.io"]);
  });

  it("rests only the refused chain after a 402, until tomorrow", async () => {
    answer.fn = (url) => (url.host === "api.blockscout.com" ? json({ error: "x" }, 402) : list(url));
    await page("optimism");
    env.urls.length = 0;
    await page("optimism");
    expect(hosts()).toEqual(["explorer.optimism.io"]);
    env.values.ETHERSCAN_API_KEY = undefined;
    answer.fn = (url) => list(url);
    env.urls.length = 0;
    expect((await page("arbitrum")).via).toBe("blockscout");
    expect(hosts()).toEqual(["api.blockscout.com"]);
  });

  it.each([401, 429])("isn't asked again right after a %i, and errors never contain the key", async (status) => {
    answer.fn = () => json({ error: "x" }, status);
    const error = await page("arbitrum").catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain(KEY);
    env.urls.length = 0;
    await page("arbitrum").catch(() => null);
    expect(hosts()).not.toContain("api.blockscout.com");
  });

  it("stays under 5 calls a second and refuses a page that would wait too long", () => {
    const now = 1_000_000;
    const times: number[] = [];
    for (let booked = bookBlockscout(5, now); booked; booked = bookBlockscout(5, now)) times.push(...booked);
    expect(times.length).toBeGreaterThanOrEqual(20);
    for (const t of times) expect(times.filter((x) => x >= t && x < t + 1000).length).toBeLessThanOrEqual(4);
    expect(bookBlockscout(5, now + 60_000)).not.toBeNull();
  });
});
