/** F-049: addresses in a wallet's history that drainer / scam lists name. */
import { describe, expect, it } from "vitest";
import { contactsToCheck, riskyContacts } from "@/lib/activity/risky";
import type { Transfer } from "@/lib/activity/types";

const ME = "0x1111111111111111111111111111111111111111";
const DRAINER = "0xdddddddddddddddddddddddddddddddddddddddd";
const FRIEND = "0x2222222222222222222222222222222222222222";
const SCAM_TOKEN = "0x5555555555555555555555555555555555555555";
const USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";

let n = 0;
function transfer(over: Partial<Transfer>): Transfer {
  n++;
  return {
    id: `t${n}`,
    chain: "ethereum",
    hash: `0x${n.toString(16).padStart(64, "0")}`,
    block: 100 + n,
    time: 1_790_000_000 + n,
    direction: "out",
    kind: "token",
    internal: false,
    from: ME,
    to: FRIEND,
    asset: { address: USDT, symbol: "USDT", decimals: 6, tokenId: null },
    amount: "1000000",
    valueNowUsd: 1,
    ...over,
  };
}

describe("risky contacts", () => {
  it("lists counterparties and token contracts once, without the wallet itself or the zero address", () => {
    const list = contactsToCheck(ME.toUpperCase().replace("0X", "0x"), [
      transfer({ to: DRAINER }),
      transfer({ direction: "in", from: "0x0000000000000000000000000000000000000000", to: ME }),
      transfer({ to: DRAINER }),
    ]);
    expect(list.sort()).toEqual([DRAINER, USDT].sort());
  });

  it("puts payments to a listed address first, counts them and keeps the newest", () => {
    const sent1 = transfer({ to: DRAINER });
    const sent2 = transfer({ to: DRAINER.toUpperCase().replace("0X", "0x") });
    const airdrop = transfer({
      direction: "in",
      from: DRAINER,
      to: ME,
      asset: { address: SCAM_TOKEN, symbol: "USDT-gift", decimals: 18, tokenId: null },
    });
    const ok = transfer({ to: FRIEND });
    const found = riskyContacts(ME, [airdrop, sent1, ok, sent2], {
      [DRAINER]: ["scamsniffer", "crypy"],
      [SCAM_TOKEN]: ["scamsniffer"],
    });
    expect(found.map((f) => f.kind)).toEqual(["sent-to", "token", "received-from"]);
    expect(found[0]).toMatchObject({ address: DRAINER, count: 2, sources: ["scamsniffer", "crypy"] });
    expect(found[0]!.last.hash).toBe(sent2.hash);
    expect(found[1]).toMatchObject({ address: SCAM_TOKEN, symbol: "USDT-gift" });
  });

  it("finds nothing when no list names an address (and never marks anything safe)", () => {
    expect(riskyContacts(ME, [transfer({}), transfer({ direction: "in", from: FRIEND, to: ME })], {})).toEqual([]);
  });

  it("ignores moves to itself and keeps networks apart", () => {
    const found = riskyContacts(
      ME,
      [
        transfer({ direction: "self", to: ME }),
        transfer({ to: DRAINER, chain: "bsc" }),
        transfer({ to: DRAINER, chain: "ethereum" }),
      ],
      { [DRAINER]: ["crypy"] },
    );
    expect(found.map((f) => f.chain).sort()).toEqual(["bsc", "ethereum"]);
  });
});
