/**
 * Anonymous reader events (server: features/analytics.ts event). Counted per day, never who; nothing is sent under
 * Do Not Track or Global Privacy Control, or where the browser can't send a beacon.
 */
const off = () => {
  const nav: any = navigator;
  return nav.doNotTrack === "1" || Boolean(nav.globalPrivacyControl) || typeof nav.sendBeacon !== "function";
};
const once = new Set<string>();

export function track(name: "story_end" | "map_open" | "map_pan" | "pin_click" | "referral" | "returning", detail?: string, opts?: { once?: string }) {
  if (off()) return;
  if (opts?.once) { if (once.has(opts.once)) return; once.add(opts.once); }
  try { navigator.sendBeacon("/api/v1/public/event", JSON.stringify({ name, path: location.pathname, detail })); } catch { /* never in the way */ }
}

/** A visitor's first page of a visit: where they came from (another site's domain only) and whether this browser was
 * here in the last 30 days. The "seen" mark is a date in this browser only; the server never gets it. */
export function arrival(member: boolean) {
  if (off() || member) return;
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    if (r && r.origin !== location.origin) track("referral", r.origin);
  } catch { /* no referrer */ }
  try {
    const seen = Number(localStorage.getItem("ia-seen") ?? 0), now = Date.now();
    if (sessionStorage.getItem("ia-visit")) return;
    sessionStorage.setItem("ia-visit", "1");
    track("returning", seen && now - seen < 30 * 86400_000 ? "yes" : "no");
    localStorage.setItem("ia-seen", String(now));
  } catch { /* storage unavailable */ }
}
