import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Public safety lists (wallet-safety batch 1): download, store compactly, and look up domains and addresses. */
const fetchMock = vi.fn<(url: string) => Promise<Response>>();
vi.mock("@/server/http/limit", () => ({ limitedFetch: (url: string) => fetchMock(url) }));
process.env.PGLITE_DIR = "memory";

const { resetDb, getDb } = await import("@/server/db/client");
const { securityLists } = await import("@/server/db/schema");
const lists = await import("@/server/security/lists");

const DRAINER = "0x5a0b54d5dc17e0aadc383d2db43b0a0d3e029c4c";
const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function serveLists(addresses: string[] = [DRAINER]) {
  fetchMock.mockImplementation(async (url) => {
    if (url.includes("eth-phishing-detect"))
      return answer({
        version: 2,
        tolerance: 1,
        fuzzylist: ["metamask.io"],
        whitelist: ["metamask.io", "opensea.pro"],
        blacklist: ["evil-mm.com", "sites.google.com/view/fake-ledger"],
      });
    if (url.includes("domains.json")) return answer(["claim-airdrop.xyz", "Fake-Uni.org"]);
    if (url.includes("address.json")) return answer([...addresses, "not-an-address"]);
    return new Response("", { status: 404 });
  });
}

beforeEach(async () => {
  fetchMock.mockReset();
  const db = await getDb();
  await db.delete(securityLists);
  lists.forgetLoadedLists();
});
afterAll(() => resetDb());

describe("list storage", () => {
  it("stores hashes, not domains, and reads them back", () => {
    const { payload, count } = lists.hashesToPayload(["a.com", "b.com", "a.com"]);
    expect(count).toBe(2);
    const hashes = lists.payloadToHashes(payload);
    expect(lists.hasHash(hashes, lists.domainHash("a.com"))).toBe(true);
    expect(lists.hasHash(hashes, lists.domainHash("c.com"))).toBe(false);
  });

  it("leaves out entries with a path and anything that isn't an address", () => {
    const mm = JSON.parse(
      lists.buildPayload(
        "metamask",
        JSON.stringify({ tolerance: 1, fuzzylist: [], whitelist: [], blacklist: ["a.com", "sites.google.com/view/x"] }),
      ).payload,
    ) as { blocked: string };
    expect(lists.payloadToHashes(mm.blocked).length).toBe(1);
    const addresses = lists.buildPayload(
      "scamsniffer-addresses",
      JSON.stringify([`0x${DRAINER.slice(2).toUpperCase()}`, "x"]),
    );
    expect(addresses.count).toBe(1);
  });
});

describe("refresh and lookups", () => {
  it("downloads each list once a day and skips unchanged files", async () => {
    serveLists();
    const first = await lists.refreshSecurityLists(Date.now());
    expect(Object.values(first).every((v) => v.startsWith("updated"))).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const soon = await lists.refreshSecurityLists(Date.now() + 3_600_000);
    expect(Object.values(soon)).toEqual(["fresh", "fresh", "fresh"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const nextDay = await lists.refreshSecurityLists(Date.now() + lists.REFRESH_EVERY_MS + 1);
    expect(Object.values(nextDay)).toEqual(["unchanged", "unchanged", "unchanged"]);
  });

  it("a failed download is reported and keeps the stored copy", async () => {
    serveLists();
    await lists.refreshSecurityLists(Date.now());
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));
    const later = await lists.refreshSecurityLists(Date.now() + lists.REFRESH_EVERY_MS + 1);
    expect(later.metamask).toMatch(/^failed/);
    lists.forgetLoadedLists();
    expect((await lists.checkSite("evil-mm.com")).verdict).toBe("blocked");
  });

  it("checks a host and its parent domains against both blocklists", async () => {
    serveLists();
    await lists.refreshSecurityLists(Date.now());
    const sub = await lists.checkSite("app.evil-mm.com");
    expect(sub.verdict).toBe("blocked");
    expect(sub.blocked).toEqual([{ source: "metamask", domain: "evil-mm.com" }]);
    expect((await lists.checkSite("fake-uni.org")).blocked).toEqual([
      { source: "scamsniffer", domain: "fake-uni.org" },
    ]);
    expect((await lists.checkSite("metamask.io")).verdict).toBe("known");
    expect((await lists.checkSite("metamasq.io")).lookalike).toBe("metamask.io");
    const unknown = await lists.checkSite("example.com");
    expect(unknown.verdict).toBe("unknown");
    expect(unknown.lists.metamask).not.toBeNull();
  });

  it("without a stored copy, says so instead of guessing", async () => {
    const result = await lists.checkSite("evil-mm.com");
    expect(result.verdict).toBe("unknown");
    expect(result.lists).toEqual({ metamask: null, scamsniffer: null });
  });

  it("flags drainer addresses from ScamSniffer and CRYPY's own list", async () => {
    serveLists();
    await lists.refreshSecurityLists(Date.now());
    const flags = await lists.addressFlags([
      DRAINER.toUpperCase().replace("0X", "0x"),
      "0x930fcc37d6042c79211ee18a02857cb1fd7f0d0b",
      "0x1111111111111111111111111111111111111111",
    ]);
    expect(flags.flagged).toEqual({
      [DRAINER]: ["scamsniffer"],
      "0x930fcc37d6042c79211ee18a02857cb1fd7f0d0b": ["crypy"],
    });
    expect(flags.listAt).not.toBeNull();
  });
});
