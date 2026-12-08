import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Hex, encodeFunctionData } from "viem";

// Explorer verification switched on with a made-up test key (nothing leaves the process: fetch is replaced below).
process.env.PGLITE_DIR = "memory";
process.env.TOKEN_CREATOR_EXPLORER_VERIFY = "on";
process.env.ETHERSCAN_API_KEY = "TESTKEY0000000000000000000000000000";

const FACTORY = "0x572e609937e70731c06cc4ede4156f8070e9d319";
const TX = `0x${"ab".repeat(32)}`;
let factoryCall: Hex = "0x";

vi.mock("@/server/token-creator/networks", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/token-creator/networks")>();
  return {
    ...real,
    tcClient: () => ({ getTransaction: async () => ({ to: FACTORY, input: factoryCall }) }),
  };
});

const { toCreateArgs, emptyForm } = await import("@/lib/token-creator/form");
const { standardFactoryAbi } = await import("@/lib/token-creator/abi.generated");
const store = await import("@/server/token-creator/store");
const { verifyOne, MIN_ATTEMPTS } = await import("@/server/token-creator/verify");
const { viewOf } = await import("@/server/token-creator/view");
const { resetDb } = await import("@/server/db/client");
const { deploymentFromConfig } = await import("../../scripts/verify-explorer-contracts.mjs");

const ME = "0x1111111111111111111111111111111111111111";

/** What the fake Etherscan answers; every request is recorded (with the key removed). */
const explorer = {
  source: "" as string,
  sourceAnswer: null as null | { status: string; message: string; result: unknown },
  submit: { status: "1", result: "guidguidguidguid0001" } as { status: string; result: string },
  check: "Pending in queue",
  calls: [] as string[],
};

beforeEach(() => {
  explorer.source = "";
  explorer.sourceAnswer = null;
  explorer.submit = { status: "1", result: "guidguidguidguid0001" };
  explorer.check = "Pending in queue";
  explorer.calls = [];
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.includes("sourcify.dev")) return json({ match: "exact_match" });
    if (url.includes("api.etherscan.io/v2/api")) {
      const params = new URLSearchParams(init?.body ? String(init.body) : url.split("?")[1]);
      if (!url.includes("chainid=56")) throw new Error("wrong chain id");
      explorer.calls.push(params.get("action") ?? "");
      if (params.get("action") === "getsourcecode")
        return json(explorer.sourceAnswer ?? { status: "1", message: "OK", result: [{ SourceCode: explorer.source }] });
      if (params.get("action") === "verifysourcecode") {
        expect(params.get("constructorArguements")).toMatch(/^[0-9a-f]+$/);
        expect(params.get("contractname")).toBe("src/tokens/CrypyStandardToken.sol:CrypyStandardToken");
        return json(explorer.submit);
      }
      if (params.get("action") === "checkverifystatus") return json({ status: "1", result: explorer.check });
    }
    throw new Error(`unexpected request ${url}`);
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
  return resetDb();
});

let tokenCounter = 0;
async function newToken(createdAt: Date, explorerState: "off" | "pending" = "pending") {
  tokenCounter++;
  const token = `0x${tokenCounter.toString(16).padStart(40, "0")}`;
  const args = toCreateArgs({ ...emptyForm("bsc"), name: "Sunrise Coin", symbol: "SUN", supply: "1,000,000" }, ME);
  factoryCall = encodeFunctionData({
    abi: standardFactoryAbi,
    functionName: "createToken",
    args: [args.params, `0x${"01".repeat(32)}`, { fee: 0n, nonce: 0n, expiry: 0n, signature: "0x" }],
  });
  await store.saveCreated(
    {
      chain: "bsc",
      token,
      creator: ME,
      kind: "standard",
      factory: FACTORY,
      txHash: TX.slice(0, -4) + tokenCounter.toString(16).padStart(4, "0"),
      block: 1n,
      feePaid: "0",
      passUsed: false,
      createdAt,
      explorer: explorerState,
    },
    { now: createdAt },
  );
  return token;
}
const row = async (token: string) => (await store.findCreated("bsc", token))!;

