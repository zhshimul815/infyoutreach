/* infyOutreach service worker: cache-first for static assets, network-first for pages. */
const CACHE = "infyoutreach-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["/", "/logo.svg"])));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.url.includes("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
        return res;
      })),
    );
  }
});
self.addEventListener("push", (event) => {
  let data = { title: "infyOutreach", body: "You have a new notification" };
  try {
    data = { ...data, ...event.data.json() };
  } catch { /* plain text push */ }
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/logo.svg" }));
});
