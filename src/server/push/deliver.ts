import "server-only";
import type { PushMessage } from "@/lib/alerts/format";
import type { Db } from "@/server/db/client";
import { forgetSubscriptions, noteSent, pushKeys, subscriptionsOf } from "./store";
import { type PushOutcome, type PushTarget, sendPush } from "./webpush";

export type PushSend = (target: PushTarget, message: PushMessage, urgency: "normal" | "high") => Promise<PushOutcome>;

/** The real sender (null when browser notifications aren't set up on this server). */
export function defaultPushSend(): PushSend | null {
  const keys = pushKeys();
  return keys ? (target, message, urgency) => sendPush(target, message, keys, { urgency }) : null;
}

/**
 * Sends the messages to every browser the person turned on. "sent": at least one browser accepted them; "none": no
 * browser (or every one has ended its subscription, which is then forgotten); "failed": the push services couldn't
 * be reached, try again later.
 */
export async function pushToUser(
  userId: string,
  messages: { message: PushMessage; urgency: "normal" | "high" }[],
  db: Db,
  now: Date,
  send: PushSend | null,
): Promise<"sent" | "none" | "failed"> {
  if (!send || messages.length === 0) return "none";
  const subs = await subscriptionsOf(userId, db);
  if (subs.length === 0) return "none";
  const gone: string[] = [];
  const reached: string[] = [];
  for (const sub of subs) {
    let ok = false;
    for (const { message, urgency } of messages) {
      const outcome = await send(sub, message, urgency);
      if (outcome === "gone") {
        gone.push(sub.id);
        ok = false;
        break;
      }
      if (outcome === "sent") ok = true;
    }
    if (ok) reached.push(sub.id);
  }
  await forgetSubscriptions(gone, db);
  await noteSent(reached, now, db);
  if (reached.length > 0) return "sent";
  return gone.length === subs.length ? "none" : "failed";
}
