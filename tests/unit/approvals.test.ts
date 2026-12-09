import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { encodeFunctionData, maxUint256 } from "viem";
import { isUnlimited, rateApproval, rateApprovals, summarize } from "@/lib/approvals/evaluate";
import type { ApprovalFact } from "@/lib/approvals/types";
import { parseGoPlusApprovals } from "@/server/security/external";
import { PERMIT2_ADDRESSES, REVOKE_SELECTORS, assertRevoke, buildRevoke, revokeAbi } from "@/wallets/evm/revoke";
import type { RevokeRequest } from "@/wallets/types";

const TOKEN = "0x55d398326f99059fF775485246999027B3197955";
const SPENDER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const OWNER = "0x1234567890AbcdEF1234567890aBcdef12345678";

const fact = (
  over: Partial<Omit<ApprovalFact, "spender">> & { spender?: Partial<ApprovalFact["spender"]> } = {},
): ApprovalFact => {
  const { spender, ...rest } = over;
  return {
    kind: "token",
    token: { address: TOKEN, symbol: "USDT", name: "Tether", decimals: 18 },
    spender: {
      address: SPENDER,
      type: "contract",
      name: null,
      sourceVerified: null,
      goplus: null,
      createdAt: null,
      goplusName: null,
      ...spender,
    },
    allowance: maxUint256.toString(),
    unlimited: true,
    expiresAt: null,
    permit2: null,
    balance: "1000",
    priceUsd: 1,
    atRiskUsd: 10,
    lastChange: null,
    foundBy: ["goplus"],
    ...rest,
  };
};

describe("approval risks", () => {
  it("GoPlus malicious wins over GoPlus trust and over a wallet or unknown contract", () => {
    const r = rateApproval(fact({ spender: { goplus: { malicious: true, doubt: false, trusted: true } } }));
    expect([r.risk, r.attention, r.reason]).toEqual(["malicious", true, "malicious"]);
  });
  it("disputed: GoPlus flags a contract that CRYPY's own list names (e.g. 0x AllowanceHolder) → check, both views", () => {
    const r = rateApproval(
      fact({ spender: { name: "0x AllowanceHolder", goplus: { malicious: true, doubt: true, trusted: false } } }),
    );
    expect([r.risk, r.attention, r.reason]).toEqual(["check", false, "disputed"]);
  });
  it("a plain or delegated wallet as spender is high risk", () => {
    expect(rateApproval(fact({ spender: { type: "wallet" } })).risk).toBe("high");
    expect(rateApproval(fact({ spender: { type: "delegated" } })).risk).toBe("high");
  });
  it("known apps, trusted, published source and unknown contracts", () => {
    expect(rateApproval(fact({ spender: { name: "PancakeSwap v2 Router" } })).risk).toBe("known");
    expect(rateApproval(fact({ spender: { goplus: { malicious: false, doubt: false, trusted: true } } })).risk).toBe(
      "known",
    );
    expect(rateApproval(fact({ spender: { sourceVerified: true } })).risk).toBe("normal");
    const unknown = rateApproval(fact({ spender: { sourceVerified: false } }));
    expect([unknown.risk, unknown.reason, unknown.attention]).toEqual(["check", "unknownContract", false]);
    expect(rateApproval(fact({ spender: { type: null } })).reason).toBe("unreadable");
  });
  it("unused approvals: nothing held", () => {
    const r = rateApproval(fact({ balance: "0", spender: { name: "Router" } }));
    expect([r.unused, r.reason]).toEqual([true, "unused"]);
  });
  it("sorts riskiest first, then by value at risk, and sums", () => {
    const list = rateApprovals([
      fact({ spender: { name: "Router" }, atRiskUsd: 500 }),
      fact({ spender: { type: "wallet" }, atRiskUsd: 5 }),
      fact({ spender: { type: "wallet" }, atRiskUsd: 50 }),
      fact({
        kind: "nft-all",
        allowance: null,
        atRiskUsd: null,
        spender: { goplus: { malicious: true, doubt: false, trusted: false } },
      }),
    ]);
    expect(list.map((a) => a.risk)).toEqual(["malicious", "high", "high", "known"]);
    expect(list[1]!.atRiskUsd).toBe(50);
    const s = summarize(list);
    expect(s).toMatchObject({
      total: 4,
      attention: 3,
      malicious: 1,
      walletSpenders: 2,
      nfts: 1,
      atRiskUsd: 555,
      attentionUsd: 55,
    });
  });
  it("unlimited thresholds", () => {
    expect(isUnlimited(maxUint256, "token")).toBe(true);
    expect(isUnlimited(2n ** 255n, "token")).toBe(true);
    expect(isUnlimited(10n ** 30n, "token")).toBe(false);
    expect(isUnlimited(2n ** 160n - 1n, "permit2")).toBe(true);
    expect(isUnlimited(10n ** 24n, "permit2")).toBe(false);
  });
});

