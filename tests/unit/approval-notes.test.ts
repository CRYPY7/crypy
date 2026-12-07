import { describe, expect, it } from "vitest";
import { approvalNoteKey } from "@/components/entity/approvals-shared";
import { PERMIT2_CONTRACTS } from "@/config/known-contracts";
import en from "../../messages/en.json";

const P2 = [...PERMIT2_CONTRACTS];
const ROUTER = "0x66a9893cc07d91d95644aedd05d03f95e1dba8af";

describe("approval notes (X-15, F-158)", () => {
  it("explains apps' allowances inside Permit2", () => {
    expect(approvalNoteKey("permit2", ROUTER, P2)).toBe("permit2Note");
  });

  it("explains an approval to Permit2 itself, in any letter case", () => {
    expect(approvalNoteKey("token", "0x000000000022D473030F116dDEE9F6B43aC78BA3", P2)).toBe("permit2HubNote");
    expect(approvalNoteKey("token", PERMIT2_CONTRACTS[1], P2)).toBe("permit2HubNote");
  });

  it("explains approve-all for a whole NFT collection", () => {
    expect(approvalNoteKey("nft-all", ROUTER, P2)).toBe("nftAllNote");
  });

  it("adds nothing to a plain token approval or a single NFT", () => {
    expect(approvalNoteKey("token", ROUTER, P2)).toBeNull();
    expect(approvalNoteKey("nft-one", ROUTER, P2)).toBeNull();
  });

  it("has every note text in English", () => {
    const ui = en.entity.approvals.ui as Record<string, string>;
    for (const k of ["permit2Note", "permit2HubNote", "nftAllNote"]) expect(ui[k]).toMatch(/\{symbol\}/);
  });
});
