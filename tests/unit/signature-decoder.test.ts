import { describe, expect, it } from "vitest";
import { decodeSignatureRequest } from "@/modules/tools/signature-decoder/decode";
import { exampleMessage, examplePermit, examplePermit2 } from "@/modules/tools/signature-decoder/examples";

const NOW = Date.UTC(2026, 10, 24);
const keys = (r: ReturnType<typeof decodeSignatureRequest>) => (r.ok ? r.value.findings.map((f) => f.key) : r.error);

describe("signature decoder", () => {
  it("explains an unlimited ERC-2612 permit to an unknown spender", () => {
    const r = decodeSignatureRequest(examplePermit, NOW);
    if (!r.ok || r.value.kind !== "typed-data") throw new Error("expected typed data");
    expect(r.value.pattern).toBe("permit");
    expect(r.value.chain).toEqual({ id: 1, name: "Ethereum" });
    expect(r.value.allowances[0]?.unlimited).toBe(true);
    expect(r.value.spender?.address).toBe("0x5A0b54D5dc17e0AadC383d2db43B0a0D3E029c4c");
    expect(keys(r)).toEqual(["unlimited", "permitAllowance", "unknownSpender", "longDeadline"]);
    expect(r.value.hash).toMatch(/^0x[0-9a-f]{64}$/);
  });
  it("explains a Permit2 approval to a known router, with its amount and expiry", () => {
    const r = decodeSignatureRequest(examplePermit2, NOW);
    if (!r.ok || r.value.kind !== "typed-data") throw new Error("expected typed data");
    expect(r.value.pattern).toBe("permit2-single");
    expect(r.value.chain.name).toBe("BNB Chain");
    expect(r.value.allowances).toEqual([
      {
        token: expect.objectContaining({ address: "0x55d398326f99059fF775485246999027B3197955" }),
        amount: "250000000000000000000",
        unlimited: false,
      },
    ]);
    expect(r.value.spender?.name).toBe("1inch Aggregation Router v5");
    expect(keys(r)).toEqual(["permitAllowance", "knownSpender"]);
  });
  it("accepts the wallet's [address, json-string] request form", () => {
    const r = decodeSignatureRequest(
      JSON.stringify(["0x1111111111111111111111111111111111111111", examplePermit]),
      NOW,
    );
    expect(r.ok && r.value.kind === "typed-data" && r.value.pattern).toBe("permit");
  });
  it("flags a marketplace order that pays someone else", () => {
    const order = {
      types: { OrderComponents: [{ name: "offerer", type: "address" }] },
      primaryType: "OrderComponents",
      domain: {
        name: "Seaport",
        version: "1.6",
        chainId: 1,
        verifyingContract: "0x0000000000000068F116a894984e2DB1123eB395",
      },
      message: {
        offerer: "0x1111111111111111111111111111111111111111",
        offer: [
          {
            itemType: "2",
            token: "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D",
            identifierOrCriteria: "1",
            startAmount: "1",
            endAmount: "1",
          },
        ],
        consideration: [
          {
            itemType: "0",
            token: "0x0000000000000000000000000000000000000000",
            identifierOrCriteria: "0",
            startAmount: "1",
            endAmount: "1",
            recipient: "0x2222222222222222222222222222222222222222",
          },
        ],
        endTime: "1798761600",
      },
    };
    const r = decodeSignatureRequest(JSON.stringify(order), NOW);
    if (!r.ok || r.value.kind !== "typed-data") throw new Error("expected typed data");
    expect(r.value.pattern).toBe("seaport");
    expect(keys(r).slice(0, 2)).toEqual(["seaportNoPayment", "seaportListing"]);
  });
  it("reads messages, warns about blind hashes and unrecognised data", () => {
    expect(keys(decodeSignatureRequest(exampleMessage))).toEqual(["plainMessage", "signInMessage"]);
    const hex = `0x${Buffer.from("Claim your airdrop").toString("hex")}`;
    const msg = decodeSignatureRequest(hex);
    expect(msg.ok && msg.value.kind === "message" && msg.value.text).toBe("Claim your airdrop");
    expect(keys(msg)).toContain("messageMentionsFunds");
    expect(keys(decodeSignatureRequest(`0x${"ab".repeat(32)}`))).toEqual(["blindHash"]);
    const other = decodeSignatureRequest(
      JSON.stringify({
        types: { Mail: [{ name: "to", type: "string" }] },
        primaryType: "Mail",
        domain: { chainId: 1 },
        message: { to: "Bob" },
      }),
    );
    expect(keys(other)).toContain("unrecognised");
  });
  it("refuses what it can't read", () => {
    expect(decodeSignatureRequest("")).toEqual({ ok: false, error: "empty" });
    expect(decodeSignatureRequest("{ not json")).toEqual({ ok: false, error: "json" });
    expect(decodeSignatureRequest('{"a":1}')).toEqual({ ok: false, error: "not-typed-data" });
  });
});

