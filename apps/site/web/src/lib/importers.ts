/**
 * Location file parsers: every shape Google Timeline has exported (Takeout Records.json, the Android Timeline.json
 * export, the iPhone's location-history.json, Timeline Edits.json, and the older monthly Semantic Location History),
 * GPX, KML, GeoJSON, CSV and Arc. Detection reads the first bytes, never the file name alone. Pure functions with no DOM, so they run in a worker and in
 * tests. Every parser returns points as [t (seconds), lat, lng, accuracy m, altitude m, speed m/s].
 */
export type P = [number, number, number, number | null, number | null, number | null];
export type Kind = "google_records" | "google_timeline" | "google_ios" | "google_edits" | "google_semantic" | "gpx" | "kml" | "geojson" | "csv" | "arc";
export const KIND_LABEL: Record<Kind, string> = {
  google_records: "Google Takeout (Records.json)", google_timeline: "Google Timeline from your phone (Timeline.json)",
  google_ios: "Google Timeline from an iPhone (location-history.json)", google_edits: "Google Timeline Edits (Timeline Edits.json)",
  google_semantic: "Google Semantic Location History", gpx: "GPX", kml: "KML", geojson: "GeoJSON", csv: "CSV", arc: "Arc",
};

const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
/** Seconds since 1970 from seconds, milliseconds or an ISO date. */
export function toSec(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : /^-?\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : null;
  if (n != null) return Math.round(n > 1e11 ? n / 1000 : n);
  const ms = Date.parse(String(v));
  return Number.isFinite(ms) ? Math.round(ms / 1000) : null;
}
const e7 = (v: unknown) => { const n = num(v); return n == null ? null : n / 1e7; };
const pt = (t: number | null, lat: number | null, lng: number | null, acc: unknown = null, alt: unknown = null, speed: unknown = null): P | null =>
  t == null || lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180 ? null : [t, lat, lng, num(acc), num(alt), num(speed)];
/** "48.1351253°, 11.5819806°" or "geo:48.13,11.58" */
const latLngText = (s: unknown) => { const m = String(s ?? "").match(/(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)°?/); return m ? [Number(m[1]), Number(m[2])] as const : null; };
const keep = (xs: (P | null)[]) => xs.filter((x): x is P => x != null);

/** What kind of file this is, from its name and first bytes. */
export function detect(name: string, text: string): Kind | null {
  const head = text.slice(0, 4000).trimStart(), ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "gpx" || head.includes("<gpx")) return "gpx";
  if (ext === "kml" || head.includes("<kml")) return "kml";
  if (ext === "csv" || (!head.startsWith("{") && !head.startsWith("[") && !head.startsWith("<") && /lat/i.test(head.split("\n")[0]))) return "csv";
  if (head.includes('"semanticSegments"') || head.includes('"rawSignals"')) return "google_timeline";
  if (head.includes('"timelineEdits"')) return "google_edits";
  if (head.startsWith("[") && head.includes('"startTime"') && (head.includes('"geo:') || head.includes('"visit"') || head.includes('"activity"') || head.includes('"timelinePath"'))) return "google_ios";
  if (head.includes('"timelineObjects"')) return "google_semantic";
  if (head.includes('"locations"') && head.includes("latitudeE7")) return "google_records";
  if (head.includes('"timelineItems"') || (head.startsWith("[") && head.includes('"samples"'))) return "arc";
  if (ext === "geojson" || head.includes('"FeatureCollection"') || head.includes('"Feature"')) return "geojson";
  if (head.includes('"locations"')) return "google_records";
  return null;
}

