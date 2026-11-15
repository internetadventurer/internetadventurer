// "Download my data": pages every table out of the API and zips it in the browser (nothing large is built server-side).
import { strToU8, zip } from "fflate";
import { get } from "~/lib/api";

type Row = Record<string, any>;
const esc = (s: unknown) => String(s ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

async function rows(table: string, onRow: (n: number) => void): Promise<Row[]> {
  const out: Row[] = [];
  let after: number | null = 0;
  while (after !== null) {
    const page: { rows: Row[]; next: number | null } = await get(`/api/v1/account/export/${table}`, { after, limit: 1000 });
    out.push(...page.rows); onRow(page.rows.length); after = page.next;
  }
  return out;
}

const feature = (lng: number, lat: number, props: Row) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: props });
const kml = (name: string, marks: { name: string; desc: string; lat: number; lng: number; when?: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n` +
  marks.map((m) => `<Placemark><name>${esc(m.name)}</name><description>${esc(m.desc)}</description>` +
    (m.when ? `<TimeStamp><when>${m.when}</when></TimeStamp>` : "") +
    `<Point><coordinates>${m.lng},${m.lat}</coordinates></Point></Placemark>`).join("\n") + "\n</Document></kml>\n";

export async function downloadExport(onProgress: (done: number, total: number) => void): Promise<void> {
  const man = await get("/api/v1/account/export");
  const total = man.tables.reduce((n: number, t: any) => n + t.rows, 0);
  let done = 0;
  const data: Record<string, Row[]> = {};
  for (const t of man.tables) data[t.name] = t.rows ? await rows(t.name, (n) => onProgress((done += n), total)) : [];

  const files: Record<string, Uint8Array> = {};
  const put = (name: string, s: string) => (files[name] = strToU8(s));
  for (const [t, rs] of Object.entries(data)) put(`tables/${t}.jsonl`, rs.map((r) => JSON.stringify(r)).join("\n") + (rs.length ? "\n" : ""));

  const venues = new Map(data.venues.map((v) => [v.id, v]));
  const iso = (s: number) => new Date(s * 1000).toISOString();
  const located = (id: string) => { const v = venues.get(id); return v && v.lat != null && v.lng != null ? v : null; };
  const checkins = data.checkins.flatMap((c) => { const v = located(c.venue_id); return v ? [{ c, v }] : []; });
  const lists = new Map(data.lists.map((l) => [l.id, l]));
  const saved = data.list_items.flatMap((i) => { const v = located(i.venue_id); return v ? [{ i, v, l: lists.get(i.list_id) }] : []; });

  put("geo/checkins.geojson", JSON.stringify({ type: "FeatureCollection", features: checkins.map(({ c, v }) =>
    feature(v.lng, v.lat, { checkin_id: c.id, at: iso(c.created_at), venue_id: v.id, venue: v.name, category: v.category,
      city: v.city, country: v.country, shout: c.shout ?? null })) }));
  put("geo/saved_places.geojson", JSON.stringify({ type: "FeatureCollection", features: saved.map(({ i, v, l }) =>
    feature(v.lng, v.lat, { venue_id: v.id, venue: v.name, category: v.category, city: v.city, country: v.country,
      list: l?.name ?? i.list_id, note: i.note ?? null })) }));
  put("geo/checkins.kml", kml("Checkins", checkins.map(({ c, v }) => ({ name: v.name, lat: v.lat, lng: v.lng, when: iso(c.created_at),
    desc: [v.category, v.city, v.country, c.shout].filter(Boolean).join(" · ") }))));
  put("geo/saved_places.kml", kml("Saved places", saved.map(({ i, v, l }) => ({ name: v.name, lat: v.lat, lng: v.lng,
    desc: [l?.name, v.category, v.city, v.country, i.note].filter(Boolean).join(" · ") }))));

  put("summary.json", JSON.stringify(man.summary ?? {}, null, 2));
  try {   // inferred trips: the list (with your edits) and every trip as KML
    put("trips/trips.json", JSON.stringify(await get("/api/v1/trips"), null, 1));
    const k = await fetch("/trips/export.kml");
    if (k.ok) put("trips/trips.kml", await k.text());
  } catch { /* trips are a bonus; the export still completes */ }
  put("manifest.json", JSON.stringify({ format: man.format, generated_at: new Date(man.generated_at * 1000).toISOString(),
    account: man.account, email: man.email, tables: man.tables }, null, 2));
  put("README.txt", `Internet Adventurer data export for @${man.account.handle}\n\n` +
    "manifest.json        your account settings and row counts\nsummary.json         your computed stats (countries, cities, records...)\n" +
    "tables/*.jsonl       every synced table, one JSON object per line; `raw` columns hold the Foursquare API response as received\n" +
    "geo/*.geojson|kml    checkins and saved places, for maps (QGIS, Google Earth, geojson.io)\n" +
    "trips/               your inferred trips (trips.json) and each trip's route and checkins (trips.kml)\n\n" +
    "Venue and checkin data comes from Foursquare and is subject to Foursquare's terms. This export is for your personal use.\n");

  const blob = await new Promise<Blob>((ok, bad) => zip(files, { level: 6 }, (err, out) =>
    err ? bad(err) : ok(new Blob([out as BlobPart], { type: "application/zip" }))));
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob),
    download: `internet-adventurer-${man.account.handle}-${new Date().toISOString().slice(0, 10)}.zip` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
