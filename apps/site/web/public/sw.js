/* Internet Adventurer service worker: an offline shell and instant repeat visits.
   - built assets (/assets/*, hashed and immutable): cache first
   - pages: network first, falling back to the cached app shell when offline
   - never touches the API, exports, auth or analytics */
const VERSION = "ia-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.add(new Request("/", { cache: "reload" }))).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/(api|_vercel|authentication)\b|\/export\./.test(url.pathname)) return;
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(req)) ?? fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((r) => { if (r.ok) caches.open(VERSION).then((c) => c.put("/", r.clone())); return r; })
      .catch(async () => (await caches.match("/")) ?? Response.error()));
  }
});
