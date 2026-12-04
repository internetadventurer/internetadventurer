import { render } from "@solidjs/web";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { RouterProvider } from "@tanstack/solid-router";
import { router } from "./router";
import { injectSpeedInsights } from "@vercel/speed-insights";
import "./index.css";
import { watchCode } from "./lib/highlight-watch";
import { watchErrors } from "./lib/track";

watchErrors();

// After a deploy, a tab opened earlier may ask for a page chunk that no longer exists: reload once to pick up the new build.
addEventListener("vite:preloadError", (e) => {
  try {
    if (sessionStorage.getItem("ia-reloaded") === "1") return;
    sessionStorage.setItem("ia-reloaded", "1");
  } catch { /* storage unavailable: still reload */ }
  e.preventDefault();
  location.reload();
});
addEventListener("load", () => setTimeout(() => { try { sessionStorage.removeItem("ia-reloaded"); } catch {} }, 10_000), { once: true });

// The theme follows the device unless the visitor pinned Daylight or Night watch (lib/theme.ts; applied before first paint by
// the hashed script in index.html). The old "theme" key, from when the switch lasted one visit, is cleared once.
try { localStorage.removeItem("theme"); } catch {}

// Synced data only changes when data_version moves (Layout invalidates then), so views can stay fresh for long.
// a prerendered page (deploy-time HTML) gives way to the live app as soon as it starts
document.querySelector("#root > .prerender")?.remove();
const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 10 * 60_000, gcTime: 30 * 60_000, refetchOnWindowFocus: false, retry: 1 } } });
render(() => (
  <QueryClientProvider client={qc}>
    <RouterProvider router={router} />
  </QueryClientProvider>
), document.getElementById("root")!);

// Code blocks from Markdown anywhere on the site get the site's highlighting (lib/highlight.ts loads on the first one).
watchCode();

// Every link that leaves the site opens in a new window (covers links rendered from data, popups and markdown too).
document.addEventListener("click", (e) => {
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || a.target || a.hasAttribute("download") || e.defaultPrevented) return;
  try { if (new URL(a.href, location.href).origin === location.origin) return; } catch { return; }
  if (!/^https?:/.test(a.href)) return;
  a.target = "_blank"; a.rel = "noopener noreferrer";
}, true);

// Vercel Speed Insights (Core Web Vitals, no cookies). Grouped by route pattern, never by full URL with query.
let metricsOff = false;
try { metricsOff = navigator.doNotTrack === "1" || (navigator as any).globalPrivacyControl === true; } catch {}  // honor browser privacy signals
if (import.meta.env.PROD && !metricsOff) {
  const si = injectSpeedInsights({
    framework: "solid",
    beforeSend: (e) => ({ ...e, url: e.url.split("?")[0].split("#")[0] }),
  });
  const setRoute = () => si?.setRoute(router.state.matches.at(-1)?.routeId ?? location.pathname);
  router.subscribe("onResolved", setRoute);
  setRoute();
}

// Installable app: an offline shell and instant repeat visits (production only; the worker never caches the API).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); }, { once: true });
}
