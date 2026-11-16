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

export async function get<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
  const qs = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)])).toString() : "";
  const isPublic = PUBLIC.test(path);
  if (isPublic && preferSnapshot) { const s = await fromSnapshot<T>(path, params); if (s) return s; }
  let r: Response;
  try { r = await fetch(path + (qs ? `?${qs}` : "")); }
  catch (e) { if (isPublic) { const s = await fromSnapshot<T>(path, params); if (s) return s; } throw e; }
  if (!r.ok) {
    if (isPublic && r.status >= 500) { const s = await fromSnapshot<T>(path, params); if (s) return s; }
    throw new Error(`${r.status} ${await r.text()}`);
  }
  note(r);
  return r.json();
}
export async function post<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
}
export async function put<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
}
/** A readable message from a failed request ("409 {"detail":"…"}" → "…"). */
export const errText = (e: unknown) => String((e as any)?.message ?? "").replace(/^\d+ /, "").replace(/^\{"detail":"|"\}$/g, "");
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
