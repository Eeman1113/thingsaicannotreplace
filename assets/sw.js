// Service worker. The cache name carries the build id (sw.js?v=<build>), so every deploy gets a
// fresh cache and the old one is deleted on activate.
//  - pages and every un-hashed file (atlases, data, audio): network first, revalidated with the
//    server (cheap 304s), falling back to the cache only when offline. A deploy is never hidden
//    behind a stale copy.
//  - content-hashed bundles in /assets/: cache first (their name changes whenever they do).
const V = new URL(self.location.href).searchParams.get("v") || "0";
const C = "taicr-" + V;
const HASHED = /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|png|svg)$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("taicr-") && k !== C).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
));

const keep = (r) => r && r.ok && r.status === 200 && r.type === "basic";

async function networkFirst(req, c) {
  try {
    const r = await fetch(req, { cache: "no-cache" });
    if (keep(r)) c.put(req, r.clone()).catch(() => {});
    return r;
  } catch (err) {
    const hit = (await c.match(req)) || (req.mode === "navigate" ? (await c.match("./")) || (await c.match("index.html")) : null);
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(req, c) {
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (keep(r)) c.put(req, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || u.pathname.endsWith("/sw.js")) return;
  e.respondWith(caches.open(C).then((c) => (HASHED.test(u.pathname) ? cacheFirst(req, c) : networkFirst(req, c))));
});
