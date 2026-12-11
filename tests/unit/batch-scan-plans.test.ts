import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/plans/plans";

process.env.PGLITE_DIR = "memory";
const { resetDb } = await import("@/server/db/client");
const { POST } = await import("@/app/api/v1/batch-scans/route");
const { scanManager } = await import("@/server/batch-scan/service");
const { getDb } = await import("@/server/db/client");
const { accounts, sessions, usageEvents, users } = await import("@/server/db/schema");
const { createHash, randomBytes } = await import("node:crypto");
const { eq } = await import("drizzle-orm");

/** A signed-in person with `credits` scan credits; returns their session cookie. */
async function signedIn(credits: number) {
  const db = await getDb();
  const [user] = await db.insert(users).values({ scanCredits: credits }).returning();
  const address = `0x${randomBytes(20).toString("hex")}`;
  const accountId = `eip155:1:${address}`;
  await db.insert(accounts).values({ accountId, userId: user!.id });
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: createHash("sha256").update(token).digest("hex"),
    userId: user!.id,
    accountId,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return { db, userId: user!.id, cookie: `crypy_session=${token}` };
}

async function stop(jobId: string) {
  scanManager().control(jobId, "cancel");
  for (let t = 0; t < 100 && !["cancelled", "done"].includes(scanManager().view(jobId)?.status ?? ""); t++)
    await new Promise((r) => setTimeout(r, 20));
}

const wallets = (n: number, offset = 0) =>
  Array.from({ length: n }, (_, i) => `0x${(i + 1 + offset).toString(16).padStart(40, "0")}`);

function start(addresses: string[], ip: string, cookie?: string) {
  return POST(
    new NextRequest("https://crypy.org/api/v1/batch-scans", {
      method: "POST",
      headers: {
        origin: "https://crypy.org",
        host: "crypy.org",
        "x-real-ip": ip,
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({ chains: ["bsc"], addresses }),
    }),
  );
}

describe("server scan plan limits (visitor)", () => {
  afterAll(() => resetDb());

  it("refuses a list above the visitor's limit, without using a scan", async () => {
    const answer = await (await start(wallets(LIMITS.visitor.serverScanWallets + 1), "10.0.0.1")).json();
    expect(answer.data).toMatchObject({
      refused: "plan-limit",
      tier: "visitor",
      maxWallets: LIMITS.visitor.serverScanWallets,
      credits: 0,
    });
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
    expect(refused.data).toMatchObject({
      refused: "daily-scans",
      tier: "visitor",
      perDay: LIMITS.visitor.serverScansPerDay,
    });
    expect(new Date(refused.data.resetsAt).getUTCHours()).toBe(0);
    // Another visitor still has theirs.
    const other = await (await start(wallets(2), "10.0.0.3")).json();
    expect(other.data.refused).not.toBe("daily-scans");
  });
});

describe("server scans for signed-in people: free scans first, then credits", () => {
  afterAll(() => resetDb());

  it("uses free scans, then credits (1 per wallet), records each use, and refuses when credits run out", async () => {
    const { db, userId, cookie } = await signedIn(5);
    // A different network address each time (the start limiter is per address); the daily count is per person.
    const ip = (i: number) => `10.0.2.${i}`;
    for (let i = 0; i < LIMITS.free.serverScansPerDay; i++) {
      const answer = await (await start(wallets(2, i * 10), ip(i), cookie)).json();
      expect(answer.data).toMatchObject({ freeUse: true, creditsUsed: 0 });
      await stop(answer.data.jobId);
    }
    // Free scans used: 3 wallets cost 3 credits.
    const paid = await (await start(wallets(3, 500), ip(50), cookie)).json();
    expect(paid.data).toMatchObject({ freeUse: false, creditsUsed: 3 });
    await stop(paid.data.jobId);
    const [after] = await db.select({ c: users.scanCredits }).from(users).where(eq(users.id, userId));
    expect(after!.c).toBe(2);
    // 3 more wallets need 3 credits; only 2 left.
    const refused = await (await start(wallets(3, 600), ip(51), cookie)).json();
    expect(refused.data).toMatchObject({ refused: "daily-scans", credits: 2, creditsNeeded: 3 });
    const events = await db.select().from(usageEvents).where(eq(usageEvents.userId, userId));
    expect(events).toHaveLength(LIMITS.free.serverScansPerDay + 1);
    expect(events.filter((e) => !e.freeUse)).toEqual([expect.objectContaining({ credits: 3, wallets: 3, chains: 1 })]);
  });

  it("a free scan above the per-scan limit takes credits only for the extra wallets", async () => {
    const { db, userId, cookie } = await signedIn(1_000);
    const answer = await (await start(wallets(LIMITS.free.serverScanWallets + 7, 2000), "10.0.1.2", cookie)).json();
    expect(answer.data).toMatchObject({ freeUse: true, creditsUsed: 7 });
    await stop(answer.data.jobId);
    const [after] = await db.select({ c: users.scanCredits }).from(users).where(eq(users.id, userId));
    expect(after!.c).toBe(993);
  });

  it("a large list on credits (the owner's 4,976 wallets) is accepted; its body fits the 1 MB the web server allows", async () => {
    const { cookie } = await signedIn(5_000);
    const list = wallets(4_976, 50_000);
    const size = JSON.stringify({ chains: ["bsc"], addresses: list }).length;
    // scripts/server/nginx-site.sh allows 1 MB on this route; the app's own cap is 600 KB.
    expect(size).toBeLessThan(600_000);
    const nginx = readFileSync("scripts/server/nginx-site.sh", "utf8");
    expect(nginx).toMatch(/location = \/api\/v1\/batch-scans \{\s*client_max_body_size 1m;/);
    const answer = await (await start(list, "10.0.1.3", cookie)).json();
    expect(answer.ok).toBe(true);
    expect(answer.data).toMatchObject({ freeUse: true, creditsUsed: 4_976 - LIMITS.free.serverScanWallets });
    await stop(answer.data.jobId);
  });
});
