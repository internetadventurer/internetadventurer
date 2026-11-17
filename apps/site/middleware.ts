/**
 * Vercel Routing Middleware, two jobs:
 *
 * 1. Every page gets the Content-Security-Policy built from the services this deployment has configured right now
 *    (server/security/csp.ts), plus its stricter report-only successor. vercel.json also sends a fixed baseline policy
 *    that allows every service we could turn on. Browsers enforce every policy they receive, so what applies is the
 *    narrower of the two, this one; and if this middleware ever failed, the baseline would still protect every page.
 * 2. A visitor without a session cookie asking "who am I?" (/api/v1/session) is answered here, so a signed-out page
 *    view never starts a function: the page itself is static, its data comes from CDN-cached public endpoints, and this
 *    was the one call that wasn't. With a session cookie the request goes on to the app as before.
 *
 * Only pages and that one API path run it, so it costs a few milliseconds per page load, not per file.
 */
import { next } from "@vercel/functions";
import { pageHeaders } from "./server/security/csp.js";

export const config = {
  // pages (not the API, tiles, built assets, snapshots, Vercel's own paths, or any file with an extension), and the session check
  matcher: ["/((?!api/|tiles/|assets/|snapshot/|_vercel/|.*\\.[A-Za-z0-9]+$).*)", "/api/v1/session"],
};

/** Better Auth's session cookie (with the __Secure- prefix on https). */
export const hasSession = (cookie: string | null) => /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(cookie ?? "");

/** What /api/v1/session answers a visitor: the same as the app would (server/app.ts), without the database. */
export const visitor = (e: Record<string, string | undefined>) =>
  ({ user: null, offline: null, configured: Boolean(e.FOURSQUARE_CLIENT_ID && e.FOURSQUARE_CLIENT_SECRET) });

export default function middleware(request: Request) {
  if (new URL(request.url).pathname === "/api/v1/session") {
    if (hasSession(request.headers.get("cookie"))) return next();
    return Response.json(visitor(process.env), { headers: { "Cache-Control": "private, no-store", "X-IA-Answered-By": "middleware" } });
  }
  return next({ headers: Object.fromEntries(pageHeaders(process.env).map((h) => [h.key, h.value])) });
}
