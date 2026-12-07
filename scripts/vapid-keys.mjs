// Makes the key pair for browser notifications (Web Push, VAPID). Run once: node scripts/vapid-keys.mjs
// Put both lines in the server's .env. Keep the private key secret; changing the pair ends every browser's subscription.
import { createECDH } from "node:crypto";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString("base64url")}`);
// The private key is 32 bytes; Node may drop leading zero bytes, so pad it back.
const d = ecdh.getPrivateKey();
console.log(`VAPID_PRIVATE_KEY=${Buffer.concat([Buffer.alloc(32 - d.length), d]).toString("base64url")}`);