describe("BscScan verification (Etherscan API V2)", () => {
  it("claims 'verified' only once getsourcecode shows the source, not on the submission's 'Pass'", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(now);
    await verifyOne(await row(token), now);
    expect((await row(token)).explorer).toBe("submitted");
    expect(explorer.calls).toEqual(["getsourcecode", "verifysourcecode"]);

    // The job passed, but getsourcecode doesn't show it yet: still not "verified".
    explorer.check = "Pass - Verified";
    explorer.calls = [];
    await verifyOne(await row(token), now);
    expect((await row(token)).explorer).toBe("submitted");
    expect(viewOf(await row(token)).verification.explorer).toBe("pending");
    expect(explorer.calls).toEqual(["getsourcecode", "checkverifystatus"]);

    explorer.source = "// SPDX-License-Identifier: MIT";
    await verifyOne(await row(token), now);
    const done = await row(token);
    expect(done.explorer).toBe("verified");
    expect(done.nextTryAt).toBeNull();
    expect(viewOf(done).verification.explorer).toBe("verified");
  });

  it("skips the submission when the explorer already shows the source", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(now);
    explorer.source = "pragma solidity 0.8.39;";
    await verifyOne(await row(token), now);
    expect((await row(token)).explorer).toBe("verified");
    expect(explorer.calls).toEqual(["getsourcecode"]);
  });

  it("doesn't take 'already verified' from the submission as proof", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(now);
    explorer.submit = { status: "0", result: "Contract source code already verified" };
    await verifyOne(await row(token), now);
    expect((await row(token)).explorer).toBe("submitted");
  });

  it("keeps the token pending when the key isn't allowed on the network, with a key-free reason", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(now);
    explorer.sourceAnswer = {
      status: "0",
      message: "NOTOK",
      result: "Free API access is not supported for this chain",
    };
    await verifyOne(await row(token), now);
    const saved = await row(token);
    expect(saved.explorer).toBe("pending");
    expect(saved.lastError).toBe("etherscan getsourcecode refused");
    expect(saved.lastError).not.toContain("TESTKEY");
    expect(saved.nextTryAt).not.toBeNull();
  });

  it("queues tokens created while it was off, and gives them a fair number of tries", async () => {
    const created = new Date("2026-12-01T12:00:00Z");
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(created, "off");
    // Sourcify was finished long ago.
    await store.updateVerification("bsc", token, { sourcify: "verified", nextTryAt: null, attempts: 3 });
    expect(viewOf(await row(token)).verification.explorer).toBeNull();
    expect(await store.requeueExplorer({ now })).toBeGreaterThanOrEqual(1);
    expect(await store.requeueExplorer({ now })).toBe(0);
    const queued = await row(token);
    expect(queued).toMatchObject({ explorer: "pending", attempts: 0 });
    expect((await store.dueForVerification(50, { now })).map((r) => r.token)).toContain(token);

    // A week old, failing: not given up after one attempt.
    explorer.sourceAnswer = { status: "0", message: "NOTOK", result: "Max rate limit reached" };
    await verifyOne(queued, now);
    expect((await row(token)).explorer).toBe("pending");
    await store.updateVerification("bsc", token, { attempts: MIN_ATTEMPTS - 1 });
    await verifyOne(await row(token), now);
    expect((await row(token)).explorer).toBe("failed");
    expect((await row(token)).sourcify).toBe("verified");
  });

  it("links Sourcify and the explorer's code tab", async () => {
    const now = new Date("2026-12-08T12:00:00Z");
    const token = await newToken(now);
    const view = viewOf(await row(token));
    expect(view.verification.sourcifyUrl).toMatch(/^https:\/\/repo\.sourcify\.dev\/56\/0x0{30}/);
    expect(view.verification.explorerUrl).toMatch(/^https:\/\/bscscan\.com\/address\/0x0+[0-9a-fA-F]+#code$/);
  });
});

describe("verify-explorer-contracts script", () => {
  it("reads the four BNB Chain contracts from the config", () => {
    const source = readFileSync("src/config/token-creator.ts", "utf8");
    const contracts = deploymentFromConfig(source, "bsc");
    expect(contracts).toHaveLength(4);
    expect(contracts!.map((entry) => entry[1])).toEqual([
      "0x572E609937E70731c06cc4ede4156F8070E9D319",
      "0xFFc8f5E02A4C274833aB2834E4156aDafbC45e70",
      "0x670d2DbA8232A461726D28dF2d392CEb619ebBfB",
      "0x16224b53163832e2c0e200FaC78d6CbaC5CC39A2",
    ]);
    expect(deploymentFromConfig(source, "ethereum")).toEqual([]);
    expect(deploymentFromConfig(source, "nowhere")).toBeNull();
  });
});
