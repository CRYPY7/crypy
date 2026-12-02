import { describe, expect, it, vi } from "vitest";

/** F-046: who an EIP-7702 delegated wallet hands control to. */
vi.mock("@/server/security/external", () => ({
  sourcifyVerified: vi.fn(async (_chain: number, address: string) => ({
    source: { status: address.startsWith("0x63") ? "verified" : "not-found", provider: "Sourcify" },
    powers: null,
  })),
}));
vi.mock("@/server/security/lists", () => ({
  addressFlags: vi.fn(async (addresses: string[]) => ({
    flagged: Object.fromEntries(
      addresses
        .filter((a) => a.toLowerCase() === "0x5a0b54d5dc17e0aadc383d2db43b0a0d3e029c4c")
        .map((a) => [a.toLowerCase(), ["scamsniffer"]]),
    ),
    listAt: "2026-12-01T00:00:00.000Z",
  })),
}));

const { describeDelegations } = await import("@/server/security/delegation");
const account = (chain: "ethereum" | "bsc", delegate?: string) => ({
  chain,
  kind: "account" as const,
  hasActivity: true,
  ...(delegate ? { delegated: true, delegate } : {}),
});

describe("describeDelegations", () => {
  it("names known smart accounts, flags drainers and leaves the rest unknown", async () => {
    const views = await describeDelegations([
      account("ethereum", "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B"),
      account("bsc", "0x5A0b54D5dc17e0AadC383d2db43B0a0D3E029c4c"),
    ]);
    expect(views).toEqual([
      expect.objectContaining({ chain: "ethereum", status: "wallet", source: "verified", lists: [] }),
      expect.objectContaining({ chain: "bsc", status: "drainer", lists: ["scamsniffer"], source: "not-found" }),
    ]);
    const unknown = await describeDelegations([account("ethereum", "0x1111111111111111111111111111111111111111")]);
    expect(unknown[0]?.status).toBe("unknown");
  });
  it("shows nothing for wallets that never delegated", async () => {
    expect(await describeDelegations([account("ethereum")])).toEqual([]);
  });
  it("names CRYPY's own known sweepers as drainers", async () => {
    const [view] = await describeDelegations([account("ethereum", "0x930fcc37d6042c79211ee18a02857cb1fd7f0d0b")]);
    expect(view?.status).toBe("drainer");
  });
});
