/**
 * Errors people can act on. Every failed API request answers with a problem object (RFC 9457, application/problem+json):
 *
 *   { title, status, detail, code, hint?, request_id }
 *
 * `detail` names the specific problem ("Foursquare answered 429: rate limited"), `hint` says what to do about it, and
 * `request_id` matches the server log line, so a screenshot is enough to find what happened. Like a doctor's note rather
 * than "you're unwell": what is wrong, and what to do next.
 *
 * describe() turns a thrown error into that shape. Known failures (the database, an upstream service, object storage, a
 * timeout, bad input) get a precise message for everyone. An unexpected error tells members only its kind and reference;
 * administrators also see the raw message, which can name internals.
 */
import { HTTPException } from "hono/http-exception";

export type Problem = { title: string; status: number; detail: string; code: string; hint?: string; request_id?: string };
const TITLE: Record<number, string> = { 400: "Bad request", 401: "Sign-in needed", 403: "Not allowed", 404: "Not found", 409: "Conflict", 413: "Too large",
  415: "Unsupported type", 422: "Invalid input", 429: "Too many requests", 500: "Server error", 502: "Upstream error", 503: "Unavailable", 504: "Timed out" };
const titleOf = (status: number) => TITLE[status] ?? (status >= 500 ? "Server error" : "Request failed");

/** Upstream services by host, to name them in messages. */
const SERVICES: [RegExp, string][] = [[/foursquare\.com$/, "Foursquare"], [/4sqi\.net$/, "Foursquare images"], [/r2\.cloudflarestorage\.com$/, "Cloudflare R2"],
  [/amazonaws\.com$/, "S3"], [/resend\.com$/, "Resend (email)"], [/firecrawl\.dev$/, "Firecrawl"], [/mapbox\.com$/, "Mapbox"], [/wikidata\.org$/, "Wikidata"],
  [/nominatim/, "Nominatim"], [/api\.github\.com$/, "GitHub"], [/api\.vercel\.com$/, "Vercel"], [/neon\.tech$/, "Neon (database)"], [/googleapis\.com$/, "Google"]];