describe("GoPlus approval leads", () => {
  it("reads token and NFT lists, keeps flags, ignores junk and single-item NFT approvals", () => {
    const tokens = [
      {
        token_address: TOKEN,
        approved_list: [
          {
            approved_contract: SPENDER,
            approved_time: 1730000000,
            hash: `0x${"ab".repeat(32)}`,
            address_info: { malicious_behavior: ["phishing"], doubt_list: 0, trust_list: 0 },
          },
          { approved_contract: "not-an-address" },
        ],
      },
      { token_address: "junk", approved_list: [{ approved_contract: SPENDER }] },
    ];
    const nfts = [
      {
        nft_address: TOKEN,
        approved_list: [
          { approved_contract: SPENDER, approved_for_all: 1, approved_time: 1730000000000 },
          { approved_contract: OWNER, approved_for_all: 0 },
        ],
      },
    ];
    const t = parseGoPlusApprovals(tokens, "token");
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({
      kind: "token",
      token: TOKEN.toLowerCase(),
      spender: SPENDER.toLowerCase(),
      at: 1730000000,
    });
    expect(t[0]!.flags.malicious).toBe(true);
    const n = parseGoPlusApprovals(nfts, "nft-all");
    expect(n).toHaveLength(1);
    expect(n[0]!.at).toBe(1730000000);
    expect(parseGoPlusApprovals("oops", "token")).toEqual([]);
  });
});

