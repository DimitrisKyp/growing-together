// The service worker: a script the browser keeps, which runs even when no page of the app is open.
// It stores one static page and nothing else. A saved copy of a real page could show a secret event to the wrong person
// later, even after signing out.
const CACHE = "offline-v1";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", event => {
  // "reload" skips the browser's own cache, which might have an old copy.
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(new Request(OFFLINE_PAGE, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      // Starts loading a page while this script is still waking up, so the app isn't slower because of it.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", event => {
  // Only opening a page. Everything else goes to the network as if this script weren't here.
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      try {
        return (await event.preloadResponse) ?? (await fetch(event.request));
      } catch {
        return (await caches.match(OFFLINE_PAGE)) ?? Response.error();
      }
    })(),
  );
});

self.addEventListener("push", event => {
  // Written by src/lib/push.ts and encrypted for this device only.
  const { title, body, path } = event.data.json();
  // Browsers require a visible notification for every message.
  event.waitUntil(
    self.registration.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", data: { path } }),
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data.path, self.location.origin);
  // Never to another site.
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      await open.navigate(url.href);
    })(),
  );
});