const serviceOf = (host: string) => SERVICES.find(([re]) => re.test(host))?.[1] ?? host;
const PG: Record<string, [number, string]> = {
  "23505": [409, "That already exists"], "23503": [409, "It's still used by something else"], "23502": [422, "A required value is missing"],
  "22P02": [422, "A value has the wrong format"], "22001": [422, "A value is too long"], "40001": [503, "The database was busy with a conflicting change; retry"],
  "57014": [504, "The database query took too long and was stopped"], "53300": [503, "The database has too many connections right now"],
};
/** Strip anything that looks like a credential or a connection string before a message leaves the server. */
export const scrub = (s: string) => s
  .replace(/(postgres(ql)?|mysql|redis):\/\/[^\s'"]+/gi, "$1://…")
  .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, "$1 …")
  .replace(/([?&](key|token|secret|signature|X-Amz-[A-Za-z]+|client_secret|oauth_token)=)[^&\s]+/gi, "$1…")
  .replace(/\b(sk|pk|re|fc|ghp|github_pat)_[A-Za-z0-9_]{12,}/g, "$1_…")
  .slice(0, 400);

/**
 * A specific, safe description of a thrown error.
 * @param admin whether the person asking is an administrator (sees raw messages of unexpected errors)
 */
export function describe(err: unknown, admin = false): Problem {
  const e = err as any, msg = String(e?.message ?? e ?? ""), name = String(e?.name ?? "Error");
  if (err instanceof HTTPException) return { title: titleOf(err.status), status: err.status, detail: err.message || titleOf(err.status), code: `http_${err.status}` };
  if (typeof e?.status === "number" && e.status >= 400 && e.status < 500)   // our own errors with a status (validation, conflicts)
    return { title: titleOf(e.status), status: e.status, detail: msg, code: e.code ?? `http_${e.status}`, ...(e.hint ? { hint: e.hint } : {}) };
  if (name === "SyntaxError" && /JSON/.test(msg)) return { title: "Bad request", status: 400, detail: "The request body isn't valid JSON.", code: "bad_json" };
  if (name === "TimeoutError" || name === "AbortError" || /timed? ?out|ETIMEDOUT|UND_ERR_.*TIMEOUT/i.test(msg)) {
    const host = msg.match(/https?:\/\/([^/\s]+)/)?.[1];
    return { title: "Timed out", status: 504, code: "timeout", detail: host ? `${serviceOf(host)} didn't answer in time.` : "An outside service didn't answer in time.",
      hint: "It is usually brief; try again in a minute." };
  }
  const pg = typeof e?.code === "string" ? PG[e.code] : undefined;
  if (pg) return { title: titleOf(pg[0]), status: pg[0], code: `db_${e.code}`, detail: `${pg[1]}${e.constraint ? ` (${e.constraint})` : e.column ? ` (${e.column})` : ""}.` };
  // storage.ts: "storage put backups/… failed: 403 <xml>"
  let m = msg.match(/^storage (\w+) (\S*) failed: (\d{3})/);
  if (m) {
    const s = Number(m[3]), what = s === 403 ? "refused the keys" : s === 404 ? "has no such bucket" : s === 429 ? "is rate limiting us" : `answered ${s}`;
    return { title: "Storage error", status: 502, code: `storage_${s}`, detail: `Object storage ${what} (${m[1]} ${m[2]}).`,
      hint: s === 403 ? "Check the bucket's keys in the environment and that the token covers this bucket." : s === 404 ? "Check the bucket name in Admin › Backups › Storage." : undefined };
  }
  // fetch failures: "fetch failed" with a cause carrying the host, or our "<Service> <status>" errors
  const host = String(e?.cause?.hostname ?? e?.cause?.host ?? msg.match(/https?:\/\/([^/\s]+)/)?.[1] ?? "");
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|socket hang up/i.test(`${msg} ${e?.cause?.code ?? ""}`))
    return { title: "Upstream error", status: 502, code: `network_${String(e?.cause?.code ?? "error").toLowerCase()}`,
      detail: `Couldn't reach ${host ? serviceOf(host) : "an outside service"}${e?.cause?.code ? ` (${e.cause.code})` : ""}.`, hint: "Usually temporary; try again shortly." };
  if ((m = msg.match(/^(Foursquare|Resend|Firecrawl|Mapbox|GitHub|Vercel|Wikidata|Nominatim)\b[^\d]*(\d{3})/i))) {
    const s = Number(m[2]);
    return { title: "Upstream error", status: s === 429 ? 429 : 502, code: `${m[1].toLowerCase()}_${s}`,
      detail: `${m[1]} answered ${s}${s === 401 || s === 403 ? ": it didn't accept our credentials" : s === 429 ? ": rate limited" : s >= 500 ? ": it's having trouble" : ""}.`,
      hint: s === 429 ? "Wait a few minutes; the limit resets on its own." : s === 401 || s === 403 ? "Check that service's key in the environment." : undefined };
  }
  return { title: "Server error", status: 500, code: `unexpected_${name.replace(/\W/g, "").toLowerCase() || "error"}`,
    detail: admin ? `${name}: ${scrub(msg) || "(no message)"}` : `Something unexpected failed on our side (${name}).`,
    hint: admin ? "The server log has the stack trace under this reference." : "It's been logged; quote the reference if it keeps happening." };
}

/** The response for a problem. */
export function problem(c: any, p: Problem, headers: Record<string, string> = {}) {
  const body = { ...p, request_id: c.get?.("requestId") ?? p.request_id };
  return new Response(JSON.stringify(body), { status: p.status, headers: { "Content-Type": "application/problem+json", ...headers } });
}