describe("revoke transactions (the only transactions CRYPY builds)", () => {
  const req = (kind: RevokeRequest["kind"], permit2: string = PERMIT2_ADDRESSES[0]): RevokeRequest => ({
    ...(kind === "permit2" ? { permit2 } : {}),
    chainId: 56,
    owner: OWNER,
    kind,
    token: TOKEN,
    spender: SPENDER,
  });

  it("builds the three zeroing calls with value 0", () => {
    const erc20 = buildRevoke(req("token"));
    expect([erc20.to.toLowerCase(), erc20.data.slice(0, 10), erc20.value]).toEqual([
      TOKEN.toLowerCase(),
      REVOKE_SELECTORS.approve,
      0n,
    ]);
    expect(erc20.data.endsWith("0".repeat(64))).toBe(true);
    const nft = buildRevoke(req("nft-all"));
    expect(nft.data.slice(0, 10)).toBe(REVOKE_SELECTORS.setApprovalForAll);
    const p2 = buildRevoke(req("permit2"));
    expect([p2.to, p2.data.slice(0, 10)]).toEqual([PERMIT2_ADDRESSES[0], REVOKE_SELECTORS.permit2]);
    const pancake = buildRevoke(req("permit2", PERMIT2_ADDRESSES[1]));
    expect(pancake.to).toBe(PERMIT2_ADDRESSES[1]);
    // Only listed Permit2 contracts; and the transaction must go to the one named in the request.
    expect(() => buildRevoke(req("permit2", SPENDER))).toThrow(/unknown Permit2/);
    expect(() => assertRevoke(pancake, req("permit2"))).toThrow(/Permit2/);
  });

  it("refuses anything that isn't exactly a revoke", () => {
    const r = req("token");
    const good = buildRevoke(r);
    const nonzero = encodeFunctionData({ abi: revokeAbi, functionName: "approve", args: [SPENDER, 1n] });
    expect(() => assertRevoke({ ...good, data: nonzero }, r)).toThrow(/zero/);
    expect(() => assertRevoke({ ...good, value: 1n }, r)).toThrow(/value/);
    expect(() => assertRevoke({ ...good, to: SPENDER }, r)).toThrow(/contract/);
    expect(() => assertRevoke({ ...good, data: `${good.data}00` }, r)).toThrow();
    const otherSpender = encodeFunctionData({ abi: revokeAbi, functionName: "approve", args: [OWNER, 0n] });
    expect(() => assertRevoke({ ...good, data: otherSpender }, r)).toThrow(/spender/);
    // transfer(address,uint256) — same shape as approve, different function.
    expect(() => assertRevoke({ ...good, data: `0xa9059cbb${good.data.slice(10)}` }, r)).toThrow(/function/);
    const nftOn = encodeFunctionData({ abi: revokeAbi, functionName: "setApprovalForAll", args: [SPENDER, true] });
    expect(() => assertRevoke({ to: TOKEN, data: nftOn }, req("nft-all"))).toThrow(/zero/);
    expect(() => assertRevoke({ ...buildRevoke(req("permit2")), to: TOKEN }, req("permit2"))).toThrow(/Permit2/);
    expect(() => buildRevoke({ ...r, spender: "0x123" })).toThrow(/address/);
  });

  it("only the reviewed revoke, batch revoke, sign-in, payment, token creator, lock, liquidity and contract-write runners can ask a wallet to send or sign", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name)) files.push(path);
      }
    };
    walk("src");
    const signing =
      /\b(sendTransaction|writeContract|signMessage|signTypedData|sendCalls|useSendTransaction|useWriteContract|useSignMessage|useSignTypedData|useSendCalls|eth_sendTransaction|eth_sign|personal_sign)\b/;
    const users = files.filter((f) => signing.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
    expect(users.map((f) => f.replaceAll("\\", "/")).sort()).toEqual([
      // Server-side only: signs Pro discount passes with CRYPY's own pass key (never a user's wallet).
      "src/server/token-creator/pass.ts",
      "src/wallets/evm/add-liquidity-runner.ts",
      "src/wallets/evm/batch-revoke-runner.ts",
      "src/wallets/evm/contract-write-runner.ts",
      "src/wallets/evm/create-token-runner.ts",
      "src/wallets/evm/pay-runner.ts",
      "src/wallets/evm/remove-liquidity-runner.ts",
      "src/wallets/evm/revoke-runner.ts",
      "src/wallets/evm/sign-in-runner.ts",
      "src/wallets/evm/token-lock-runner.ts",
    ]);
    // The sign-in runner may only ask for a message signature: never a transaction, typed data or calls.
    const signIn = readFileSync("src/wallets/evm/sign-in-runner.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(signIn).not.toMatch(
      /\b(sendTransaction|writeContract|signTypedData|sendCalls|eth_sendTransaction|eth_sign\b)/,
    );
    expect(signIn.match(/\bsignMessage\(/g)).toHaveLength(1);
    // The payment runner sends one transaction, built and checked by payment.ts; it never signs messages or data.
    const pay = readFileSync("src/wallets/evm/pay-runner.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(pay).not.toMatch(/\b(writeContract|signMessage|signTypedData|sendCalls|eth_sign\b|personal_sign)/);
    expect(pay.match(/\bsendTransaction\(/g)).toHaveLength(1);
    expect(pay).toMatch(/tx = buildPayment\(quote\)/);
    // The batch revoke runner sends one batch of calls, built and checked by batch-revoke.ts; nothing else.
    const batch = readFileSync("src/wallets/evm/batch-revoke-runner.ts", "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(batch).not.toMatch(
      /\b(sendTransaction|writeContract|signMessage|signTypedData|eth_sendTransaction|eth_sign\b|personal_sign)/,
    );
    expect(batch.match(/\bsendCalls\(/g)).toHaveLength(1);
    expect(batch).toMatch(/buildBatchRevoke\(/);
    expect(batch).toMatch(/forceAtomic: true/);
    // The Token Creator runner sends two kinds of transaction, each built and checked by create-token.ts.
    const create = readFileSync("src/wallets/evm/create-token-runner.ts", "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(create).not.toMatch(/\b(writeContract|signMessage|signTypedData|sendCalls|eth_sign\b|personal_sign)/);
    expect(create.match(/\bsendTransaction\(/g)).toHaveLength(2);
    expect(create).toMatch(/tx = buildCreate\(order\)/);
    expect(create).toMatch(/tx = buildOwnerAction\(action\)/);
    // The Token Lock runner sends three kinds of transaction (exact approve, createLock, owner steps), all from
    // token-lock.ts; the owner steps go through the Token Creator runner's sendOwnerTransaction (one checked tx, value 0).
    const lock = readFileSync("src/wallets/evm/token-lock-runner.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(lock).not.toMatch(/\b(writeContract|signMessage|signTypedData|sendCalls|eth_sign\b|personal_sign)/);
    expect(lock.match(/\bsendTransaction\(/g)).toHaveLength(2);
    expect(lock).toMatch(/return sendOwnerTransaction\(config, action\.chainId, account, tx, onStep\)/);
    expect(create).toMatch(
      /sendTransaction\(config, \{ chainId: chainId as ChainId, account, to: tx\.to, data: tx\.data, value: 0n \}\)/,
    );
    expect(lock).toMatch(/const tx = buildApprove\(order, reset\)/);
    expect(lock).toMatch(/tx = buildCreateLock\(order\)/);
    expect(lock).toMatch(/tx = buildLockAction\(action\)/);
    expect(lock).not.toMatch(/maxUint256|2n \*\* 256n/);
    // The Add Liquidity runner sends two kinds of transaction (exact approve, the router deposit), both from
    // add-liquidity.ts; never an unlimited approval.
    const liquidity = readFileSync("src/wallets/evm/add-liquidity-runner.ts", "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(liquidity).not.toMatch(/\b(writeContract|signMessage|signTypedData|sendCalls|eth_sign\b|personal_sign)/);
    expect(liquidity.match(/\bsendTransaction\(/g)).toHaveLength(2);
    expect(liquidity).toMatch(/const tx = buildApproveForRouter\(order, side, reset\)/);
    expect(liquidity).toMatch(/tx = buildAddLiquidity\(order\)/);
    expect(liquidity).not.toMatch(/maxUint256|2n \*\* 256n/);
    // The Remove Liquidity runner sends two kinds of transaction (exact LP approve, the router removal), both from
    // remove-liquidity.ts; never an unlimited approval.
    const removal = readFileSync("src/wallets/evm/remove-liquidity-runner.ts", "utf8").replace(
      /\/\*[\s\S]*?\*\/|\/\/.*$/gm,
      "",
    );
    expect(removal).not.toMatch(/\b(writeContract|signMessage|signTypedData|sendCalls|eth_sign\b|personal_sign)/);
    expect(removal.match(/\bsendTransaction\(/g)).toHaveLength(2);
    expect(removal).toMatch(/const approve = buildApproveLp\(order\)/);
    expect(removal).toMatch(/tx = buildRemoveLiquidity\(order\)/);
    expect(removal).not.toMatch(/maxUint256|2n \*\* 256n/);
    // The pass signer runs on the server with its own key and only signs typed data.
    const pass = readFileSync("src/server/token-creator/pass.ts", "utf8");
    expect(pass).toMatch(/^import "server-only";/);
    expect(pass).not.toMatch(/\b(sendTransaction|writeContract|signMessage|sendCalls)\b/);
  });
});

describe("spam tokens", () => {
  it("a wallet spender on a likely-spam token never needs attention, but malicious keeps its reason", () => {
    const list = rateApprovals(
      [
        fact({ spender: { type: "wallet" } }),
        fact({ spender: { goplus: { malicious: true, doubt: false, trusted: false } } }),
      ],
      new Set([TOKEN.toLowerCase()]),
    );
    expect(list.every((a) => a.spamToken && !a.attention)).toBe(true);
    expect(list.map((a) => a.reason).sort()).toEqual(["malicious", "spamToken"]);
    expect(summarize(list)).toMatchObject({ attention: 0, malicious: 0, walletSpenders: 0 });
  });
});

describe("new contracts and GoPlus spender details", () => {
  it("an unknown contract created shortly before the approval is flagged as new", () => {
    const day = 86_400;
    const at = 1_790_000_000;
    const recent = rateApproval(
      fact({ spender: { sourceVerified: false, createdAt: at - 3 * day }, lastChange: { at, tx: null } }),
    );
    expect([recent.risk, recent.reason]).toEqual(["check", "newContract"]);
    const old = rateApproval(
      fact({ spender: { sourceVerified: false, createdAt: at - 400 * day }, lastChange: { at, tx: null } }),
    );
    expect(old.reason).toBe("unknownContract");
    expect(rateApproval(fact({ spender: { sourceVerified: false, createdAt: at } })).reason).toBe("unknownContract");
  });

  it("reads the spender's creation time from GoPlus", () => {
    const [lead] = parseGoPlusApprovals(
      [
        {
          token_address: TOKEN,
          approved_list: [
            { approved_contract: SPENDER, approved_time: 1795161967, address_info: { deployed_time: 1731965020 } },
          ],
        },
      ],
      "token",
    );
    expect(lead!.spenderCreatedAt).toBe(1731965020);
  });
});

describe("drainer lists (F-054)", () => {
  it("rates a spender on a drainer list as malicious, with its own reason", () => {
    const r = rateApproval(fact({ spender: { drainerList: ["scamsniffer"] } }));
    expect(r.risk).toBe("malicious");
    expect(r.reason).toBe("drainerList");
    expect(r.attention).toBe(true);
  });
  it("keeps GoPlus's reason when GoPlus also flags it", () => {
    const r = rateApproval(
      fact({ spender: { drainerList: ["crypy"], goplus: { malicious: true, doubt: false, trusted: false } } }),
    );
    expect(r.reason).toBe("malicious");
  });
  it("a listed contract that CRYPY names as official is disputed, never known-good", () => {
    const r = rateApproval(fact({ spender: { drainerList: ["scamsniffer"], name: "PancakeSwap Router" } }));
    expect(r.risk).toBe("check");
    expect(r.reason).toBe("disputed");
  });
});
