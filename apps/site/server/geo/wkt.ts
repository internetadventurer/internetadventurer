/**
 * @purpose Read a WKT point ("Point(lng lat)") from Wikidata's SPARQL answers.
 * @why Wikidata's v1 service (Blazegraph) writes "Point(…)", v2 (QLever) writes "POINT(…)", and either may put a
 *      coordinate system IRI in front. One reader for every loader, so a change of service never drops coordinates.
 */
export function wktPoint(wkt: string | null | undefined): { lat: number; lng: number } | null {
  const m = /point\s*\(\s*([-+\d.eE]+)\s+([-+\d.eE]+)\s*\)/i.exec(wkt ?? "");
  if (!m) return null;
  const lng = Number(m[1]), lat = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}
