/**
 * Internet Adventurer's Content-Security-Policy, built from the services that are actually configured.
 *
 * Like a guest list drawn up from the invitations actually sent: a host is allowed only when the feature that needs it
 * is switched on in this deployment's environment (Mapbox only with MAPBOX_PUBLIC_TOKEN, Google sign-in and Drive only with
 * GOOGLE_CLIENT_ID). Map tiles are always served by the site itself (/tiles/), so they need no host; Protomaps' glyph
 * (font) server is always allowed, because whether Protomaps is chosen is an admin setting the edge can't read.
 * Everything else falls back to 'self'.
 *
 * Sent on every page by the Routing Middleware (middleware.ts), from the environment at that moment; Admin › Security
 * shows it. vercel.json carries a fixed baseline, `baseline()` below: the union of every service we could turn on. Browsers
 * enforce both, so the narrower computed policy applies, and the baseline still protects pages if the middleware ever
 * failed. A test keeps vercel.json equal to `baseline()`.
 *
 * Two policies go out together:
 *   enforced     what the site needs today
 *   report-only  the next, stricter step (images limited to the hosts we really use, Trusted Types for scripts); browsers
 *                report what it would block to /api/v1/security/csp, so it can be enforced once the reports are clean
 * The API's own responses get a deny-all policy: JSON never needs to load anything.
 */
import { createHash } from "node:crypto";
import { key } from "../env.js";

/** The one inline script: it applies a pinned theme (Daylight or Night watch) before first paint, so a page never flashes
 * the wrong one. web/index.html carries it byte for byte (a test checks); its hash is the only inline script allowed. */
export const THEME_SCRIPT = 'try{var t=localStorage.getItem("ia-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}';
const THEME_HASH = `'sha256-${createHash("sha256").update(THEME_SCRIPT).digest("base64")}'`;

export type CspEnv = Record<string, string | undefined>;
type Directives = Record<string, string[]>;

const REPORT_PATH = "/api/v1/security/csp";
const SELF = "'self'";
const GLYPHS = "https://protomaps.github.io";   // Protomaps' map fonts

/** Which optional services this environment has, and the hosts each one needs. */
function services(e: CspEnv) {
  const google = Boolean(e.GOOGLE_CLIENT_ID);
  const mapbox = Boolean(key("MAPBOX_PUBLIC_TOKEN", e));
  return { google, mapbox, glyphsHost: GLYPHS };
}

function directives(e: CspEnv, strict: boolean): Directives {
  const s = services(e);
  const GSI = "https://accounts.google.com/gsi/";
  const d: Directives = {
    "default-src": [SELF],
    "script-src": [SELF, THEME_HASH, ...(s.google ? [`${GSI}client`] : [])],
    // inline styles: MapLibre and Solid set element styles at run time
    "style-src": [SELF, "'unsafe-inline'", ...(s.google ? [`${GSI}style`] : [])],
    "img-src": strict
      ? [SELF, "data:", "blob:", "https://*.4sqi.net", "https://commons.wikimedia.org", "https://upload.wikimedia.org"]
      : [SELF, "data:", "blob:", "https:"],
    "font-src": [SELF, "data:"],
    "connect-src": [SELF, "blob:", "https://tiles.openfreemap.org",   // OpenFreeMap: the default map and every map's fallback
      s.glyphsHost,
      ...(s.mapbox ? ["https://api.mapbox.com"] : []),
      ...(s.google ? ["https://www.googleapis.com", GSI] : [])],
    "worker-src": [SELF, "blob:"],   // MapLibre's workers
    "manifest-src": [SELF],
    "frame-src": s.google ? [GSI] : ["'none'"],
    "frame-ancestors": ["'none'"],
    "base-uri": [SELF],
    "form-action": [SELF],
    "object-src": ["'none'"],
    "upgrade-insecure-requests": [],
    "report-uri": [REPORT_PATH],
    "report-to": ["csp"],
  };
  if (strict) d["require-trusted-types-for"] = ["'script'"];
  return d;
}

const render = (d: Directives) => Object.entries(d).map(([k, v]) => (v.length ? `${k} ${v.join(" ")}` : k)).join("; ");

/** The headers every page gets: the policy, its stricter report-only successor, and where reports go. @public (middleware.ts) */
export function pageHeaders(e: CspEnv): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: render(directives(e, false)) },
    { key: "Content-Security-Policy-Report-Only", value: render(directives(e, true)) },
    { key: "Reporting-Endpoints", value: `csp="${REPORT_PATH}"` },
  ];
}

/** API responses (JSON, files, exports) never load anything; vercel.json sends it on /api/ and /tiles/. @public (tests keep vercel.json equal) */
export const API_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** The fixed policy vercel.json sends on every page: every service we could turn on, nothing more. @public (tests keep vercel.json equal) */
export const baseline = () => render(directives({ GOOGLE_CLIENT_ID: "on", MAPBOX_PUBLIC_TOKEN: "on" }, false));

/** A readable summary for Admin › Security: what each optional service adds, and whether it's on. */
export function summary(e: CspEnv) {
  const s = services(e);
  return {
    enforced: render(directives(e, false)),
    report_only: render(directives(e, true)),
    services: [
      { name: "OpenFreeMap (default map, fallback)", on: true, hosts: ["https://tiles.openfreemap.org"] },
      { name: "Self-hosted Protomaps tiles (fonts)", on: true, hosts: ["same origin (/tiles/…)", s.glyphsHost] },
      { name: "Mapbox", on: s.mapbox, hosts: ["https://api.mapbox.com"] },
      { name: "Google sign-in and Drive export", on: s.google, hosts: ["https://accounts.google.com/gsi/", "https://www.googleapis.com"] },
    ],
  };
}
