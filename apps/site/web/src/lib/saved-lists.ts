/**
 * Google saved lists, read in the browser: Takeout's "Saved Places.json" (starred places, GeoJSON, in its newer and older
 * shapes) and the saved-list CSVs Takeout writes per list (Title, Note, URL, Tags, Comment). CSV rows carry no
 * coordinates of their own, so they're taken from the Maps link when it has them (@lat,lng, !3d…!4d…, ?q=lat,lng); a
 * place without any stays on its list but off maps. Pure functions, so tests and the preview share them.
 */
type SavedItem = { name: string; lat: number | null; lng: number | null; address: string | null; cc: string | null; url: string | null; note: string | null; at: number | null };
export type SavedList = { name: string; source: "takeout" | "csv"; items: SavedItem[] };

const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (v == null ? null : String(v).trim() || null);
const sec = (v: unknown) => { const ms = v ? Date.parse(String(v)) : NaN; return Number.isFinite(ms) ? Math.round(ms / 1000) : null; };
const valid = (lat: number | null, lng: number | null) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** Coordinates in a Google Maps link, if it has any. */
function coordsOf(url: string | null): [number, number] | null {
  if (!url) return null;
  const u = decodeURIComponent(url);
  const m = u.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ?? u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? u.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return valid(lat, lng) ? [lat, lng] : null;
}

/** RFC 4180-ish: quoted fields may hold commas, quotes ("") and line breaks. */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(f); f = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const listName = (file: string) => {
  const base = file.replace(/\.[^.]+$/, "").trim();
  return /^saved places$/i.test(base) ? "Google saved places" : base || "Google list";
};

/** One file as a list, or null when it isn't a Google saved list. */
export function parseSaved(file: string, text: string): SavedList | null {
  const head = text.trimStart();
  if (head.startsWith("{")) {
    let j: any;
    try { j = JSON.parse(text); } catch { return null; }
    if (j?.type !== "FeatureCollection" || !Array.isArray(j.features)) return null;
    const items: SavedItem[] = [];
    for (const f of j.features) {
      const p = f?.properties ?? {}, loc = p.location ?? p.Location ?? {}, c = f?.geometry?.coordinates ?? [];
      let lat = num(c[1]) ?? num(loc["Geo Coordinates"]?.Latitude), lng = num(c[0]) ?? num(loc["Geo Coordinates"]?.Longitude);
      const url = str(p.google_maps_url ?? p["Google Maps URL"]);
      if (!valid(lat, lng)) [lat, lng] = coordsOf(url) ?? [null, null];
      const name = str(loc.name ?? loc["Business Name"] ?? p.Title ?? loc.address ?? loc.Address);
      if (!name) continue;
      items.push({ name, lat, lng, address: str(loc.address ?? loc.Address), cc: str(loc.country_code ?? loc["Country Code"])?.toUpperCase().slice(0, 2) ?? null,
        url, note: str(p.Comment ?? p.comment), at: sec(p.date ?? p.Published ?? p.Updated) });
    }
    return { name: listName(file), source: "takeout", items };
  }
  const rows = csvRows(text);
  const h = (rows[0] ?? []).map((c) => c.trim().toLowerCase());
  const iTitle = h.indexOf("title"), iUrl = h.indexOf("url");
  if (iTitle < 0 || iUrl < 0) return null;
  const iNote = h.indexOf("note"), iComment = h.indexOf("comment");
  const items: SavedItem[] = [];
  for (const r of rows.slice(1)) {
    const name = str(r[iTitle]), url = str(r[iUrl]);
    if (!name) continue;
    const ll = coordsOf(url);
    items.push({ name, lat: ll?.[0] ?? null, lng: ll?.[1] ?? null, address: null, cc: null, url,
      note: [str(r[iNote]), iComment >= 0 ? str(r[iComment]) : null].filter(Boolean).join(" · ") || null, at: null });
  }
  return { name: listName(file), source: "csv", items };
}
