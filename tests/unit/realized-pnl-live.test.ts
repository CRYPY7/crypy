/**
 * F-097 live (LIVE=1 with ALCHEMY_API_KEY loaded, e.g. `node --env-file=.env.local`): 7 days of a busy BNB Chain
 * wallet's realized profit and loss, from its transfers, opening balances and CRYPY's own daily prices.
 */
import { describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";

describe.skipIf(process.env.LIVE !== "1")("realized profit and loss (live)", () => {
  it("7 days of a busy BNB Chain wallet", async () => {
    const { walletRealized } = await import("@/server/services/realized-pnl");
    const wallet = "0x8894e0a0c962cb723c1976a4421c95949be2d4e3";
    let answer = await walletRealized("bsc", wallet, "7d", []);
    for (let i = 0; i < 3 && answer.status === "ok" && answer.pending; i++)
      answer = await walletRealized("bsc", wallet, "7d", []);
    if (answer.status === "ok")
      console.log(
        JSON.stringify({ ...answer, rows: answer.rows.slice(0, 6) }, null, 1).slice(0, 2500),
        answer.rows.length,
      );
    else console.log(answer);
    expect(answer.status).toBe("ok");
    if (answer.status !== "ok") return;
    expect(answer.rows.length).toBeGreaterThan(0);
  }, 600_000);
});
