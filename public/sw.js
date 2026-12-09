const CACHE = "ale-crm-board-v2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("ale-crm") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "clear-cache") return;
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("ale-crm")).map((key) => caches.delete(key))))
      .then(() => {
        if (event.source) event.source.postMessage({ type: "cache-cleared" });
      }),
  );
});

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "Iquigai CRM", {
      body: data.body || "",
      icon: "/crm/icon-192.png",
      data: { url: data.url || "/crm/today" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/crm/today", self.location.origin).href;
  event.waitUntil(self.clients.openWindow(url));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/crm")) return;
  if (url.pathname.startsWith("/crm/login") || url.pathname.startsWith("/crm/api")) return;

  if (url.pathname.startsWith("/crm/_next/static") || url.pathname.endsWith(".png") || url.pathname.endsWith("manifest.webmanifest")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.mode !== "navigate") return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && !isLogin(response)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request)) || (await caches.match("/crm/today")) || (await caches.match("/crm")) || Response.error()),
  );
});

function isLogin(response) {
  try {
    return new URL(response.url).pathname.startsWith("/crm/login");
  } catch {
    return false;
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}
