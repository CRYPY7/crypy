/** The lock form's token picker (server/token-lock/candidates.ts): CRYPY tokens, their LP tokens, wallet tokens. */
import { describe, expect, it, vi } from "vitest";
import { getAddress } from "viem";
import { V2_POOLS, v2PairAddress } from "@/lib/token-creator/onchain";

const ME = "0x1111111111111111111111111111111111111111";
const MINE = getAddress("0x2222222222222222222222222222222222222222");
const HELD = getAddress("0x3333333333333333333333333333333333333333");
const EMPTY = getAddress("0x4444444444444444444444444444444444444444");
const ex = V2_POOLS.bsc!;
const MINE_LP = v2PairAddress(ex, MINE, ex.wrapped);
const HELD_LP = v2PairAddress(ex, HELD, "0x55d398326f99059fF775485246999027B3197955");

const balances: Record<string, bigint> = { [MINE]: 0n, [HELD]: 5n, [MINE_LP]: 7n, [HELD_LP]: 9n, [EMPTY]: 0n };

vi.mock("@/server/token-creator/store", () => ({
  createdBy: async () => [
    { chain: "bsc", token: MINE.toLowerCase() },
    { chain: "ethereum", token: EMPTY.toLowerCase() },
  ],
}));
vi.mock("@/server/token-creator/networks", () => ({
  tcChain: (key: string) => (key === "bsc" ? { key: "bsc" } : null),
  tcClient: () => ({
    multicall: async ({ contracts }: { contracts: { address: string; functionName: string }[] }) =>
      contracts.map((c) =>
        c.functionName === "balanceOf"
          ? { status: "success", result: balances[getAddress(c.address)] ?? 0n }
          : { status: "success", result: 1n },
      ),
  }),
}));
vi.mock("@/config/token-creator", async (original) => ({
  ...(await original<typeof import("@/config/token-creator")>()),
  lockFor: () => "0x9999999999999999999999999999999999999999",
}));
vi.mock("@/server/token-lock/state", () => ({
  tokenMeta: async (_chain: unknown, tokens: string[]) =>
    new Map(
      tokens.map((t) => {
        const lp = t === MINE_LP || t === HELD_LP;
        return [
          t.toLowerCase(),
          {
            token: t,
            name: lp ? "Pancake LPs" : "Token",
            symbol: lp ? "Cake-LP" : "TKN",
            decimals: 18,
            totalSupply: "100",
            lp: lp ? { token0: t, token1: t, symbol0: "TKN", symbol1: "WBNB" } : null,
          },
        ];
      }),
    ),
}));
const { lockCandidates } = await import("@/server/token-lock/candidates");

describe("lock picker candidates", () => {
  it("lists the wallet's CRYPY tokens (even with no balance) and the LP tokens it holds for them", async () => {
    const items = (await lockCandidates("bsc", ME))!;
    expect(items.map((i) => i.token).sort()).toEqual([MINE, MINE_LP].sort());
    const lp = items.find((i) => i.token === MINE_LP)!;
    expect(lp).toMatchObject({ kind: "lp", pairOf: MINE, balance: "7", locked: "1", from: ["crypy", "lp"] });
    expect(lp.lp?.exchange).toBe("PancakeSwap v2");
    expect(items.find((i) => i.token === MINE)).toMatchObject({ crypy: true, kind: "token", balance: "0" });
  });

  it("adds the wallet's other tokens and their LP tokens only when the wallet list is given", async () => {
    const items = (await lockCandidates("bsc", ME, [HELD, EMPTY]))!;
    expect(items.find((i) => i.token === HELD)).toMatchObject({ kind: "token", crypy: false, from: ["wallet"] });
    expect(items.find((i) => i.token === HELD_LP)).toMatchObject({ kind: "lp", pairOf: null, from: ["lp"] });
    // A listed token with no balance is left out.
    expect(items.some((i) => i.token === EMPTY)).toBe(false);
  });

  it("answers null for a network the tool doesn't know", async () => {
    expect(await lockCandidates("solana", ME)).toBeNull();
  });
});
