/**
 * F-095 live (LIVE=1 with ALCHEMY_API_KEY loaded, e.g. `node --env-file=.env.local`): 7 days of a busy BNB Chain wallet,
 * from balances at each day's last block and CRYPY's own daily prices.
 */
import { describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";

describe.skipIf(process.env.LIVE !== "1")("portfolio history (live)", () => {
  it("7 days of a busy BNB Chain wallet", async () => {
    const { walletHistory } = await import("@/server/services/portfolio-history");
    const wallet = "0x8894e0a0c962cb723c1976a4421c95949be2d4e3";
    const usdt = { address: "0x55d398326f99059ff775485246999027b3197955", decimals: 18 };
    let answer = await walletHistory("bsc", wallet, "7d", [usdt]);
    for (let i = 0; i < 3 && answer.status === "ok" && answer.pending; i++)
      answer = await walletHistory("bsc", wallet, "7d", [usdt]);
    console.log(JSON.stringify(answer, null, 1).slice(0, 1500));
    expect(answer.status).toBe("ok");
    if (answer.status !== "ok") return;
    expect(answer.points).toHaveLength(7);
    expect(answer.points.filter((p) => (p.usd ?? 0) > 0).length).toBeGreaterThan(0);
  }, 300_000);
});
