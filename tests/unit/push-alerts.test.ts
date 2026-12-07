import { createECDH } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory";
const { getDb, resetDb } = await import("@/server/db/client");
const { users, alerts, pushSubscriptions } = await import("@/server/db/schema");
const { eq } = await import("drizzle-orm");
const { deliverQueued } = await import("@/server/alerts/deliver");
const { enqueueAlerts } = await import("@/server/alerts/store");
const { addSubscription, browserCount, removeSubscription, MAX_BROWSERS } = await import("@/server/push/store");
type PushSend = import("@/server/push/deliver").PushSend;

const db = await getDb();
let userId = "";
let otherId = "";
const key = () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return ecdh.getPublicKey().toString("base64url");
};
const browser = (n: number) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/browser-${n}`,
  p256dh: key(),
  auth: Buffer.alloc(16, n).toString("base64url"),
});
const draft = (dedupeKey: string, severity: "danger" | "info" = "danger") => ({
  userId,
  itemId: null,
  kind: "sent" as const,
  severity,
  chain: "bsc",
  title: "Main wallet sent 250 USDT",
  details: { summary: "To 0x12…34 on BNB Chain", lines: ["l"], path: "/tx/0xabc?chain=bsc", muteItemId: null },
  dedupeKey,
});
const statusOf = async (dedupeKey: string) =>
  (await db.select().from(alerts).where(eq(alerts.dedupeKey, dedupeKey)))[0]!.status;

beforeAll(async () => {
  // Quiet hours off, so alerts go out whatever the time of the test run.
  const [u] = await db.insert(users).values({ quietOn: false }).returning();
  const [o] = await db.insert(users).values({}).returning();
  userId = u!.id;
  otherId = o!.id;
});
afterAll(() => resetDb());

describe("browser notifications for alerts", () => {
  it("keeps up to 10 browsers per account; a browser moves to the account that turned it on last", async () => {
    for (let i = 1; i <= MAX_BROWSERS; i++) expect(await addSubscription(otherId, browser(i), db)).toBe("ok");
    expect(await addSubscription(otherId, browser(99), db)).toBe("full");
    expect(await addSubscription(otherId, browser(1), db)).toBe("ok");
    expect(await addSubscription(userId, browser(1), db)).toBe("ok");
    expect(await browserCount(userId, db)).toBe(1);
    expect(await browserCount(otherId, db)).toBe(MAX_BROWSERS - 1);
    await removeSubscription(userId, browser(2).endpoint, db); // not this account's: nothing happens
    expect(await browserCount(otherId, db)).toBe(MAX_BROWSERS - 1);
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, otherId));
  });

  it("without Telegram, alerts go to the browser; danger alerts are urgent", async () => {
    const sent: { title: string; url: string; urgency: string }[] = [];
    const push: PushSend = async (_t, message, urgency) => {
      sent.push({ title: message.title, url: message.url, urgency });
      return "sent";
    };
    await enqueueAlerts([draft("p1"), draft("p2", "info")], db);
    expect(await deliverQueued(new Date(), db, undefined, 0, push)).toEqual({ sent: 2, held: 0 });
    expect(sent).toEqual([
      { title: "🔴 Main wallet sent 250 USDT", url: "/en/tx/0xabc?chain=bsc", urgency: "high" },
      { title: "🔴 Main wallet sent 250 USDT", url: "/en/tx/0xabc?chain=bsc", urgency: "normal" },
    ]);
    expect(await statusOf("p1")).toBe("sent");
  });

  it("an ended subscription is forgotten and the alert stays in the history only", async () => {
    const push: PushSend = async () => "gone";
    await enqueueAlerts([draft("g1")], db);
    // Free accounts: one round an hour, so this round is an hour later.
    await deliverQueued(new Date(Date.now() + 61 * 60_000), db, undefined, 0, push);
    expect(await browserCount(userId, db)).toBe(0);
    expect(await statusOf("g1")).toBe("no-channel");
  });

  it("an unreachable push service leaves the alert waiting; no browser and no Telegram: history only", async () => {
    await addSubscription(userId, browser(5), db);
    await enqueueAlerts([draft("f1")], db);
    const later = new Date(Date.now() + 2 * 61 * 60_000);
    await deliverQueued(later, db, undefined, 0, async () => "failed");
    expect(await statusOf("f1")).toBe("queued");
    await removeSubscription(userId, browser(5).endpoint, db);
    await deliverQueued(later, db, undefined, 0, async () => "sent");
    expect(await statusOf("f1")).toBe("no-channel");
  });
});
