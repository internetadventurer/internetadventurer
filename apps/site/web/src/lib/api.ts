import { createSignal } from "solid-js";
// Thin fetch layer; TanStack Query handles caching/polling.

/** Public data has a copy made at deploy time (/snapshot/…): used when the API can't answer, and first in minimal mode. */
const PUBLIC = /^\/api\/v1\/(public\/(home|numbers|archive\/community\.json)|community(\/|$))/;
function snapshotFile(path: string, params: Record<string, unknown> = {}) {
  const q = Object.entries(params).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [k, String(v)] as const)
    .sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
  return `/snapshot${path}${q ? `__${q.replace(/[^A-Za-z0-9=&_.-]/g, "_")}` : ""}.json`;
}
let preferSnapshot = false;
/** Server-side offline mode: when the database is down the server answers reads from its durable cache (saved at). */
const [savedAt, setSavedAt] = createSignal<string | null>(null);
export const serverOffline = savedAt;
const note = (r: Response) => setSavedAt(r.headers.get("X-IA-Offline"));
/** Minimal mode (from /api/v1/public/config): public pages read the snapshot first. */
export const setPreferSnapshot = (on: boolean) => { preferSnapshot = on; };
async function fromSnapshot<T>(path: string, params?: Record<string, unknown>): Promise<T | null> {
  try { const r = await fetch(snapshotFile(path, params)); return r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null; } catch { return null; }
}

/**
 * A failed request, with what the server said: the specific problem (detail), what to do (hint), the status, a short
 * code and the reference that matches the server log. Its message is already readable, so `String(e)` is never "error".
 */
class ApiError extends Error {
  status!: number; detail!: string; code!: string | null; hint!: string | null; requestId!: string | null; path!: string;
  constructor(status: number, detail: string, code: string | null = null, hint: string | null = null, requestId: string | null = null, path = "") {
    super(detail);
    this.name = "ApiError";
    Object.assign(this, { status, detail, code, hint, requestId, path });
  }
}
const VERCEL: Record<string, string> = {
  FUNCTION_INVOCATION_TIMEOUT: "The server took too long to answer and was stopped (the work may still have finished)",
  FUNCTION_INVOCATION_FAILED: "The server crashed while answering", FUNCTION_PAYLOAD_TOO_LARGE: "The answer was too large to send",
  FUNCTION_THROTTLED: "Too many requests are running at once", DEPLOYMENT_NOT_FOUND: "This version of the site isn't deployed any more; reload",
  EDGE_FUNCTION_INVOCATION_TIMEOUT: "The server took too long to answer", NOT_FOUND: "That address doesn't exist",
};
/** Turn a failed response into an ApiError, whatever answered: our API (problem JSON), Vercel's edge, or a proxy. */
async function failure(r: Response, path: string): Promise<ApiError> {
  const text = await r.text().catch(() => ""), ref = r.headers.get("x-request-id") ?? r.headers.get("x-vercel-id");
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* not JSON */ }
  if (j && (j.detail || j.message || j.error)) {
    const detail = typeof j.detail === "string" ? j.detail : Array.isArray(j.detail) ? j.detail.map((d: any) => d.msg ?? String(d)).join("; ")
      : String(j.message ?? j.error?.message ?? j.error);
    return new ApiError(r.status, detail, j.code ?? null, j.hint ?? null, j.request_id ?? ref, path);
  }
  const vercel = r.headers.get("x-vercel-error");
  if (vercel) return new ApiError(r.status, VERCEL[vercel] ?? `The hosting platform refused the request (${vercel})`, vercel.toLowerCase(), null, ref, path);
  const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  const fallback = r.status === 502 || r.status === 504 ? "The server didn't answer in time" : r.status === 503 ? "The server is temporarily unavailable"
    : r.status === 429 ? "Too many requests; wait a moment" : r.status === 401 ? "You're signed out; sign in again" : r.status === 403 ? "You don't have access to that"
    : r.status === 404 ? "That doesn't exist (any more)" : `The request failed (${r.statusText || "no reason given"})`;
  return new ApiError(r.status, plain && plain.length < 120 ? `${fallback}: ${plain}` : fallback, null, null, ref, path);
}
/** A network failure (no answer at all) as an ApiError with status 0. */
const unreachable = (e: unknown, path: string) => new ApiError(0, navigator.onLine === false ? "You're offline: no network connection"
  : `Couldn't reach the server (${String((e as any)?.message ?? e)})`, "network", "Check your connection, then try again.", null, path);

export async function get<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
  const qs = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)])).toString() : "";
  const isPublic = PUBLIC.test(path);
  if (isPublic && preferSnapshot) { const s = await fromSnapshot<T>(path, params); if (s) return s; }
  let r: Response;
  try { r = await fetch(path + (qs ? `?${qs}` : "")); }
  catch (e) { if (isPublic) { const s = await fromSnapshot<T>(path, params); if (s) return s; } throw unreachable(e, path); }
  if (!r.ok) {
    if (isPublic && r.status >= 500) { const s = await fromSnapshot<T>(path, params); if (s) return s; }
    throw await failure(r, path);
  }
  note(r);
  return r.json();
}
async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body !== undefined || method === "PUT" ? JSON.stringify(body ?? {}) : undefined }); }
  catch (e) { throw unreachable(e, path); }
  if (!r.ok) throw await failure(r, path);
  return r.status === 204 ? (undefined as T) : r.json();
}
export const post = <T = any>(path: string, body?: unknown) => send<T>("POST", path, body);
export const put = <T = any>(path: string, body?: unknown) => send<T>("PUT", path, body);
/**
 * The specific, readable problem behind any error: the server's detail and hint, then the status, code and reference
 * ("Object storage refused the keys (put backups/…). Check the bucket's keys… · HTTP 502 storage_403 · ref 3f2a…").
 */
export function errText(e: unknown, opts: { ref?: boolean } = {}): string {
  if (e instanceof ApiError) {
    const meta = [e.status ? `HTTP ${e.status}` : null, e.code && !/^http_\d+$/.test(e.code) ? e.code : null, opts.ref !== false && e.requestId ? `ref ${e.requestId.slice(0, 12)}` : null].filter(Boolean);
    return `${e.detail.replace(/\.?$/, ".")}${e.hint ? ` ${e.hint}` : ""}${meta.length ? ` (${meta.join(" · ")})` : ""}`;
  }
  const m = String((e as any)?.message ?? e ?? "").trim();
  // older style: "409 {"detail":"…"}"
  const old = m.match(/^(\d{3}) (\{.*\})$/s);
  if (old) { try { const j = JSON.parse(old[2]); if (j.detail) return `${j.detail} (HTTP ${old[1]})`; } catch { /* fall through */ } }
  return m || "An unknown error (no message) — reload the page and try again.";
}
export const qs = (params: Record<string, unknown>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();

/** Expand the compact "places-v1" geo payload (arrays + string tables) into the GeoJSON the maps take. */
function expandGeo(d: any): any {
  if (d?.format !== "places-v1") return d;
  return { type: "FeatureCollection", features: d.rows.map((r: any[]) => ({ type: "Feature",
    geometry: { type: "Point", coordinates: [r[0] / 1e5, r[1] / 1e5] },
    properties: { id: r[6], name: r[7], n: r[2], private: r[3], category: d.categories[r[4]] ?? "", city: d.cities[r[5]] ?? "" } })) };
}

/** GET a geo endpoint and expand it to GeoJSON. */
export const getGeo = async (path: string, params?: Record<string, unknown>) => expandGeo(await get(path, params));