export function parse(kind: Kind, text: string): P[] {
  switch (kind) {
    case "google_records": {
      const j = JSON.parse(text);
      return keep((j.locations ?? []).map((l: any) => pt(toSec(l.timestamp ?? l.timestampMs), e7(l.latitudeE7), e7(l.longitudeE7), l.accuracy, l.altitude, l.velocity)));
    }
    case "google_timeline": {
      const j = JSON.parse(text), out: (P | null)[] = [];
      for (const s of j.semanticSegments ?? []) {
        for (const p of s.timelinePath ?? []) { const ll = latLngText(p.point); if (ll) out.push(pt(toSec(p.time), ll[0], ll[1])); }
        const pl = s.visit?.topCandidate?.placeLocation;
        const v = latLngText(typeof pl === "string" ? pl : pl?.latLng);
        if (v) { out.push(pt(toSec(s.startTime), v[0], v[1])); out.push(pt(toSec(s.endTime), v[0], v[1])); }
        const a = latLngText(s.activity?.start?.latLng), b = latLngText(s.activity?.end?.latLng);
        if (a) out.push(pt(toSec(s.startTime), a[0], a[1]));
        if (b) out.push(pt(toSec(s.endTime), b[0], b[1]));
      }
      for (const r of j.rawSignals ?? []) { const p = r.position, ll = latLngText(p?.LatLng ?? p?.latLng); if (ll) out.push(pt(toSec(p.timestamp), ll[0], ll[1], p.accuracyMeters, p.altitudeMeters, p.speedMetersPerSecond)); }
      return keep(out);
    }
    case "google_ios": {
      // an array of segments: visits ("geo:lat,lng" places), activities (start and end) and paths (points with minute offsets)
      const out: (P | null)[] = [];
      for (const s of JSON.parse(text) as any[]) {
        const t0 = toSec(s.startTime), t1 = toSec(s.endTime);
        const v = latLngText(s.visit?.topCandidate?.placeLocation);
        if (v) { out.push(pt(t0, v[0], v[1])); out.push(pt(t1, v[0], v[1])); }
        const a = latLngText(s.activity?.start), b = latLngText(s.activity?.end);
        if (a) out.push(pt(t0, a[0], a[1]));
        if (b) out.push(pt(t1, b[0], b[1]));
        for (const p of s.timelinePath ?? []) {
          const ll = latLngText(p.point), off = num(p.durationMinutesOffsetFromStartTime);
          if (ll && t0 != null) out.push(pt(t0 + Math.round((off ?? 0) * 60), ll[0], ll[1]));
        }
      }
      return keep(out).sort((x, y) => x[0] - y[0]);
    }
    case "google_edits": {
      // raw signals the phone kept for Timeline: positions with E7 coordinates and an accuracy
      const out: (P | null)[] = [];
      for (const e of JSON.parse(text).timelineEdits ?? []) {
        const p = e.rawSignal?.signal?.position;
        if (p) out.push(pt(toSec(p.timestamp ?? e.rawSignal?.signal?.timestamp), e7(p.point?.latE7), e7(p.point?.lngE7), num(p.accuracyMm) != null ? num(p.accuracyMm)! / 1000 : p.accuracyMeters, num(p.altitudeMeters), num(p.speedMetersPerSecond)));
      }
      return keep(out).sort((x, y) => x[0] - y[0]);
    }
    case "google_semantic": {
      const j = JSON.parse(text), out: (P | null)[] = [];
      for (const o of j.timelineObjects ?? []) {
        const v = o.placeVisit;
        if (v) {
          const lat = e7(v.location?.latitudeE7 ?? v.centerLatE7), lng = e7(v.location?.longitudeE7 ?? v.centerLngE7);
          out.push(pt(toSec(v.duration?.startTimestamp ?? v.duration?.startTimestampMs), lat, lng));
          out.push(pt(toSec(v.duration?.endTimestamp ?? v.duration?.endTimestampMs), lat, lng));
        }
        const a = o.activitySegment;
        if (a) {
          out.push(pt(toSec(a.duration?.startTimestamp ?? a.duration?.startTimestampMs), e7(a.startLocation?.latitudeE7), e7(a.startLocation?.longitudeE7)));
          for (const p of a.simplifiedRawPath?.points ?? []) out.push(pt(toSec(p.timestamp ?? p.timestampMs), e7(p.latE7), e7(p.lngE7), p.accuracyMeters));
          out.push(pt(toSec(a.duration?.endTimestamp ?? a.duration?.endTimestampMs), e7(a.endLocation?.latitudeE7), e7(a.endLocation?.longitudeE7)));
        }
      }
      return keep(out);
    }
    case "gpx": {
      const out: (P | null)[] = [];
      for (const m of text.matchAll(/<(trkpt|wpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g)) {
        const attrs = m[2], inner = m[4] ?? "";
        const lat = num(attrs.match(/\blat="([^"]+)"/)?.[1]), lng = num(attrs.match(/\blon="([^"]+)"/)?.[1]);
        const t = toSec(inner.match(/<time>([^<]+)<\/time>/)?.[1]);
        out.push(pt(t, lat, lng, inner.match(/<hdop>([^<]+)<\/hdop>/)?.[1] ? Number(inner.match(/<hdop>([^<]+)<\/hdop>/)![1]) * 5 : null,
          inner.match(/<ele>([^<]+)<\/ele>/)?.[1], inner.match(/<speed>([^<]+)<\/speed>/)?.[1]));
      }
      return keep(out);
    }
    case "kml": {
      const out: (P | null)[] = [];
      for (const tr of text.matchAll(/<gx:Track>([\s\S]*?)<\/gx:Track>/g)) {
        const whens = [...tr[1].matchAll(/<when>([^<]+)<\/when>/g)].map((x) => toSec(x[1]));
        const coords = [...tr[1].matchAll(/<gx:coord>([^<]+)<\/gx:coord>/g)].map((x) => x[1].trim().split(/\s+/).map(Number));
        coords.forEach((c, i) => out.push(pt(whens[i] ?? null, c[1], c[0], null, c[2])));
      }
      for (const pm of text.matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/g)) {
        if (pm[1].includes("<gx:Track>")) continue;
        const when = toSec(pm[1].match(/<when>([^<]+)<\/when>/)?.[1] ?? pm[1].match(/<begin>([^<]+)<\/begin>/)?.[1]);
        const c = pm[1].match(/<Point>[\s\S]*?<coordinates>([^<]+)<\/coordinates>/)?.[1]?.trim().split(",").map(Number);
        if (c) out.push(pt(when, c[1], c[0], null, c[2]));
      }
      return keep(out);
    }
    case "geojson": {
      const j = JSON.parse(text), out: (P | null)[] = [];
      const feats = j.type === "FeatureCollection" ? j.features : j.type === "Feature" ? [j] : [];
      for (const f of feats ?? []) {
        const pr = f.properties ?? {}, g = f.geometry ?? {};
        const time = pr.time ?? pr.timestamp ?? pr.date ?? pr.datetime ?? pr.created_at;
        if (g.type === "Point") out.push(pt(toSec(time), g.coordinates?.[1], g.coordinates?.[0], pr.accuracy ?? pr.horizontal_accuracy, g.coordinates?.[2] ?? pr.altitude, pr.speed));
        if (g.type === "LineString") {
          const times: unknown[] = pr.coordTimes ?? pr.times ?? pr.coordinateProperties?.times ?? [];
          (g.coordinates ?? []).forEach((c: number[], i: number) => out.push(pt(toSec(times[i] ?? c[3]), c[1], c[0], null, c[2])));
        }
      }
      return keep(out);
    }
    case "csv": {
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (!lines.length) return [];
      const split = (l: string) => (l.match(/("([^"]|"")*"|[^,;\t]*)([,;\t]|$)/g) ?? []).map((c) => c.replace(/[,;\t]$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim());
      const head = split(lines[0]).map((h) => h.toLowerCase());
      const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
      const iLat = col("lat", "latitude"), iLng = col("lon", "lng", "long", "longitude"), iT = col("time", "timestamp", "date", "datetime", "recorded_at", "created_at");
      const iAcc = col("accuracy", "acc", "horizontal_accuracy"), iAlt = col("alt", "altitude", "elevation", "ele"), iSp = col("speed");
      if (iLat < 0 || iLng < 0 || iT < 0) return [];
      return keep(lines.slice(1).map((l) => { const c = split(l);
        return pt(toSec(c[iT]), num(c[iLat]), num(c[iLng]), iAcc >= 0 ? c[iAcc] : null, iAlt >= 0 ? c[iAlt] : null, iSp >= 0 ? c[iSp] : null); }));
    }
    case "arc": {
      const j = JSON.parse(text), items = Array.isArray(j) ? j : j.timelineItems ?? [];
      const out: (P | null)[] = [];
      for (const it of items) for (const s of it.samples ?? []) {
        const l = s.location ?? {};
        out.push(pt(toSec(s.date ?? l.timestamp), num(l.latitude), num(l.longitude), l.horizontalAccuracy, l.altitude, l.speed));
      }
      return keep(out);
    }
  }
}

/** What a file holds, for the preview. */
export function summary(ps: P[]) {
  if (!ps.length) return { count: 0, first: null, last: null, days: 0 };
  let first = Infinity, last = -Infinity;
  const days = new Set<string>();
  for (const p of ps) { if (p[0] < first) first = p[0]; if (p[0] > last) last = p[0]; days.add(new Date(p[0] * 1000).toISOString().slice(0, 10)); }
  return { count: ps.length, first, last, days: days.size };
}
