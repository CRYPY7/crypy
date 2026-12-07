import { describe, expect, it } from "vitest";
import { type CounterpartyLabel, appsUsed, counterparties } from "@/lib/activity/counterparties";
import type { Transfer } from "@/lib/activity/types";

const ME = "0x00000000000000000000000000000000000000a1";
const BOB = "0x00000000000000000000000000000000000000b2";
const CEX = "0x00000000000000000000000000000000000000c3";
const ROUTER = "0x00000000000000000000000000000000000000d4";
const SPAM = "0x00000000000000000000000000000000000000e5";

let n = 0;
function tr(direction: Transfer["direction"], other: string, opts: Partial<Transfer> = {}): Transfer {
  n++;
  return {
    id: `t${n}`,
    chain: "bsc",
    hash: `0x${n.toString(16).padStart(64, "0")}`,
    block: n,
    time: 1_700_000_000 + n,
    direction,
    kind: "token",
    internal: false,
    from: direction === "out" ? ME : other,
    to: direction === "out" ? other : ME,
    asset: { address: null, symbol: "BNB", decimals: 18, tokenId: null },
    amount: "1",
    valueNowUsd: null,
    ...opts,
  };
}

const labels: Record<string, CounterpartyLabel> = {
  [CEX]: { kind: "exchange", name: "Binance" },
  [ROUTER]: { kind: "contract", name: "PancakeSwap Router", type: "router" },
};
const labelOf = (_: string, a: string) => labels[a] ?? null;

/** F-013 / F-012: from transfers already loaded; labels are CRYPY's own lists. */
describe("counterparties", () => {
  it("ranks by transactions with the wallet, counts each transaction once per side, and labels known addresses", () => {
    const swap = tr("out", ROUTER);
    const list = counterparties(
      ME,
      [
        tr("out", BOB),
        tr("in", BOB),
        tr("out", BOB),
        tr("in", CEX),
        swap,
        // A second token moved in the same transaction counts once.
        {
          ...swap,
          id: "again",
          asset: { address: "0x00000000000000000000000000000000000000f6", symbol: "X", decimals: 18, tokenId: null },
        },
      ],
      labelOf,
    );
    expect(list.map((c) => [c.address, c.sent, c.received])).toEqual([
      [BOB, 2, 1],
      // A tie goes to the newest: the swap was made first.
      [CEX, 0, 1],
      [ROUTER, 1, 0],
    ]);
    expect(list.find((c) => c.address === CEX)!.label).toEqual({ kind: "exchange", name: "Binance" });
    expect(appsUsed(list)).toEqual([
      expect.objectContaining({ address: ROUTER, name: "PancakeSwap Router", type: "router", transactions: 1 }),
    ]);
  });

  it("leaves out spam tokens, zero amounts, moves to itself and the zero address", () => {
    const list = counterparties(
      ME,
      [
        tr("in", SPAM, { asset: { address: SPAM, symbol: "FREE", decimals: 18, tokenId: null } }),
        tr("in", BOB, { amount: "0" }),
        tr("self", ME),
        tr("in", "0x0000000000000000000000000000000000000000"),
        tr("out", BOB),
      ],
      labelOf,
      new Set([SPAM]),
    );
    expect(list.map((c) => c.address)).toEqual([BOB]);
  });
});
