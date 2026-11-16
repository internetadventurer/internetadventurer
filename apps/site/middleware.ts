/**
 * Vercel Routing Middleware: every page gets the Content-Security-Policy built from the services this deployment has
 * configured right now (server/security/csp.ts), plus its stricter report-only successor.
 *
 * vercel.json also sends a fixed baseline policy that allows every service we could turn on. Browsers enforce every
 * policy they receive, so what applies is the narrower of the two, this one; and if this middleware ever failed, the
 * baseline would still protect every page. Only page requests run it (assets, the API and tiles don't), so it costs a
 * few milliseconds per page load, not per file.
 */
import { next } from "@vercel/functions";
import { pageHeaders } from "./server/security/csp.js";

export const config = {
  // pages only: not the API, tiles, built assets, snapshots, Vercel's own paths, or any file with an extension
  matcher: ["/((?!api/|tiles/|assets/|snapshot/|_vercel/|.*\\.[A-Za-z0-9]+$).*)"],
};

export default function middleware(_request: Request) {
  return next({ headers: Object.fromEntries(pageHeaders(process.env).map((h) => [h.key, h.value])) });
}
