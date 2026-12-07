// CRYPY browser notifications (F-225). Registered only when someone turns on alerts in this browser. It shows the
// watchlist alerts CRYPY's server sends (encrypted for this browser) and opens CRYPY's own page when one is clicked.
// It does nothing else: no caching, no network requests.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
  const title = text(data.title, 120) || "CRYPY alert";
  const path = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: text(data.body, 240),
      tag: text(data.tag, 120) || undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { path },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.path;
  const url = new URL(typeof path === "string" ? path : "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.clients.openWindow(url.href));
});
