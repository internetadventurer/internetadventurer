/**
 * Outlines for place pages: simplify a boundary from an open source for the map, and test whether a point lies inside
 * it (what's in a neighbourhood). Plain GeoJSON Polygon and MultiPolygon, longitude first.
 */
type Ring = number[][];
type Geometry = { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] };
export type Box = { w: number; s: number; e: number; n: number };

const MAX_POINTS = 1500;
const round = (x: number) => Math.round(x * 1e5) / 1e5;   // about a metre

/** A polygon small enough for a page: coordinates rounded to ~1 m and long rings thinned evenly; null when not a polygon. */
export function simplify(g: any): { geometry: Geometry; box: Box; points: number } | null {
  const polys: Ring[][] | null = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : null;
  if (!polys?.length) return null;
  const total = polys.reduce((a, p) => a + p.reduce((b, r) => b + (r?.length ?? 0), 0), 0);
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const thin = (r: Ring): Ring | null => {
    if (!Array.isArray(r) || r.length < 4) return null;
    const out = r.filter((_, i) => i % step === 0 || i === r.length - 1).map(([x, y]) => [round(x), round(y)]);
    if (out.length < 4) return null;
    const [a, b] = [out[0], out[out.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) out.push([...a]);
    return out;
  };
  const kept = polys.map((p) => p.map(thin).filter((r): r is Ring => Boolean(r))).filter((p) => p.length);
  if (!kept.length) return null;
  const box = { w: Infinity, s: Infinity, e: -Infinity, n: -Infinity };
  let points = 0;
  for (const p of kept) for (const r of p) for (const [x, y] of r) { box.w = Math.min(box.w, x); box.e = Math.max(box.e, x); box.s = Math.min(box.s, y); box.n = Math.max(box.n, y); points++; }
  const geometry: Geometry = kept.length === 1 ? { type: "Polygon", coordinates: kept[0] } : { type: "MultiPolygon", coordinates: kept };
  return { geometry, box, points };
}

/** Even-odd test against one ring. */
function inRing(r: Ring, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether a point is inside a Polygon or MultiPolygon (holes respected). */
export function contains(g: Geometry | null | undefined, lng: number, lat: number) {
  if (!g) return false;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return polys.some((p) => p.length > 0 && inRing(p[0], lng, lat) && !p.slice(1).some((hole) => inRing(hole, lng, lat)));
}

