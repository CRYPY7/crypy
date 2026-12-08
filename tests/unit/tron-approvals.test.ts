/** Tron spending permissions (step 1 part E): found from the wallet's own calls, checked live, coverage stated. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const OWNER_HEX = "76343986f1182dcc1a70d7287073ed4fdc565a27";
const SPENDER_HEX = "58b8a2f4c954a0c54c8e392feee612ec2dbe1585";
const OTHER_HEX = "11".repeat(20);
const USDT_HEX = "a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const word = (hex: string) => hex.padStart(64, "0");

const call = (id: string, selector: string, spender: string, time: number, owner = OWNER_HEX) => ({
  txID: id.repeat(64).slice(0, 64),
  block_timestamp: time,
  raw_data: {
    contract: [
      {
        type: "TriggerSmartContract",
        parameter: {
          value: {
            owner_address: `41${owner}`,
            contract_address: `41${USDT_HEX}`,
            // Tron's ABI may keep the 0x41 byte in the word.
            data: `${selector}${word(`41${spender}`)}${word("ff")}`,
          },
        },
      },
    ],
  },
});

const index = vi.fn();
const readContract = vi.fn();
vi.mock("@/server/chains/tron/providers", () => ({
  tronGridIndex: (...args: unknown[]) => index(...args),
  getTronClient: () => ({ readContract: (args: unknown) => readContract(args) }),
}));
vi.mock("@/server/tokens/registry", () => ({
  tokenDetails: async (_chain: string, hexes: string[]) =>
    new Map(hexes.map((h) => [h, { name: "Tether USD", symbol: "USDT", decimals: 6 }])),
}));

beforeEach(() => {
  index.mockReset();
  readContract.mockReset();
});

describe("Tron approvals", () => {
  it("reads approve / increaseAllowance calls the wallet itself sent; the newest call per pair wins", async () => {
    const { pairsFromPage } = await import("@/server/chains/tron/approvals");
    const { tronFromHex } = await import("@/lib/chains/tron-address");
    const owner = tronFromHex(`41${OWNER_HEX}`);
    const pairs = pairsFromPage(owner, [
      call("a", "095ea7b3", SPENDER_HEX, 3),
      call("b", "39509351", OTHER_HEX, 2),
      // A transfer, and an approve someone else sent: ignored.
      call("c", "a9059cbb", OTHER_HEX, 1),
      call("d", "095ea7b3", OTHER_HEX, 1, "22".repeat(20)),
    ]);
    expect(pairs).toEqual([
      {
        token: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
        spender: tronFromHex(`41${SPENDER_HEX}`),
        lastTx: "a".repeat(64),
        lastTime: 3,
      },
      {
        token: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
        spender: tronFromHex(`41${OTHER_HEX}`),
        lastTx: "b".repeat(64),
        lastTime: 2,
      },
    ]);
  });

  it("lists only open permissions with their live amount, and says the search was complete", async () => {
    const { getTronApprovals } = await import("@/server/chains/tron/approvals");
    const { tron } = await import("@/config/tron");
    const { tronFromHex } = await import("@/lib/chains/tron-address");
    const owner = tronFromHex(`41${OWNER_HEX}`);
    index.mockResolvedValueOnce({
      success: true,
      data: [
        call("a", "095ea7b3", SPENDER_HEX, 3),
        call("b", "095ea7b3", OTHER_HEX, 2),
        call("e", "095ea7b3", "33".repeat(20), 1),
      ],
      meta: {},
    });
    readContract.mockImplementation(async ({ args }: { args: [string, string] }) => {
      const spender = args[1].slice(2).toLowerCase();
      if (spender === SPENDER_HEX) return 2n ** 256n - 1n;
      if (spender === OTHER_HEX) return 0n;
      throw new Error("busy");
    });
    const report = await getTronApprovals(tron, owner, 1);
    expect(report).toMatchObject({ searched: 3, complete: true, closed: 1, unread: 1, pairsCut: false });
    expect(report.approvals).toHaveLength(1);
    expect(report.approvals[0]).toMatchObject({ spender: tronFromHex(`41${SPENDER_HEX}`), unlimited: true });
    expect(report.tokens["TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"]?.symbol).toBe("USDT");
  });

  it("a full page with more behind it is a partial search; a failed later page shortens it; no first page throws", async () => {
    const { getTronApprovals, PAGE_SIZE } = await import("@/server/chains/tron/approvals");
    const { tron } = await import("@/config/tron");
    const { tronFromHex } = await import("@/lib/chains/tron-address");
    const owner = tronFromHex(`41${OWNER_HEX}`);
    const full = Array.from({ length: PAGE_SIZE }, (_, i) => call("f", "a9059cbb", OTHER_HEX, i));
    index.mockResolvedValueOnce({ success: true, data: full, meta: { fingerprint: "next" } });
    index.mockRejectedValueOnce(new Error("429"));
    const report = await getTronApprovals(tron, owner, 5);
    expect(index).toHaveBeenCalledTimes(2);
    expect(index.mock.calls[1]![2]).toMatchObject({ fingerprint: "next" });
    expect(report).toMatchObject({ searched: PAGE_SIZE, complete: false, approvals: [] });

    index.mockRejectedValueOnce(new Error("429"));
    await expect(getTronApprovals(tron, owner, 1)).rejects.toThrow();
  });
});
