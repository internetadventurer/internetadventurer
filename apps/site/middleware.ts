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
 * 3. While the public site is disabled (Admin › Settings › Public site), a visitor without a session cookie gets only the
 *    logo: / serves off.html, and every other page redirects there (307, so nothing is cached once the site is back).
 *    Sign-in (/authentication/…) and shared journal links (/j/…) still work. The switch is read from a CDN-cached public
 *    endpoint and kept here for 15 seconds, so this costs no database query; if it can't be read, the last known
 *    value holds (open on a cold start).
 *
 * Only pages and that one API path run it, so it costs a few milliseconds per page load, not per file.
 */
import { next, rewrite } from "@vercel/functions";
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

/** Pages a visitor may still open while the site is disabled: signing in, and links members shared on purpose. */
export const OPEN_WHEN_DISABLED = /^\/(authentication\/|j\/)/;

let flag: { at: number; disabled: boolean } | undefined;
/** Whether the public site is disabled, from the CDN-cached /api/v1/public/site, remembered for 15 seconds. */
async function siteDisabled(url: URL): Promise<boolean> {
  if (flag && Date.now() - flag.at < 15_000) return flag.disabled;
  try {
    const r = await fetch(new URL("/api/v1/public/site", url), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(1500) });
    flag = { at: Date.now(), disabled: r.ok ? Boolean(((await r.json()) as { disabled?: boolean }).disabled) : (flag?.disabled ?? false) };
  } catch {
    flag = { at: Date.now(), disabled: flag?.disabled ?? false };
  }
  return flag.disabled;
}
/** For tests: forget the remembered switch. */
export const forgetSiteFlag = () => { flag = undefined; };

export default async function middleware(request: Request) {
  const url = new URL(request.url), cookie = request.headers.get("cookie");
  if (url.pathname === "/api/v1/session") {
    if (hasSession(cookie)) return next();
    return Response.json(visitor(process.env), { headers: { "Cache-Control": "private, no-store", "X-IA-Answered-By": "middleware" } });
  }
  const headers = Object.fromEntries(pageHeaders(process.env).map((h) => [h.key, h.value]));
  if (!hasSession(cookie) && !OPEN_WHEN_DISABLED.test(url.pathname) && (await siteDisabled(url))) {
    const off = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "X-IA-Answered-By": "middleware" };
    if (url.pathname === "/") return rewrite(new URL("/off.html", url), { headers: { ...headers, ...off } });
    return new Response(null, { status: 307, headers: { Location: "/", ...off } });
  }
  return next({ headers });
}
