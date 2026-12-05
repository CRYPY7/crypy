/** F-041: single-NFT approvals: GoPlus leads, on-chain confirmation, the item revoke and the summary. */
import { describe, expect, it } from "vitest";
import { encodeFunctionData, zeroAddress } from "viem";
import { summarize } from "@/lib/approvals/evaluate";
import type { RatedApproval } from "@/lib/approvals/evaluate";
import { itemStillApproved } from "@/server/chains/evm/approvals";
import { parseGoPlusApprovals } from "@/server/security/external";
import { buildBatchRevoke } from "@/wallets/evm/batch-revoke";
import { REVOKE_SELECTORS, assertRevoke, buildRevoke, describeRevoke, revokeAbi } from "@/wallets/evm/revoke";
import type { RevokeRequest } from "@/wallets/types";

const NFT = "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D";
const SPENDER = "0x0d68083147e52207892c818b0be5788b2ccc5fdf";
const OWNER = "0x020cA66C30beC2c4Fe3861a94E4DB4A498A35872";

const req = (tokenId = "7282"): RevokeRequest => ({
  chainId: 1,
  owner: OWNER,
  kind: "nft-one",
  token: NFT,
  spender: SPENDER,
  tokenId,
});

describe("GoPlus single-NFT leads", () => {
  it("reads an item approval with its id (GoPlus sends it as a string or a number) and skips ones without", () => {
    // Shape from GoPlus's real nft721_approval_security answer (2026-12-04).
    const leads = parseGoPlusApprovals(
      [
        {
          nft_address: NFT,
          approved_list: [
            { approved_contract: SPENDER, approved_for_all: 0, approved_token_id: "7282", approved_time: 1700000000 },
            { approved_contract: SPENDER, approved_for_all: 0, approved_token_id: 9622 },
            { approved_contract: SPENDER, approved_for_all: 0, approved_token_id: null },
            { approved_contract: SPENDER, approved_for_all: 0, approved_token_id: "-1" },
            { approved_contract: SPENDER, approved_for_all: 1, approved_token_id: null },
          ],
        },
      ],
      "nft-all",
    );
    expect(leads.map((l) => [l.kind, l.tokenId])).toEqual([
      ["nft-one", "7282"],
      ["nft-one", "9622"],
      ["nft-all", undefined],
    ]);
    // Token lists never produce item approvals.
    expect(
      parseGoPlusApprovals(
        [{ token_address: NFT, approved_list: [{ approved_contract: SPENDER, approved_token_id: "1" }] }],
        "token",
      )[0]!.kind,
    ).toBe("token");
  });
});

describe("on-chain confirmation", () => {
  const ok = (result: unknown) => ({ status: "success", result });
  it("shows an item only while the wallet owns it and the spender is still its approved address", () => {
    expect(itemStillApproved(ok(OWNER), ok(SPENDER.toUpperCase().replace("0X", "0x")), OWNER, SPENDER)).toBe(true);
    // Real case: GoPlus still lists BAYC #7282, but its approval was cleared (approved address is zero).
    expect(itemStillApproved(ok(OWNER), ok(zeroAddress), OWNER, SPENDER)).toBe(false);
    expect(itemStillApproved(ok(SPENDER), ok(SPENDER), OWNER, SPENDER)).toBe(false);
    expect(itemStillApproved({ status: "failure" }, ok(SPENDER), OWNER, SPENDER)).toBe(false);
    expect(itemStillApproved(undefined, undefined, OWNER, SPENDER)).toBe(false);
  });
});

describe("item revoke: approve(0x0, id)", () => {
  it("builds exactly the clearing call with value 0", () => {
    const tx = buildRevoke(req());
    expect([tx.to.toLowerCase(), tx.data.slice(0, 10), tx.value]).toEqual([
      NFT.toLowerCase(),
      REVOKE_SELECTORS.approve,
      0n,
    ]);
    expect(tx.data).toBe(encodeFunctionData({ abi: revokeAbi, functionName: "approve", args: [zeroAddress, 7282n] }));
    expect(describeRevoke(req())).toBe("approve(0x0000…0000, 7282)");
  });

  it("refuses a missing or bad id, another id, another address or extra data", () => {
    expect(() => buildRevoke({ ...req(), tokenId: undefined })).toThrow(/item id/);
    expect(() => buildRevoke(req("12x"))).toThrow(/item id/);
    expect(() => buildRevoke(req(`1${"0".repeat(78)}`))).toThrow(/item id/);
    const good = buildRevoke(req());
    const otherId = encodeFunctionData({ abi: revokeAbi, functionName: "approve", args: [zeroAddress, 1n] });
    expect(() => assertRevoke({ ...good, data: otherId }, req())).toThrow(/item/);
    // approve(spender, id) would GIVE an approval: never allowed.
    const give = encodeFunctionData({ abi: revokeAbi, functionName: "approve", args: [SPENDER, 7282n] });
    expect(() => assertRevoke({ ...good, data: give }, req())).toThrow(/item/);
    expect(() => assertRevoke({ ...good, to: SPENDER }, req())).toThrow(/contract/);
    expect(() => assertRevoke({ ...good, data: `${good.data}00` }, req())).toThrow();
    expect(() => assertRevoke({ ...good, value: 1n }, req())).toThrow(/value/);
  });

  it("two items of one collection can be revoked in one batch, the same item only once", () => {
    const batch = buildBatchRevoke([req("1"), req("2")], null);
    expect(batch.calls).toHaveLength(2);
    expect(() => buildBatchRevoke([req("1"), req("1")], null)).toThrow(/repeated/);
  });
});

describe("summary", () => {
  it("counts single items as NFT approvals", () => {
    const base = { kind: "nft-one", unlimited: false, atRiskUsd: null, attention: false, risk: "normal" };
    const s = summarize([base, { ...base, kind: "nft-all", unlimited: true }] as unknown as RatedApproval[]);
    expect([s.nfts, s.unlimited, s.tokens]).toEqual([2, 1, 0]);
  });
});
