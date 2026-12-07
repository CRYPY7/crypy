/**
 * F-126 large-transfer alerts with fixed answers (no network): the share rule, the alert text, who gets checked (Pro,
 * within the token limit) and one checker round reading Transfer events of watched tokens only.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { encodeAbiParameters } from "viem";

vi.mock("server-only", () => ({}));

const TOKEN = "0x" + "7".repeat(40);
const OTHER_TOKEN = "0x" + "8".repeat(40);
const WHALE = "0x" + "a".repeat(40);
const BINANCE_HOT = "0x8894e0a0c962cb723c1976a4421c95949be2d4e3"; // a Binance wallet on BNB Chain in config/exchange-wallets.ts
const SUPPLY = 1_000_000n * 10n ** 18n;
const topic = (a: string) => "0x" + a.slice(2).padStart(64, "0");
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const log = (token: string, from: string, to: string, amount: bigint, n: number) => ({
  address: token,
  topics: [TRANSFER, topic(from), topic(to)],
  data: encodeAbiParameters([{ type: "uint256" }], [amount]),
  blockNumber: "0x" + (1000 + n).toString(16),
  transactionHash: "0x" + n.toString(16).padStart(64, "0"),
  logIndex: "0x0",
});

let head = 1000n;
const searches: { address?: string[]; topics: unknown[] }[] = [];
let logs: ReturnType<typeof log>[] = [];

vi.mock("@/server/chains/evm/providers", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getEvmClient: () => ({
    getBlockNumber: async () => head,
    multicall: async ({ contracts }: { contracts: { address: string }[] }) =>
      contracts.map(() => ({ status: "success", result: SUPPLY })),
  }),
  logsClient: () => ({
    request: async ({ params }: { params: [{ address?: string[]; topics: unknown[] }] }) => {
      searches.push(params[0]);
      return logs.filter((l) => !params[0].address || params[0].address.includes(l.address));
    },
  }),
}));
vi.mock("@/server/chains/evm/token-details", () => ({
  evmTokenDetails: async (_c: unknown, _k: string, tokens: string[]) =>
    new Map(tokens.map((t) => [t.toLowerCase(), { symbol: "WHL", decimals: 18, name: "Whale token" }])),
}));

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const { users, watchItems } = await import("@/server/db/schema");
const { isLargeTransfer, largeTransferAlert } = await import("@/lib/alerts/build");
const { loadWatched, scanLargeTransfers } = await import("@/server/alerts/checker");
const { getChain } = await import("@/config/chains");
const { LIMITS } = await import("@/lib/plans/plans");
const { tokenDefaults } = await import("@/lib/watchlist/rules");

describe("isLargeTransfer", () => {
  it("compares the amount with the chosen share of the supply, in whole numbers", () => {
    const m = (amount: bigint, from = WHALE, to = BINANCE_HOT) => ({ from, to, amount });
    expect(isLargeTransfer(m(SUPPLY / 100n), SUPPLY, 1)).toBe(true);
    expect(isLargeTransfer(m(SUPPLY / 100n - 1n), SUPPLY, 1)).toBe(false);
    expect(isLargeTransfer(m(SUPPLY / 1000n), SUPPLY, 0.1)).toBe(true);
    expect(isLargeTransfer(m(SUPPLY / 10_000n), SUPPLY, 0.01)).toBe(true);
  });

  it("skips mints, burns, self-transfers, zero amounts and unknown supply", () => {
    const zero = "0x" + "0".repeat(40);
    expect(isLargeTransfer({ from: zero, to: WHALE, amount: SUPPLY }, SUPPLY, 1)).toBe(false);
    expect(isLargeTransfer({ from: WHALE, to: zero, amount: SUPPLY }, SUPPLY, 1)).toBe(false);
    expect(isLargeTransfer({ from: WHALE, to: WHALE, amount: SUPPLY }, SUPPLY, 1)).toBe(false);
    expect(isLargeTransfer({ from: WHALE, to: BINANCE_HOT, amount: 0n }, SUPPLY, 1)).toBe(false);
    expect(isLargeTransfer({ from: WHALE, to: BINANCE_HOT, amount: SUPPLY }, 0n, 1)).toBe(false);
  });
});

describe("largeTransferAlert", () => {
  const item = { itemId: "i1", userId: "u1", label: "", chain: "bsc", address: TOKEN };
  const info = { key: "bsc", name: "BNB Chain", nativeSymbol: "BNB" };
  const move = { txHash: "0x" + "1".repeat(64), logIndex: 3, from: WHALE, to: BINANCE_HOT, amount: SUPPLY / 40n };

  it("names the exchange from CRYPY's list and warns; unknown wallets stay unknown", () => {
    const draft = largeTransferAlert(item, info, { symbol: "WHL", decimals: 18 }, move, SUPPLY, (a) =>
      a === BINANCE_HOT ? { name: "Binance", exchange: true } : null,
    );
    expect(draft).toMatchObject({ kind: "large-transfer", severity: "warn", dedupeKey: `large:i1:${move.txHash}:3` });
    expect(draft.title).toBe("WHL: 25,000 WHL moved in one transfer (2.5% of supply)");
    expect(draft.details.lines[0]).toBe("From 0xaaaa…aaaa to Binance (0x8894…d4e3)");
    expect(draft.details.lines[1]).toContain("isn't proof");
    expect(draft.details.path).toBe(`/tx/${move.txHash}?chain=bsc`);
    const quiet = largeTransferAlert(item, info, { symbol: "WHL", decimals: 18 }, move, SUPPLY, () => null);
    expect(quiet.severity).toBe("info");
  });
});

describe("checker round", () => {
  afterAll(() => resetDb());

  async function setup() {
    const db = await getDb();
    const [pro] = await db
      .insert(users)
      .values({ plan: "pro", planUntil: new Date(Date.now() + 86_400_000) })
      .returning();
    const [free] = await db.insert(users).values({}).returning();
    const rules = (on: boolean, percent = 1) => ({ ...tokenDefaults, largeTransfer: { on, percent } });
    await db.insert(watchItems).values([
      { userId: pro!.id, kind: "token", chain: "bsc", target: TOKEN, label: "", rules: rules(true, 1) },
      // On a free plan the saved choice is not used (it was turned on while on Pro).
      { userId: free!.id, kind: "token", chain: "bsc", target: OTHER_TOKEN, label: "", rules: rules(true, 1) },
    ]);
    return db;
  }

  it("watches only Pro items, within the plan's token limit", async () => {
    const db = await setup();
    const watched = await loadWatched(db);
    expect(watched.tokens.filter((t) => t.large).map((t) => t.address)).toEqual([TOKEN]);
    expect(LIMITS.pro.largeTransferAlerts).toBe(10);
    expect(LIMITS.free.largeTransferAlerts).toBe(0);
  });

  it("first round starts from now; the next alerts big moves of the watched token only", async () => {
    const db = await getDb();
    const chain = getChain("bsc")!;
    head = 1000n;
    expect(await scanLargeTransfers(chain, await loadWatched(db), db)).toEqual([]);
    expect(searches).toHaveLength(0);
    head = 1010n;
    logs = [
      log(TOKEN, WHALE, BINANCE_HOT, SUPPLY / 50n, 1), // 2% → alert
      log(TOKEN, WHALE, BINANCE_HOT, SUPPLY / 1000n, 2), // 0.1% → below 1%
      log(TOKEN, "0x" + "0".repeat(40), WHALE, SUPPLY, 3), // mint → not this alert
      log(OTHER_TOKEN, WHALE, BINANCE_HOT, SUPPLY / 2n, 4), // free watcher's token → not searched
    ];
    const drafts = await scanLargeTransfers(chain, await loadWatched(db), db);
    expect(searches.every((q) => q.address?.length === 1 && q.address[0] === TOKEN)).toBe(true);
    expect(searches.every((q) => JSON.stringify(q.topics) === JSON.stringify([TRANSFER]))).toBe(true);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ kind: "large-transfer", severity: "warn", chain: "bsc" });
    expect(drafts[0]!.title).toContain("(2% of supply)");
    expect(drafts[0]!.details.lines[0]).toContain("Binance");
    // The cursor moved: the same blocks aren't read again.
    searches.length = 0;
    expect(await scanLargeTransfers(chain, await loadWatched(db), db)).toEqual([]);
    expect(searches).toHaveLength(0);
  });
});
