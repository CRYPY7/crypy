import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPushEndpoint } from "@/lib/push/endpoint";
import { parseSubscription } from "@/server/push/store";
import { encryptPayload, sendPush, vapidAuthorization } from "@/server/push/webpush";

const b = (text: string) => Buffer.from(text, "base64url");

/** The receiving browser's side of RFC 8291, to check what CRYPY sends can be read. */
function decrypt(body: Buffer, uaPrivate: Buffer, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const idlen = body.readUInt8(20);
  const asPublic = body.subarray(21, 21 + idlen);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivate);
  const uaPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, info, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const data = body.subarray(21 + idlen);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]);
  expect(plain[plain.length - 1]).toBe(2);
  return plain.subarray(0, -1).toString();
}

describe("web push", () => {
  it("matches RFC 8291's worked example byte for byte", () => {
    const body = encryptPayload(
      {
        p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      Buffer.from("When I grow up, I want to be a watermelon"),
      { asPrivate: b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), salt: b("DGv6ra1nlYgDCS1FRnbzlw") },
    );
    expect(body.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("encrypts so that only the browser's own keys can read it", () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = Buffer.alloc(16, 7);
    const message = JSON.stringify({ title: "Main wallet sent 250 USDT", url: "/en/tools/watchlist" });
    const body = encryptPayload(
      { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
      Buffer.from(message),
    );
    expect(decrypt(body, ua.getPrivateKey(), auth)).toBe(message);
    expect(() => decrypt(body, ua.getPrivateKey(), Buffer.alloc(16, 8))).toThrow();
  });

  it("signs a VAPID token the push service can check", () => {
    const server = createECDH("prime256v1");
    server.generateKeys();
    const keys = {
      publicKey: server.getPublicKey().toString("base64url"),
      privateKey: server.getPrivateKey().toString("base64url"),
      subject: "https://crypy.example",
    };
    const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, 1_800_000_000_000);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(keys.publicKey);
    const [h, c, sig] = jwt!.split(".");
    expect(JSON.parse(b(c!).toString())).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 1_800_000_000 + 12 * 3600,
      sub: "https://crypy.example",
    });
    const pub = b(keys.publicKey);
    const key = createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: pub.subarray(1, 33).toString("base64url"),
        y: pub.subarray(33).toString("base64url"),
      },
      format: "jwk",
    });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, b(sig!))).toBe(true);
  });

  it("accepts only the browsers' own push services", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc:def")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/gAAA")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QGv")).toBe(true);
    expect(isPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(isPushEndpoint("https://localhost/x")).toBe(false);
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const good = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: Buffer.alloc(16).toString("base64url") },
    };
    expect(parseSubscription(good)).toEqual({ endpoint: good.endpoint, ...good.keys });
    expect(parseSubscription({ ...good, endpoint: "https://evil.example/x" })).toBeNull();
    expect(parseSubscription({ ...good, keys: { ...good.keys, auth: "short" } })).toBeNull();
  });

  it("reports an ended subscription as gone and never posts to an unknown address", async () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const server = createECDH("prime256v1");
    server.generateKeys();
    const keys = {
      publicKey: server.getPublicKey().toString("base64url"),
      privateKey: server.getPrivateKey().toString("base64url"),
      subject: "https://crypy.example",
    };
    const target = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dh: ua.getPublicKey().toString("base64url"),
      auth: Buffer.alloc(16, 1).toString("base64url"),
    };
    const seen: RequestInit[] = [];
    const answer = (status: number) =>
      (async (_url: unknown, init?: RequestInit) => {
        seen.push(init!);
        return new Response(null, { status });
      }) as typeof fetch;
    expect(await sendPush(target, { title: "t" }, keys, { urgency: "high" }, answer(201))).toBe("sent");
    expect((seen[0]!.headers as Record<string, string>)["Content-Encoding"]).toBe("aes128gcm");
    expect((seen[0]!.headers as Record<string, string>).Urgency).toBe("high");
    expect(seen[0]!.redirect).toBe("error");
    expect(await sendPush(target, { title: "t" }, keys, {}, answer(410))).toBe("gone");
    expect(await sendPush(target, { title: "t" }, keys, {}, answer(503))).toBe("failed");
    expect(await sendPush({ ...target, endpoint: "https://evil.example/x" }, {}, keys, {}, answer(201))).toBe("gone");
    expect(seen).toHaveLength(3);
  });
});
