import "server-only";
import { type KeyObject, createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { isPushEndpoint } from "@/lib/push/endpoint";

/**
 * Web Push sending (F-225) with Node's own crypto, no extra package:
 * - the message is encrypted for the browser (RFC 8291, aes128gcm), so the push service only carries ciphertext;
 * - the request is signed with CRYPY's VAPID key (RFC 8292), so the service knows who sends it.
 */
export interface PushTarget {
  endpoint: string;
  /** The browser's P-256 public key (65 bytes, base64url). */
  p256dh: string;
  /** The browser's auth secret (16 bytes, base64url). */
  auth: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export type PushOutcome = "sent" | "gone" | "failed";

const b64u = (buf: Buffer) => buf.toString("base64url");
const fromB64u = (text: string) => Buffer.from(text, "base64url");

/** Record size field (the whole message is one record). */
const RS = 4096;

/** RFC 8291 §3: the aes128gcm body for one message. `asKeys` and `salt` only for tests (fixed values). */
export function encryptPayload(
  target: Pick<PushTarget, "p256dh" | "auth">,
  payload: Buffer,
  fixed?: { asPrivate: Buffer; salt: Buffer },
): Buffer {
  const uaPublic = fromB64u(target.p256dh);
  const authSecret = fromB64u(target.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error("bad subscription keys");
  const ecdh = createECDH("prime256v1");
  if (fixed) ecdh.setPrivateKey(fixed.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const salt = fixed?.salt ?? randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // 0x02: the last (only) record, no padding.
  const body = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RS, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

function vapidKey(keys: VapidKeys): KeyObject {
  const pub = fromB64u(keys.publicKey);
  const raw = fromB64u(keys.privateKey);
  if (pub.length !== 65 || pub[0] !== 4 || raw.length === 0 || raw.length > 32) throw new Error("bad VAPID keys");
  const d = Buffer.concat([Buffer.alloc(32 - raw.length), raw]);
  return createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) },
    format: "jwk",
  });
}

/** RFC 8292: `vapid t=<JWT>, k=<public key>` for one push service origin, valid 12 hours. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, nowMs = Date.now()): string {
  const header = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(
    Buffer.from(
      JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: keys.subject }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key: vapidKey(keys), dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${b64u(signature)}, k=${keys.publicKey}`;
}

/**
 * Sends one notification. "gone": the browser ended the subscription (404/410), so it should be deleted; "failed":
 * try again later. Never follows redirects; a 10-second limit.
 */
export async function sendPush(
  target: PushTarget,
  message: object,
  keys: VapidKeys,
  options: { urgency?: "normal" | "high"; ttlSeconds?: number } = {},
  fetcher: typeof fetch = fetch,
): Promise<PushOutcome> {
  if (!isPushEndpoint(target.endpoint)) return "gone";
  let body: Buffer;
  try {
    body = encryptPayload(target, Buffer.from(JSON.stringify(message)));
  } catch {
    return "gone";
  }
  try {
    const response = await fetcher(target.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: vapidAuthorization(target.endpoint, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(options.ttlSeconds ?? 24 * 3600),
        Urgency: options.urgency ?? "normal",
      },
      body: new Uint8Array(body),
    });
    if (response.status === 404 || response.status === 410) return "gone";
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
