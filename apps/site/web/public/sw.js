/* Internet Adventurer service worker: an offline shell, instant repeat visits, and offline browsing of your own data.
   - built assets (/assets/*, hashed and immutable): cache first
   - pages: network first, falling back to the cached app shell when offline
   - your data (GET /api/v1/…): network first; the last good answer is kept on this device and used when offline.
     Live and private-to-others things are never kept: admin, sync progress, games, exports, sign-in.
     Signing out clears the data cache (the page deletes "ia-api").
   - never touches exports, auth or analytics */
const VERSION = "ia-v2";
const API = "ia-api";
const NO_KEEP = /^\/api\/v1\/(admin|vercel|sync|public\/games|account\/export|photos)\b|\/export\./;
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.add(new Request("/", { cache: "reload" }))).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== API).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/v1/") && !NO_KEEP.test(url.pathname)) {
    e.respondWith(fetch(req).then((r) => {
      if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) { const copy = r.clone(); caches.open(API).then((c) => c.put(req, copy)); }
      return r;
    }).catch(async () => {
      const hit = await caches.open(API).then((c) => c.match(req));
      if (!hit) return new Response(JSON.stringify({ detail: "You're offline and this isn't saved on this device yet." }), { status: 503, headers: { "Content-Type": "application/json" } });
      const h = new Headers(hit.headers); h.set("X-Offline-Copy", "1");
      return new Response(hit.body, { status: 200, headers: h });
    }));
    return;
  }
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
