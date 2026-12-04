/**
 * Anonymous reader events (server: features/analytics.ts event). Counted per day, never who; nothing is sent under
 * Do Not Track or Global Privacy Control.
 */
const off = () => {
  const nav: any = navigator;
  return nav.doNotTrack === "1" || Boolean(nav.globalPrivacyControl) || typeof nav.sendBeacon !== "function";
};
const once = new Set<string>();

// Events in the same 10 s are batched into one request, sent by the browser even if the reader leaves first:
// fetchLater() where the browser has it, otherwise a minimal stand-in that sends on the timer or when the page is hidden.
type Later = (url: string, init: RequestInit & { activateAfter?: number }) => { readonly activated: boolean };
const later: Later = (globalThis as any).fetchLater?.bind(globalThis) ?? ((url, init) => {
  let timer: ReturnType<typeof setTimeout> | undefined, activated = false;
  const destroy = () => { document.removeEventListener("visibilitychange", now); clearTimeout(timer); };
  function now() {
    // sendBeacon, like the page-view counts: it outlives the page and never holds a navigation open
    if (!init.signal?.aborted) activated = navigator.sendBeacon(url, String(init.body ?? ""));
    destroy();
  }
  if (document.visibilityState === "hidden") queueMicrotask(now);
  else { document.addEventListener("visibilitychange", now); if (typeof init.activateAfter === "number") timer = setTimeout(now, init.activateAfter); }
  init.signal?.addEventListener("abort", destroy);
  return { get activated() { return activated; } };
});
const WINDOW = 10_000, MAX = 50;
const queue: { name: string; path: string; detail?: string }[] = [];
let pending: { readonly activated: boolean } | null = null, ctl: AbortController | null = null;

export function track(name: "story_end" | "map_open" | "map_pan" | "pin_click" | "referral" | "returning" | "client_error", detail?: string, opts?: { once?: string; now?: boolean }) {
  if (off()) return;
  if (opts?.once) { if (once.has(opts.once)) return; once.add(opts.once); }
  // the arrival (where a visit came from, returning or new) is known as the page loads: sent then, not held for the batch
  if (opts?.now) { try { navigator.sendBeacon("/api/v1/public/event", JSON.stringify({ name, path: location.pathname, detail })); } catch { /* never in the way */ } return; }
  if (pending?.activated || queue.length >= MAX) { queue.length = 0; pending = null; ctl = null; }
  queue.push({ name, path: location.pathname, detail });
  ctl?.abort();
  ctl = new AbortController();
  try {
    pending = later("/api/v1/public/event", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ events: queue }), signal: ctl.signal, activateAfter: WINDOW });
  } catch { /* over the browser's quota: never in the way */ }
}

/** A visitor's first page of a visit: where they came from (another site's domain only) and whether this browser was
 * here in the last 30 days. The "seen" mark is a date in this browser only; the server never gets it. */
export function arrival(member: boolean) {
  if (off() || member) return;
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    if (r && r.origin !== location.origin) track("referral", r.origin, { now: true });
  } catch { /* no referrer */ }
  try {
    const seen = Number(localStorage.getItem("ia-seen") ?? 0), now = Date.now();
    if (sessionStorage.getItem("ia-visit")) return;
    sessionStorage.setItem("ia-visit", "1");
    track("returning", seen && now - seen < 30 * 86400_000 ? "yes" : "no", { now: true });
    localStorage.setItem("ia-seen", String(now));
  } catch { /* storage unavailable */ }
}

/** Count errors pages hit in the browser (their type only, once per type per page), so a broken page shows up in
 * Admin › Analytics without anyone reporting it. */
export function watchErrors() {
  const report = (e: unknown) => {
    const kind = e instanceof Error ? e.name : "Error";
    track("client_error", kind, { once: `${location.pathname} ${kind}`, now: true });
  };
  addEventListener("error", (ev) => report((ev as ErrorEvent).error));
  addEventListener("unhandledrejection", (ev) => report((ev as PromiseRejectionEvent).reason));
}