describe("signature safety checker (X-01)", () => {
  const STRANGER = "0x5a0b54d5dc17e0aadc383d2db43b0a0d3e029c4c";
  const word = (hex: string) => hex.replace(/^0x/, "").padStart(64, "0");

  it("explains an approve-all transaction as dangerous, with its verdict and addresses", async () => {
    const { exampleApproveAll } = await import("@/modules/tools/signature-decoder/examples");
    const { addressesIn, verdictOf } = await import("@/modules/tools/signature-decoder/decode");
    const r = decodeSignatureRequest(exampleApproveAll, NOW);
    if (!r.ok || r.value.kind !== "transaction") throw new Error("expected a transaction");
    expect(r.value.pattern).toBe("approve-all");
    expect(r.value.chain.name).toBe("Ethereum");
    expect(keys(r)).toEqual(["txApproveAll", "unknownSpender"]);
    expect(verdictOf(r.value.findings)).toBe("danger");
    expect(addressesIn(r.value)).toEqual([
      "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D",
      "0x5A0b54D5dc17e0AadC383d2db43B0a0D3E029c4c",
    ]);
  });

  it("reads approve amounts, treats approve(0) as a revoke, and flags unknown calls", () => {
    const approve = (amount: string) =>
      JSON.stringify({
        to: "0x55d398326f99059fF775485246999027B3197955",
        chainId: 56,
        data: `0x095ea7b3${word(STRANGER)}${word(amount)}`,
      });
    const unlimited = decodeSignatureRequest(approve("f".repeat(64)), NOW);
    expect(keys(unlimited)).toEqual(["unlimited", "txApprove", "unknownSpender"]);
    const revoke = decodeSignatureRequest(approve("0"), NOW);
    expect(revoke.ok && revoke.value.kind === "transaction" && revoke.value.pattern).toBe("revoke-all");
    const { verdictOf } = { verdictOf: (f: { severity: string }[]) => f.map((x) => x.severity) };
    expect(revoke.ok && verdictOf(revoke.value.findings)).toEqual(["info"]);
    const call = decodeSignatureRequest(JSON.stringify({ to: STRANGER, data: "0x12345678", value: "0x10" }), NOW);
    expect(keys(call)).toEqual(["txUnknownCall", "txValue", "txNoChain"]);
  });

  it("treats an EIP-7702 authorization for every chain as dangerous, and names known delegates", async () => {
    const { exampleAuthorization } = await import("@/modules/tools/signature-decoder/examples");
    const r = decodeSignatureRequest(exampleAuthorization, NOW);
    if (!r.ok || r.value.kind !== "authorization") throw new Error("expected an authorization");
    expect(r.value.allChains).toBe(true);
    expect(keys(r)).toEqual(["authorization", "authorizationAllChains", "unknownDelegate"]);
    const metamask = decodeSignatureRequest(
      JSON.stringify({ chainId: 1, contractAddress: "0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B", nonce: 0 }),
      NOW,
    );
    expect(keys(metamask)).toEqual(["authorization", "knownDelegate"]);
    const drainer = decodeSignatureRequest(
      JSON.stringify({ chainId: 1, address: "0x930fcc37d6042c79211ee18a02857cb1fd7f0d0b", nonce: 0 }),
      NOW,
    );
    expect(keys(drainer)).toEqual(["knownDrainer", "authorization"]);
    const reset = decodeSignatureRequest(
      JSON.stringify({ chainId: 1, address: "0x0000000000000000000000000000000000000000", nonce: 3 }),
      NOW,
    );
    expect(keys(reset)).toEqual(["authorizationReset"]);
  });

  it("flags delegations inside a transaction request", () => {
    const r = decodeSignatureRequest(
      JSON.stringify({
        to: STRANGER,
        data: "0x",
        chainId: 1,
        authorizationList: [{ address: STRANGER, chainId: 1, nonce: 1 }],
      }),
      NOW,
    );
    expect(keys(r)).toContain("authorization");
  });

  it("warns about Safe transactions that use delegatecall or change the owners", () => {
    const safeTx = (operation: number, data: string) =>
      JSON.stringify({
        types: {
          EIP712Domain: [
            { name: "chainId", type: "uint256" },
            { name: "verifyingContract", type: "address" },
          ],
          SafeTx: [
            { name: "to", type: "address" },
            { name: "value", type: "uint256" },
            { name: "data", type: "bytes" },
            { name: "operation", type: "uint8" },
            { name: "safeTxGas", type: "uint256" },
            { name: "baseGas", type: "uint256" },
            { name: "gasPrice", type: "uint256" },
            { name: "gasToken", type: "address" },
            { name: "refundReceiver", type: "address" },
            { name: "nonce", type: "uint256" },
          ],
        },
        primaryType: "SafeTx",
        domain: { chainId: 1, verifyingContract: "0x1111111111111111111111111111111111111111" },
        message: {
          to: STRANGER,
          value: "0",
          data,
          operation,
          safeTxGas: "0",
          baseGas: "0",
          gasPrice: "0",
          gasToken: "0x0000000000000000000000000000000000000000",
          refundReceiver: "0x0000000000000000000000000000000000000000",
          nonce: "4",
        },
      });
    expect(keys(decodeSignatureRequest(safeTx(1, "0x"), NOW))).toContain("safeDelegatecall");
    expect(keys(decodeSignatureRequest(safeTx(0, `0x0d582f13${word(STRANGER)}${word("1")}`), NOW))).toContain(
      "safeAdmin",
    );
  });

  it("compares a Sign-In with Ethereum message with the site the visitor is on", async () => {
    const { siweDomainOf } = await import("@/modules/tools/signature-decoder/decode");
    const siwe = `app.example.org wants you to sign in with your Ethereum account:\n${STRANGER}\n\nURI: https://app.example.org\nVersion: 1\nChain ID: 1\nNonce: 32891756\nIssued At: 2026-11-24T10:00:00Z`;
    expect(siweDomainOf(siwe)).toBe("app.example.org");
    expect(keys(decodeSignatureRequest(siwe, NOW))).toEqual(["plainMessage", "siweMessage"]);
    expect(keys(decodeSignatureRequest(siwe, NOW, "app.example.org"))).toContain("siteMatches");
    expect(keys(decodeSignatureRequest(siwe, NOW, "app-example.org"))[0]).toBe("siteMismatch");
  });

  it("never gives a 'safe' verdict: at best, no danger signs", async () => {
    const { verdictOf } = await import("@/modules/tools/signature-decoder/decode");
    expect(verdictOf([{ severity: "info", key: "plainMessage" }])).toBe("noSigns");
    expect(verdictOf([{ severity: "medium", key: "x" }])).toBe("check");
    expect(verdictOf([{ severity: "high", key: "x" }])).toBe("warning");
  });
});
