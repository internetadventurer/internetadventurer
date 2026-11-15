// Thin fetch layer; TanStack Query handles caching/polling.
export async function get<T = any>(path: string, params?: Record<string, unknown>): Promise<T> {
  const qs = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)])).toString() : "";
  const r = await fetch(path + (qs ? `?${qs}` : ""));
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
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
