import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const fee = await import("@/app/api/v1/batch-fee/route");
const report = await import("@/app/api/v1/batch-fee/[id]/route");
const usageRoute = await import("@/app/api/v1/usage/route");
const { accounts, payments, sessions, usageEvents, users } = await import("@/server/db/schema");
const { createHash, randomBytes } = await import("node:crypto");
const { eq } = await import("drizzle-orm");

let ip = 0;
function request(url: string, body: unknown, set: { origin?: string; cookie?: string } = {}) {
  return new NextRequest(`https://crypy.org${url}`, {
    method: "POST",
    headers: {
      origin: set.origin ?? "https://crypy.org",
      host: "crypy.org",
      "x-real-ip": `10.9.0.${++ip}`,
      "content-type": "application/json",
      ...(set.cookie ? { cookie: set.cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

async function signedIn() {
  const db = await getDb();
  const [user] = await db.insert(users).values({}).returning();
  const accountId = `eip155:1:0x${randomBytes(20).toString("hex")}`;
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

describe("batch revoke fee routes (X-27)", () => {
  afterAll(() => resetDb());
  const payer = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";

  it("refuses other sites and bad input before anything else", async () => {
    const other = await fee.POST(
      request("/api/v1/batch-fee", { chain: "bsc", payer }, { origin: "https://evil.example" }),
    );
    expect(other.status).toBe(403);
    const bad = await (await fee.POST(request("/api/v1/batch-fee", { chain: "bsc", payer: "0x12" }))).json();
    expect(bad.error.code).toBe("INVALID_INPUT");
  });

  it("a report needs a real batch revoke fee id and a transaction hash", async () => {
    const tx = `0x${"ab".repeat(32)}`;
    const missing = await (
      await report.POST(request("/api/v1/batch-fee/x", { txHash: tx, revokes: 2 }), params(crypto.randomUUID()))
    ).json();
    expect(missing.error.code).toBe("NOT_FOUND");
    const db = await getDb();
    const [pro] = await db
      .insert(payments)
      .values({
        product: "pro-month",
        chain: "bsc",
        coin: "native",
        treasury: "0xea59c9588e41ab0a654aa26d6849388fb597e7bb",
        payer,
        amountRaw: "1",
        decimals: 18,
        cents: 600,
        status: "quoted",
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    // Pro payments are reported on their own (signed-in) route, never here.
    const notFee = await (
      await report.POST(request("/api/v1/batch-fee/x", { txHash: tx, revokes: 2 }), params(pro!.id))
    ).json();
    expect(notFee.error.code).toBe("NOT_FOUND");
    const badHash = await (
      await report.POST(request("/api/v1/batch-fee/x", { txHash: "0x12", revokes: 2 }), params(pro!.id))
    ).json();
    expect(badHash.error.code).toBe("INVALID_INPUT");
  });

  it("a Pro member's fee-free batch is recorded only when signed in", async () => {
    const anonymous = await (
      await usageRoute.POST(request("/api/v1/usage", { kind: "batch-revoke", revokes: 3 }))
    ).json();
    expect(anonymous.error.code).toBe("UNAUTHORIZED");
    const { db, userId, cookie } = await signedIn();
    const ok = await (
      await usageRoute.POST(request("/api/v1/usage", { kind: "batch-revoke", revokes: 3 }, { cookie }))
    ).json();
    expect(ok.data).toEqual({ recorded: true });
    const rows = await db.select().from(usageEvents).where(eq(usageEvents.userId, userId));
    expect(rows).toMatchObject([{ kind: "batch-revoke", wallets: 3, freeUse: true, credits: 0 }]);
    const tooMany = await (
      await usageRoute.POST(request("/api/v1/usage", { kind: "batch-revoke", revokes: 99 }, { cookie }))
    ).json();
    expect(tooMany.error.code).toBe("INVALID_INPUT");
  });
});
