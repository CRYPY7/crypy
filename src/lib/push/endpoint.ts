/**
 * Web Push endpoints CRYPY will send to (F-225). A browser's subscription names the address of its vendor's push
 * service; the server POSTs to it, so only these services are accepted (anything else could point the server at any
 * address). Google (Chrome, Edge on Android, Brave, Opera), Mozilla (Firefox), Apple (Safari) and Microsoft (Edge).
 */
const HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/];
const SUFFIXES = [/^[a-z0-9-]+\.notify\.windows\.com$/];

export function isPushEndpoint(value: string): boolean {
  if (value.length > 1_000) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return [...HOSTS, ...SUFFIXES].some((re) => re.test(host));
}

/** base64url without padding (as browsers give p256dh and auth). */
export const BASE64URL = /^[A-Za-z0-9_-]+$/;
