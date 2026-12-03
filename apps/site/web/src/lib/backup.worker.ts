/// <reference lib="webworker" />
/**
 * Builds ZIPs off the main thread: the full backup (every synced table with the raw Foursquare responses, maps,
 * trips, friends, habits and, optionally, every photo as an original) and photo ZIPs (a year, a trip, or all).
 * Requests go to the same origin with the member's session cookie; photos are stored uncompressed (they're JPEGs),
 * text is deflated. Progress is posted back; the page stays responsive and can be navigated while it runs.
 */
import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";

type Row = Record<string, any>;
export type Job = { kind: "backup"; photos: boolean } | { kind: "photos"; scope: { year?: number; trip?: string; all?: boolean }; name: string };
export type Msg = { type: "progress"; phase: string; done: number; total: number }
  | { type: "done"; blob: Blob; name: string; failed: number } | { type: "error"; message: string };

const post = (m: Msg) => (self as unknown as Worker).postMessage(m);
const qs = (p?: Row) => (p ? "?" + new URLSearchParams(Object.entries(p).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : "");
async function get<T = any>(path: string, params?: Row): Promise<T> {
  const r = await fetch(path + qs(params), { credentials: "same-origin" });
  if (!r.ok) throw new Error(`${path} → ${r.status}`);
  return r.json();
}

/** A streaming ZIP whose output chunks become one Blob at the end. */
function archive() {
  const chunks: Uint8Array[] = [];
  let finished!: (b: Blob) => void, failed!: (e: unknown) => void;
  const done = new Promise<Blob>((ok, bad) => { finished = ok; failed = bad; });
  const z = new Zip((err, chunk, final) => {
    if (err) return failed(err);
    chunks.push(chunk);
    if (final) finished(new Blob(chunks as BlobPart[], { type: "application/zip" }));
  });
  const add = (name: string, data: Uint8Array, store = false) => {
    const f = store ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
    z.add(f);
    f.push(data, true);
  };
  return { text: (name: string, s: string) => add(name, strToU8(s)), bytes: (name: string, b: Uint8Array) => add(name, b, true),
    end: () => { z.end(); return done; } };
}

const esc = (s: unknown) => String(s ?? "").replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
const feature = (lng: number, lat: number, props: Row) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lng, lat] }, properties: props });
const kml = (name: string, marks: { name: string; desc: string; lat: number; lng: number; when?: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n` +
  marks.map((m) => `<Placemark><name>${esc(m.name)}</name><description>${esc(m.desc)}</description>` +
    (m.when ? `<TimeStamp><when>${m.when}</when></TimeStamp>` : "") +
    `<Point><coordinates>${m.lng},${m.lat}</coordinates></Point></Placemark>`).join("\n") + "\n</Document></kml>\n";
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

type Photo = { id: string; c: string | null; date: string; venue: string | null; city: string | null; cc: string | null; filename: string };

/** Fetch photos 4 at a time into the archive under `dir`; returns how many failed. */
async function addPhotos(zipf: ReturnType<typeof archive>, photos: Photo[], dir: string, phase: string): Promise<number> {
  let done = 0, failed = 0;
  const queue = [...photos];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try {
        const r = await fetch(`/api/v1/photos/${encodeURIComponent(p.id)}${p.c ? `?c=${encodeURIComponent(p.c)}` : ""}`, { credentials: "same-origin" });
        if (!r.ok) throw new Error(String(r.status));
        zipf.bytes(`${dir}${p.filename}`, new Uint8Array(await r.arrayBuffer()));
      } catch { failed++; }
      post({ type: "progress", phase, done: ++done, total: photos.length });
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  zipf.text(`${dir}index.csv`, ["file,date,place,city,country"].concat(photos.map((p) =>
    [`${dir}${p.filename}`, p.date, p.venue, p.city, p.cc].map(csvCell).join(","))).join("\n") + "\n");
  return failed;
}

async function backup(withPhotos: boolean): Promise<Msg> {
  const z = archive();
  const man = await get("/api/v1/account/export");
  const total = man.tables.reduce((n: number, t: any) => n + Number(t.rows), 0);
  let done = 0;
  const data: Record<string, Row[]> = {};
  for (const t of man.tables) {
    const out: Row[] = [];
    let after: number | null = t.rows ? 0 : null;
    while (after !== null) {
      const page: { rows: Row[]; next: number | null } = await get(`/api/v1/account/export/${t.name}`, { after, limit: 1000 });
      out.push(...page.rows);
      post({ type: "progress", phase: "Your data", done: (done += page.rows.length), total });
      after = page.next;
    }
    data[t.name] = out;
    z.text(`tables/${t.name}.jsonl`, out.map((r) => JSON.stringify(r)).join("\n") + (out.length ? "\n" : ""));
  }

  const venues = new Map((data.venues ?? []).map((v) => [v.id, v]));
  const iso = (s: number) => new Date(s * 1000).toISOString();
  const located = (id: string) => { const v = venues.get(id); return v && v.lat != null && v.lng != null ? v : null; };
  const checkins = (data.checkins ?? []).flatMap((c) => { const v = located(c.venue_id); return v ? [{ c, v }] : []; });
  const lists = new Map((data.lists ?? []).map((l) => [l.id, l]));
  const saved = (data.list_items ?? []).flatMap((i) => { const v = located(i.venue_id); return v ? [{ i, v, l: lists.get(i.list_id) }] : []; });
  z.text("geo/checkins.geojson", JSON.stringify({ type: "FeatureCollection", features: checkins.map(({ c, v }) =>
    feature(v.lng, v.lat, { checkin_id: c.id, at: iso(c.created_at), venue_id: v.id, venue: v.name, category: v.category,
      city: v.city, country: v.country, shout: c.shout ?? null })) }));
  z.text("geo/saved_places.geojson", JSON.stringify({ type: "FeatureCollection", features: saved.map(({ i, v, l }) =>
    feature(v.lng, v.lat, { venue_id: v.id, venue: v.name, category: v.category, city: v.city, country: v.country,
      list: l?.name ?? i.list_id, note: i.note ?? null })) }));
  z.text("geo/checkins.kml", kml("Checkins", checkins.map(({ c, v }) => ({ name: v.name, lat: v.lat, lng: v.lng, when: iso(c.created_at),
    desc: [v.category, v.city, v.country, c.shout].filter(Boolean).join(" · ") }))));
  z.text("geo/saved_places.kml", kml("Saved places", saved.map(({ i, v, l }) => ({ name: v.name, lat: v.lat, lng: v.lng,
    desc: [l?.name, v.category, v.city, v.country, i.note].filter(Boolean).join(" · ") }))));

  // computed views: each is a bonus; the backup still completes without it
  const extra: [string, () => Promise<string>][] = [
    ["summary.json", async () => JSON.stringify(man.summary ?? {}, null, 2)],
    ["everything-else.json", async () => JSON.stringify(await get("/api/v1/account/export-more"), null, 1)],
    ["foursquare_profile.json", async () => JSON.stringify(man.foursquare_profile ?? null, null, 2)],
    ["trips/trips.json", async () => JSON.stringify(await get("/api/v1/trips"), null, 1)],
    ["trips/trips.kml", async () => { const r = await fetch("/trips/export.kml"); if (!r.ok) throw new Error(); return r.text(); }],
    ["friends.json", async () => JSON.stringify(await get("/api/v1/friends"), null, 1)],
    ["habits.json", async () => JSON.stringify(await get("/api/v1/places/breakdown"), null, 1)],
    // your permanent record, simplified: plain JSON anyone (or any tool) can read without knowing Foursquare's format
    ["record/checkins.json", async () => JSON.stringify(checkins.map(({ c, v }) => ({ at: iso(c.created_at), place: v.name, place_id: v.id, category: v.category,
      city: v.city, country: v.country, lat: v.lat, lng: v.lng, shout: c.shout ?? null })), null, 1)],
    ["record/places.json", async () => { const by = new Map<string, { n: number; first: number; last: number }>();
      for (const c of data.checkins ?? []) { const x = by.get(c.venue_id) ?? { n: 0, first: c.created_at, last: c.created_at }; x.n++; x.first = Math.min(x.first, c.created_at); x.last = Math.max(x.last, c.created_at); by.set(c.venue_id, x); }
      return JSON.stringify([...venues.values()].map((v) => ({ id: v.id, name: v.name, category: v.category, address: v.address, city: v.city, state: v.state,
        country: v.country, lat: v.lat, lng: v.lng, rating: v.rating, checkins: by.get(v.id)?.n ?? 0, first: by.get(v.id) ? iso(by.get(v.id)!.first) : null,
        last: by.get(v.id) ? iso(by.get(v.id)!.last) : null })).sort((a, b) => b.checkins - a.checkins), null, 1); }],
    ["record/lists.json", async () => JSON.stringify([...lists.values()].map((l) => ({ id: l.id, name: l.name, items: (data.list_items ?? []).filter((i) => i.list_id === l.id)
      .map((i) => ({ place: venues.get(i.venue_id)?.name ?? null, place_id: i.venue_id, note: i.note ?? null })) })), null, 1)],
    ["record/passport.json", async () => JSON.stringify(await get("/api/v1/passport"), null, 1)],
    ["record/collections.json", async () => JSON.stringify(await get("/api/v1/collections"), null, 1)],
    ["record/stickers.json", async () => JSON.stringify(await get("/api/v1/stickers"), null, 1)],
    ["record/story.json", async () => JSON.stringify(await get("/api/v1/story"), null, 1)],
    ["record/years.json", async () => { const first = await get("/api/v1/wrapped"); const out = [first];
      for (const y of (first.years ?? []).slice(1)) out.push(await get("/api/v1/wrapped", { year: y }));
      return JSON.stringify(out, null, 1); }],
    ["community/community.json", async () => JSON.stringify(await get("/api/v1/public/archive/community.json"))],
  ];
  for (const [name, f] of extra) { try { z.text(name, await f()); } catch { /* optional */ } }
  try { const r = await fetch("/api/v1/account/life.pdf", { credentials: "same-origin" }); if (r.ok) z.bytes("life-on-foursquare.pdf", new Uint8Array(await r.arrayBuffer())); } catch { /* optional */ }

  let failed = 0;
  if (withPhotos) {
    const { photos } = await get<{ photos: Photo[] }>("/api/v1/photos", { all: 1 });
    failed = await addPhotos(z, photos, "photos/", "Photos");
  }
  z.text("manifest.json", JSON.stringify({ format: man.format, generated_at: new Date(man.generated_at * 1000).toISOString(),
    account: man.account, email: man.email, tables: man.tables, photos_included: withPhotos, photos_failed: failed }, null, 2));
  z.text("README.txt", `Internet Adventurer backup for @${man.account.handle}\n\n` +
    "manifest.json        your account settings and row counts\nsummary.json         your computed stats (countries, cities, records...)\n" +
    "foursquare_profile.json  your Foursquare profile exactly as Foursquare sent it (refreshed on every sync)\n" +
    "tables/*.jsonl       every synced table, one JSON object per line; `raw` columns hold the Foursquare API response as received\n" +
    "                     (fsq_items: your friends, tips, mayorships, photo library and Swarm trips)\n" +
    "geo/*.geojson|kml    checkins and saved places, for maps (QGIS, Google Earth, geojson.io)\n" +
    "trips/               your inferred trips (trips.json) and each trip's route and checkins (trips.kml)\n" +
    "friends.json         companions, interactions and friends · habits.json: loyalty, regulars, firsts, routines\n" +
    "record/              your permanent record in plain JSON: checkins, places, lists, passport, collections, stickers, your story, every year\n" +
    "community/           the community roll-up (public aggregates and reference places) as of today\n" +
    "life-on-foursquare.pdf   the highlights, as a PDF to keep\n" +
    (withPhotos ? "photos/              every photo as the original file, named by date and place, with index.csv\n" : "") +
    "\nVenue and checkin data comes from Foursquare and is subject to Foursquare's terms. This backup is for your personal use.\n");
  post({ type: "progress", phase: "Compressing", done: 1, total: 1 });
  return { type: "done", blob: await z.end(), failed,
    name: `internetadventurer-${man.account.handle}-${new Date().toISOString().slice(0, 10)}${withPhotos ? "-with-photos" : ""}.zip` };
}

async function photoZip(scope: { year?: number; trip?: string; all?: boolean }, name: string): Promise<Msg> {
  const { photos } = await get<{ photos: Photo[] }>("/api/v1/photos", scope.all ? { all: 1 } : scope.year ? { year: scope.year } : { trip: scope.trip });
  if (!photos.length) return { type: "error", message: "No photos to download." };
  const z = archive();
  const failed = await addPhotos(z, photos, "", "Photos");
  return { type: "done", blob: await z.end(), name: `${name}.zip`, failed };
}

self.onmessage = async (e: MessageEvent<Job>) => {
  try {
    post(e.data.kind === "backup" ? await backup(e.data.photos) : await photoZip(e.data.scope, e.data.name));
  } catch (err) {
    post({ type: "error", message: String((err as Error)?.message ?? err).slice(0, 200) });
  }
};
