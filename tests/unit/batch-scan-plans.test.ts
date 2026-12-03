import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/plans/plans";

process.env.PGLITE_DIR = "memory";
const { resetDb } = await import("@/server/db/client");
const { POST } = await import("@/app/api/v1/batch-scans/route");
const { scanManager } = await import("@/server/batch-scan/service");

const wallets = (n: number, offset = 0) =>
  Array.from({ length: n }, (_, i) => `0x${(i + 1 + offset).toString(16).padStart(40, "0")}`);

function start(addresses: string[], ip: string) {
  return POST(
    new NextRequest("https://crypy.org/api/v1/batch-scans", {
      method: "POST",
      headers: { origin: "https://crypy.org", host: "crypy.org", "x-real-ip": ip, "content-type": "application/json" },
      body: JSON.stringify({ chains: ["bsc"], addresses }),
    }),
  );
}

describe("server scan plan limits (visitor)", () => {
  afterAll(() => resetDb());

  it("refuses a list above the visitor's limit, without using a scan", async () => {
    const answer = await (await start(wallets(LIMITS.visitor.serverScanWallets + 1), "10.0.0.1")).json();
    expect(answer.data).toMatchObject({ refused: "plan-limit", tier: "visitor", maxWallets: 50, credits: 0 });
  });

  it("allows the day's scans, then refuses the next with when it resets", async () => {
    const ip = "10.0.0.2";
    for (let i = 0; i < LIMITS.visitor.serverScansPerDay; i++) {
      const answer = await (await start(wallets(2, i * 10), ip)).json();
      expect(answer.data.refused, JSON.stringify(answer)).not.toBe("daily-scans");
      // One scan at a time per person: stop it so the next can start.
      expect(answer.data.jobId).toBeTruthy();
      scanManager().control(answer.data.jobId, "cancel");
      for (
        let t = 0;
        t < 100 && !["cancelled", "done"].includes(scanManager().view(answer.data.jobId)?.status ?? "");
        t++
      )
        await new Promise((r) => setTimeout(r, 20));
    }
    const refused = await (await start(wallets(2, 99), ip)).json();
    expect(refused.data).toMatchObject({ refused: "daily-scans", tier: "visitor", perDay: 3 });
    expect(new Date(refused.data.resetsAt).getUTCHours()).toBe(0);
    // Another visitor still has theirs.
    const other = await (await start(wallets(2), "10.0.0.3")).json();
    expect(other.data.refused).not.toBe("daily-scans");
  });
});
