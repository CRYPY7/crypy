import { beforeEach, describe, expect, it } from "vitest";
import { runInBackground } from "@/server/background";
import { recordUsage, resetUsage } from "@/server/chains/evm/providers";
import { observe } from "@/server/outcomes/record";
import { resetWork, workSnapshot } from "@/server/usage/work";

const pub = { name: "public:publicnode.com", kind: "public" as const, url: "https://x.invalid" };
const alchemy = { name: "alchemy", kind: "alchemy" as const, url: "https://x.invalid" };
const infura = { name: "infura.io", kind: "extra" as const, url: "https://x.invalid" };

describe("node requests by tool (U1)", () => {
  beforeEach(() => {
    resetWork();
    resetUsage();
  });

  it("counts each node request for the tool whose visitor request made it", async () => {
    await observe(
      "balances",
      async () => {
        await Promise.resolve();
        recordUsage(pub, "eth_call");
        recordUsage(alchemy, "alchemy_getTokenBalances");
        recordUsage(infura, "eth_getLogs");
        return 1;
      },
      () => ({ outcome: "full", reasons: [] }),
    );
    recordUsage(pub, "eth_blockNumber");
    runInBackground(() => recordUsage(pub, "eth_blockNumber"));
    const lines = Object.fromEntries(workSnapshot().map((l) => [l.label, l]));
    expect(lines.balances).toMatchObject({
      visits: 1,
      publicRequests: 1,
      alchemyRequests: 1,
      alchemyUnits: 20,
      extraRequests: 1,
      extraUnits: 255,
    });
    expect(lines.other).toMatchObject({ publicRequests: 1 });
    expect(lines.background).toMatchObject({ publicRequests: 1 });
  });
});
