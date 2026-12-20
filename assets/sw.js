// Cache-first for static assets so the world loads instantly on return visits and works offline.
const C = "taicr-v1";
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const html = e.request.mode === "navigate";
  e.respondWith(
    caches.open(C).then(async (c) => {
      if (html) {
        try { const r = await fetch(e.request); c.put(e.request, r.clone()); return r; } catch { return (await c.match(e.request)) || Response.error(); }
      }
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    })
  );
});
