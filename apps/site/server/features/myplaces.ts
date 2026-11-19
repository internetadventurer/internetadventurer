/**
 * Your places: finding one to check in at, adding a new one (blank, or started from another provider), and editing it.
 *
 * Like a contacts app that can start a card from a business listing: the listing fills the card in, and from then on
 * the card is yours to correct. Where the details may be kept depends on the provider's terms:
 *   - your own places and the place reference: ours already
 *   - Foursquare Open Source Places (Apache 2.0) and Foursquare's Places API: kept, with the Foursquare id, so a later
 *     Foursquare check-in at the same place joins it
 *   - OpenStreetMap (ODbL, via Nominatim): kept with its credit and OSM id; searched only when the member asks (no
 *     search-as-you-type: Nominatim's usage policy forbids it), at most one request a second
 *   - Google Places: only Google's place id is kept (their terms); the name is filled in, the location is the member's
 * Paid lookups (Foursquare Places API, Google) pass the same gates as every other paid call (Admin › Data › Paid APIs).
 *
 * Edits are the member's own (venue_edits) and win over every re-sync; "suggest this fix" only links out.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember, type Tx } from "../db/client.js";
import { nowInt } from "../db/kv.js";
import { OSM_SEARCH, USER_AGENT, env, key } from "../env.js";
import { EDITABLE, upsertVenue } from "../sync/venues.js";
import { FsqClient, fromPlace } from "../fsq/client.js";
import * as fsqos from "./fsqos.js";
import * as gmaps from "./gmaps.js";
import * as paid from "./paidplaces.js";
import { cityAt } from "./checkin.js";

const bad = (m: string, s: 400 | 403 | 404 | 409 | 429 = 400) => new HTTPException(s, { message: m });
const okCoord = (lat: unknown, lng: unknown): lat is number => typeof lat === "number" && typeof lng === "number"
  && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng as number) <= 180;
const near = (lat: number, lng: number) => sql`(111.2 * sqrt(power(lat - ${lat}, 2) + power((lng - ${lng}) * cos(radians(${lat})), 2)))`;
const FSQ_ID = /^[0-9A-Za-z]{2,32}$/, OSM_REF = /^[nwr]\d{1,12}$/, QID = /^Q\d{1,10}$/, GOOGLE_REF = /^[A-Za-z0-9_-]{10,300}$/;

export type Source = "here" | "reference" | "fsq_os" | "foursquare" | "osm" | "google";
/** A place as a search result or a draft: what the form is filled with. */
export type Candidate = {
  source: Source; ref: string | null; name: string; lat: number | null; lng: number | null; address?: string | null;
  city?: string | null; postal_code?: string | null; cc?: string | null; category?: string | null; category_id?: string | null;
  url?: string | null; km?: number | null; venue_id?: string | null;
};

// ----------------------------------------------------------------------------------------------- finding places
/**
 * Places to check in at, nearest first: yours, then Foursquare's open places around you, then notable places from the
 * reference. All free and local (no outside call), so this one can run as you type. A name filters all three.
 */
export async function find(uid: string, q: { lat?: number; lng?: number; q?: string }) {
  const name = (q.q ?? "").trim().slice(0, 60);
  const here = okCoord(q.lat, q.lng);
  if (!here && name.length < 2) return { yours: [], open: [], reference: [], city: null, open_status: "no-location" };
  const like = `%${name.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const yours = await withMember(uid, (tx) => queryRows(tx, here
    ? sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, v.category, round(${near(q.lat!, q.lng!)}::numeric, 2)::float km,
        (select count(*)::int from checkins k where k.venue_id = v.id) visits from venues v
        where v.lat between ${q.lat! - (name ? 0.3 : 0.02)} and ${q.lat! + (name ? 0.3 : 0.02)}
          and ${name ? sql`v.name ilike ${like}` : sql`true`} and coalesce(v.closed, 0) = 0
        order by ${name ? sql`(v.name ilike ${`${name.replace(/[%_\\]/g, (m) => `\\${m}`)}%`}) desc,` : sql``} ${near(q.lat!, q.lng!)} limit 25`
    : sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, v.category, null::float km,
        (select count(*)::int from checkins k where k.venue_id = v.id) visits from venues v
        where v.name ilike ${like} order by visits desc limit 25`));
  const city = here ? (await cityAt(q.lat!, q.lng!)) ?? null : null;
  let open: Candidate[] = [], open_status = here ? "ok" : "no-location";
  if (here && city?.cc) {
    try {
      const r = await fsqos.near({ country: city.cc, lat: q.lat!, lng: q.lng!, radius: name ? 2_000 : 300, limit: name ? 200 : 40 });
      const mine = new Set(yours.map((v: any) => v.id));
      const needle = name.toLowerCase();
      open = r.places.filter((p: any) => !mine.has(p.fsq_place_id) && (!needle || String(p.name ?? "").toLowerCase().includes(needle)))
        .slice(0, 25).map((p: any) => fromOpen(p));
    } catch (e: any) { open_status = e?.status === 404 ? "not-imported" : "unavailable"; }
  }
  const reference: Candidate[] = here ? (await queryRows(db(), sql`select id, name, kind, cc, lat, lng, round(${near(q.lat!, q.lng!)}::numeric, 2)::float km from places
    where kind in ('place', 'neighbourhood') and lat between ${q.lat! - 0.03} and ${q.lat! + 0.03}
      and ${name ? sql`name ilike ${like}` : sql`true`} order by ${near(q.lat!, q.lng!)} limit 10`))
    .map((p: any) => ({ source: "reference" as const, ref: p.id, name: p.name, lat: p.lat, lng: p.lng, cc: p.cc, km: p.km, category: p.kind === "neighbourhood" ? "Neighbourhood" : null })) : [];
  return { yours, open, reference, city, open_status };
}

function fromOpen(p: any): Candidate {
  const cat = Array.isArray(p.fsq_category_labels) ? String(p.fsq_category_labels[0] ?? "").split(" > ").pop() : null;
  return { source: "fsq_os", ref: p.fsq_place_id, name: p.name, lat: Number(p.latitude), lng: Number(p.longitude), address: p.address ?? null,
    city: p.locality ?? null, postal_code: p.postcode ?? null, cc: p.country ?? null, category: cat || null,
    category_id: Array.isArray(p.fsq_category_ids) ? p.fsq_category_ids[0] ?? null : null, url: p.website ?? null,
    km: p.distance_m != null ? Math.round(p.distance_m / 10) / 100 : null };
}

/** One of Foursquare's open places, with every detail, to fill the form in. */
export async function openPlace(id: string): Promise<Candidate | null> {
  if (!FSQ_ID.test(id)) throw bad("That isn't a Foursquare place id.");
  const r = await fsqos.place(id);
  return r.place ? fromOpen(r.place) : null;
}

// Nominatim: one request a second from this server, and a few searches a minute per member, as its policy asks
let lastOsm = 0;
const osmCache = new Map<string, { at: number; v: unknown }>();
async function nominatim(url: string) {
  const hit = osmCache.get(url);
  if (hit && Date.now() - hit.at < 600_000) return hit.v;
  const wait = lastOsm + 1_100 - Date.now();
  if (wait > 0 && OSM_SEARCH().includes("openstreetmap.org")) await new Promise((r) => setTimeout(r, wait));
  lastOsm = Date.now();
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "en" }, signal: AbortSignal.timeout(8_000) });
  if (!r.ok) throw bad("OpenStreetMap search didn't answer. Try again in a minute.", r.status === 429 ? 429 : 400);
  const v = await r.json();
  if (osmCache.size > 500) osmCache.clear();
  osmCache.set(url, { at: Date.now(), v });
  return v;
}
async function perMinute(uid: string, name: string, limit: number) {
  const period = new Date().toISOString().slice(0, 16);
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values (${`${name}:${uid}`}, ${period}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(r.used) > limit) throw bad("That's a lot of searches: wait a minute and try again.", 429);
}
function fromOsm(r: any): Candidate {
  const a = r.address ?? {};
  const street = [a.house_number, a.road ?? a.pedestrian ?? a.footway].filter(Boolean).join(" ") || null;
  return { source: "osm", ref: `${String(r.osm_type ?? "")[0]}${r.osm_id}`, name: r.name || String(r.display_name ?? "").split(",")[0],
    lat: Number(r.lat), lng: Number(r.lon), address: street, city: a.city ?? a.town ?? a.village ?? a.suburb ?? null,
    postal_code: a.postcode ?? null, cc: a.country_code ? String(a.country_code).toUpperCase() : null,
    category: r.type && r.type !== "yes" ? String(r.type).replace(/_/g, " ") : null };
}

/** Search OpenStreetMap by name (only when the member asks), biased to around them. */
export async function osm(uid: string, q: { q?: string; lat?: number; lng?: number }) {
  const text = (q.q ?? "").trim().slice(0, 100);
  if (text.length < 2) throw bad("Type at least two letters to search OpenStreetMap.");
  await perMinute(uid, "osm_search", 10);
  const u = new URL(OSM_SEARCH());
  u.search = new URLSearchParams({ format: "jsonv2", addressdetails: "1", limit: "8", q: text,
    ...(okCoord(q.lat, q.lng) ? { viewbox: `${q.lng! - 0.15},${q.lat! + 0.15},${q.lng! + 0.15},${q.lat! - 0.15}` } : {}) }).toString();
  const rows = (await nominatim(u.toString())) as any[];
  return { places: (Array.isArray(rows) ? rows : []).filter((r) => r.osm_id && r.lat && r.lon).map(fromOsm),
    credit: "© OpenStreetMap contributors (ODbL)" };
}

/** The address at a point, from OpenStreetMap, to fill in a new place (one request, when the pin is placed). */
export async function reverse(uid: string, q: { lat?: number; lng?: number }) {
  if (!okCoord(q.lat, q.lng)) throw bad("Give a latitude and longitude.");
  await perMinute(uid, "osm_reverse", 20);
  const u = new URL(OSM_SEARCH().replace(/\/search\/?$/, "/reverse"));
  u.search = new URLSearchParams({ format: "jsonv2", addressdetails: "1", zoom: "18", lat: String(q.lat), lon: String(q.lng) }).toString();
  const r: any = await nominatim(u.toString());
  if (!r?.address) return { place: null };
  const c = fromOsm(r);
  return { place: { address: c.address, city: c.city, postal_code: c.postal_code, cc: c.cc }, credit: "© OpenStreetMap contributors (ODbL)" };
}

/** Text search on a paid provider, when Admin › Data › Paid APIs allows it. Says why not, otherwise. */
export async function paidSearch(uid: string, q: { provider?: string; q?: string; lat?: number; lng?: number }) {
  const text = (q.q ?? "").trim().slice(0, 100);
  if (text.length < 2) throw bad("Type at least two letters.");
  if (!okCoord(q.lat, q.lng)) throw bad("Paid searches need your location, to look near you.");
  await perMinute(uid, "paid_place_search", 6);
  if (q.provider === "foursquare") {
    const why = await paid.blocked("place_search");
    if (why) return { places: [], blocked: why };
    const params = { ll: `${q.lat!.toFixed(4)},${q.lng!.toFixed(4)}`, query: text, radius: 5_000, limit: 10 };
    // one search per name and ~1 km square, ever, shared by every member (like every paid Foursquare call)
    const found = await withMember(uid, (tx) => paid.searchOnce(tx, `place:${text.toLowerCase()}:${q.lat!.toFixed(2)},${q.lng!.toFixed(2)}`,
      "place_search", params, () => new FsqClient("", uid).searchPlaces(params)));
    if (!found) return { places: [], blocked: "the monthly cap for paid Foursquare calls is reached" };
    return { places: found.map((p: any) => { const v = fromPlace(p), l = v.location ?? {}; const c = (v.categories ?? [])[0];
      return { source: "foursquare", ref: v.id, name: v.name, lat: l.lat ?? null, lng: l.lng ?? null, address: l.address ?? null, city: l.city ?? null,
        postal_code: l.postalCode ?? null, cc: l.cc ?? null, category: c?.name ?? null, category_id: c?.id ?? null, url: v.url ?? null } satisfies Candidate; }) };
  }
  if (q.provider === "google") {
    const why = await gmaps.paidBlocked();
    if (why) return { places: [], blocked: why };
    if (!(await gmaps.reservePaid(0.032))) return { places: [], blocked: "the monthly cap for paid Google calls is reached" };   // Text Search Pro
    const r = await fetch(`${env("GOOGLE_PLACES_URL") ?? "https://places.googleapis.com"}/v1/places:searchText`, { method: "POST", signal: AbortSignal.timeout(8_000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key("GOOGLE_PLACES_API_KEY")!,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location" },
      body: JSON.stringify({ textQuery: text, pageSize: 8, locationBias: { circle: { center: { latitude: q.lat, longitude: q.lng }, radius: 5_000 } } }) });
    if (!r.ok) throw bad("Google didn't answer. Try again later.");
    const j: any = await r.json();
    // shown as Google's answer; only the place id is kept when one is used (Google's terms)
    return { credit: "Google Maps", places: (j.places ?? []).filter((p: any) => p.id && GOOGLE_REF.test(p.id)).map((p: any) => ({ source: "google", ref: p.id,
      name: p.displayName?.text ?? "", lat: p.location?.latitude ?? null, lng: p.location?.longitude ?? null, address: p.formattedAddress ?? null } satisfies Candidate)) };
  }
  throw bad("Provider is foursquare or google.");
}

// ------------------------------------------------------------------------------------------- adding and editing
type Draft = Partial<Omit<Candidate, "km" | "venue_id">>;
type Clean = { name: string; lat: number; lng: number; address: string | null; city: string | null; postal_code: string | null;
  cc: string | null; category: string | null; category_id: string | null; url: string | null };
const str = (v: unknown, max: number) => { const s = v == null ? "" : String(v).replace(/\s+/g, " ").trim(); return s ? s.slice(0, max) : null; };

/** Check a place's fields as a member gave them; says exactly what's wrong. */
function clean(d: Draft): Clean {
  const name = str(d.name, 120);
  if (!name) throw bad("Give the place a name.");
  const lat = typeof d.lat === "string" ? Number(d.lat) : d.lat, lng = typeof d.lng === "string" ? Number(d.lng) : d.lng;
  if (!okCoord(lat, lng)) throw bad("Put the place on the map: its latitude and longitude are missing.");
  const cc = str(d.cc, 8)?.toUpperCase() ?? null;
  if (cc && !/^[A-Z]{2}$/.test(cc)) throw bad("The country is a two-letter code, like US or FR.");
  let url = str(d.url, 300);
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (url) { try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw 0; } catch { throw bad("The website isn't a web address."); } }
  return { name, lat: lat as number, lng: lng as number, address: str(d.address, 200), city: str(d.city, 80), postal_code: str(d.postal_code, 20), cc,
    category: str(d.category, 80), category_id: str(d.category_id, 40), url };
}

/** The Foursquare-shaped venue upsertVenue stores, with where it came from. */
function venueJson(id: string, c: Clean, source: Source, ref: string | null) {
  return { id, name: c.name, location: { lat: c.lat, lng: c.lng, address: c.address, city: c.city, postalCode: c.postal_code, cc: c.cc },
    categories: c.category ? [{ id: c.category_id, name: c.category, primary: true }] : [], url: c.url,
    source: source === "here" ? "internetadventurer" : source, ref, created_here: nowInt() };
}
const bump = (tx: Tx) => tx.execute(sql`insert into kv(k, v) values ('data_version', '1') on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`);

/**
 * Add a place: blank ("here"), or started from a search result. The member's form is what's stored; the source and its
 * id are kept for credit, links and "suggest this fix". A place you already have is returned as it is.
 */
export async function create(uid: string, b: Draft & { source?: Source; ref?: string | null }) {
  const source = (["here", "reference", "fsq_os", "foursquare", "osm", "google"] as const).find((s) => s === (b.source ?? "here"));
  if (!source) throw bad("Source is here, reference, fsq_os, foursquare, osm or google.");
  const ref = str(b.ref, 300);
  let id: string;
  if (source === "fsq_os" || source === "foursquare") { if (!ref || !FSQ_ID.test(ref)) throw bad("That isn't a Foursquare place id."); id = ref; }
  else if (source === "osm") { if (!ref || !OSM_REF.test(ref)) throw bad("That isn't an OpenStreetMap id."); id = `osm:${ref}`; }
  else if (source === "reference") { if (!ref || !QID.test(ref)) throw bad("That isn't a place in the reference."); id = `ia:${ref}`; }
  else { if (source === "google" && (!ref || !GOOGLE_REF.test(ref))) throw bad("That isn't a Google place id."); id = `ia:${randomBytes(6).toString("base64url")}`; }
  const c = clean(b);
  if (!c.cc || !c.city) { const at = await cityAt(c.lat, c.lng); c.cc ??= at?.cc ?? null; c.city ??= at?.name ?? null; }
  const out = await withMember(uid, async (tx) => {
    const have = await queryOne<{ id: string } | undefined>(tx, sql`select id from venues where id = ${id}`);
    if (have) return { id, existing: true };
    await upsertVenue(tx, venueJson(id, c, source, ref));
    await bump(tx);
    return { id, existing: false };
  });
  // Google: only its place id is kept, as the link to the same place on Google Maps
  if (source === "google") await db().execute(sql`insert into gmaps_places(venue_id, place_id, at) values (${id}, ${ref}, ${nowInt()})
    on conflict (venue_id) do update set place_id = excluded.place_id, at = excluded.at`);
  return out;
}

const sourceOf = (id: string, raw: any): Source | "foursquare-sync" => {
  if (id.startsWith("osm:")) return "osm";
  if (raw?.source === "fsq_os" || raw?.source === "places-api" || raw?.source === "foursquare") return raw.source === "fsq_os" ? "fsq_os" : "foursquare";
  if (id.startsWith("ia:")) return raw?.source === "google" ? "google" : /^ia:Q\d+$/.test(id) ? "reference" : "here";
  return "foursquare-sync";   // a venue that came with a Foursquare check-in
};
const parse = (s: unknown) => { try { return typeof s === "string" ? JSON.parse(s) : s ?? null; } catch { return null; } };
const COLS = ["name", "lat", "lng", "address", "city", "postal_code", "cc", "category", "category_id", "url"] as const;

/** One of your places: its details, what you've changed, your visits, and where to see or fix it elsewhere. */
export async function get(uid: string, id: string) {
  const out = await withMember(uid, async (tx) => {
    const v = await queryOne<any>(tx, sql`select id, name, lat, lng, address, city, state, postal_code, cc, country, category, category_id, url, raw, closed,
      (select count(*)::int from checkins k where k.venue_id = venues.id) visits,
      (select min(created_at) from checkins k where k.venue_id = venues.id) first,
      (select max(created_at) from checkins k where k.venue_id = venues.id) last from venues where id = ${id}`);
    if (!v) throw bad("That isn't one of your places.", 404);
    const e = await queryOne<any>(tx, sql`select * from venue_edits where venue_id = ${id}`);
    return { v, e };
  });
  const { v, e } = out, raw = parse(v.raw), source = sourceOf(v.id, raw);
  const edited = e ? COLS.filter((c) => e[c] != null) : [];
  const fsq = FSQ_ID.test(v.id) ? `https://foursquare.com/v/${v.id}` : null;
  const osmRef = v.id.startsWith("osm:") ? v.id.slice(4) : null;
  const osmType = osmRef ? ({ n: "node", w: "way", r: "relation" } as const)[osmRef[0] as "n" | "w" | "r"] : null;
  const gid = (await gmaps.knownIds([v.id])).get(v.id) ?? null;
  return {
    place: { id: v.id, name: v.name, lat: v.lat, lng: v.lng, address: v.address, city: v.city, state: v.state, postal_code: v.postal_code, cc: v.cc,
      country: v.country, category: v.category, category_id: v.category_id, url: v.url, closed: Boolean(v.closed) },
    source, edited, visits: { count: v.visits, first: v.first, last: v.last },
    // the source's own values, for "back to the original" next to each changed field
    original: edited.length && raw ? Object.fromEntries(edited.map((c) => [c, originalOf(raw, c)])) : {},
    links: {
      foursquare: fsq, google: v.lat != null ? gmaps.mapsUrl(v.name ?? "", v.lat, v.lng, gid) : null,
      osm: osmType ? `https://www.openstreetmap.org/${osmType}/${osmRef!.slice(1)}` : null,
    },
    // nothing is sent anywhere: these open the provider's own editor
    suggest: osmType ? { to: "OpenStreetMap", url: `https://www.openstreetmap.org/edit?${osmType}=${osmRef!.slice(1)}` }
      : fsq ? { to: "Foursquare", url: fsq }
      : v.lat != null ? { to: "OpenStreetMap", url: `https://www.openstreetmap.org/edit#map=19/${Number(v.lat).toFixed(5)}/${Number(v.lng).toFixed(5)}`, add: true } : null,
    can_reset: Boolean(e) && source === "foursquare-sync",
    can_delete: v.visits === 0 && source !== "foursquare-sync",
  };
}
function originalOf(raw: any, c: (typeof COLS)[number]) {
  const l = raw.location ?? {}, cat = (raw.categories ?? []).find((x: any) => x.primary) ?? (raw.categories ?? [])[0];
  return ({ name: raw.name, lat: l.lat, lng: l.lng, address: l.address, city: l.city, postal_code: l.postalCode, cc: l.cc,
    category: cat?.name, category_id: cat?.id, url: raw.url } as Record<string, unknown>)[c] ?? null;
}

/**
 * Correct one of your places. Every field you send becomes your own (kept through every re-sync); the rest stay as they
 * are. Your check-ins there, your atlas and your trips follow the place.
 */
export async function edit(uid: string, id: string, b: Draft) {
  const c = clean(b);
  await withMember(uid, async (tx) => {
    const v = await queryOne<any>(tx, sql`select id, raw from venues where id = ${id}`);
    if (!v) throw bad("That isn't one of your places.", 404);
    await tx.execute(sql`insert into venue_edits(venue_id, name, lat, lng, address, city, postal_code, cc, category, category_id, url, updated_at)
      values (${id}, ${c.name}, ${c.lat}, ${c.lng}, ${c.address}, ${c.city}, ${c.postal_code}, ${c.cc}, ${c.category}, ${c.category_id}, ${c.url}, ${nowInt()})
      on conflict (user_id, venue_id) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, address = excluded.address,
        city = excluded.city, postal_code = excluded.postal_code, cc = excluded.cc, category = excluded.category, category_id = excluded.category_id,
        url = excluded.url, updated_at = excluded.updated_at`);
    // apply now; cleared fields (null) fall back to the source's value
    await tx.execute(sql`update venues set name = ${c.name}, lat = ${c.lat}, lng = ${c.lng}, address = ${c.address}, city = ${c.city},
      postal_code = ${c.postal_code}, cc = ${c.cc}, category = ${c.category}, category_id = ${c.category_id}, url = ${c.url} where id = ${id}`);
    const raw = parse(v.raw);
    if (raw) await upsertVenue(tx, raw);   // the source's values fill whatever the member left empty
    await bump(tx);
  });
  return get(uid, id);
}

/** Drop your corrections: the place goes back to the version its source last sent. */
export async function reset(uid: string, id: string) {
  await withMember(uid, async (tx) => {
    const v = await queryOne<any>(tx, sql`select raw from venues where id = ${id}`);
    if (!v) throw bad("That isn't one of your places.", 404);
    await tx.execute(sql`delete from venue_edits where venue_id = ${id}`);
    const raw = parse(v.raw);
    if (raw) {
      await tx.execute(sql`update venues set ${sql.raw([...EDITABLE].filter((c) => c !== "lat" && c !== "lng" && c !== "name").map((c) => `${c} = null`).join(", "))} where id = ${id}`);
      await upsertVenue(tx, raw);
    }
    await bump(tx);
  });
  return get(uid, id);
}

/** Delete a place you added here and never checked in at (synced Foursquare places stay). */
export async function remove(uid: string, id: string) {
  const p = await get(uid, id);
  if (!p.can_delete) throw bad(p.visits.count ? "You've checked in there: remove those check-ins first." : "Places from your Foursquare history stay.", 409);
  await withMember(uid, async (tx) => {
    await tx.execute(sql`delete from venue_edits where venue_id = ${id}`);
    await tx.execute(sql`delete from venues where id = ${id}`);
    await bump(tx);
  });
  await db().execute(sql`delete from gmaps_places where venue_id = ${id} and venue_id like 'ia:%'`);
  return { ok: true };
}

/** Categories to pick from: Foursquare's open taxonomy when it's imported, otherwise the ones in your own places. */
export async function categories(uid: string) {
  try {
    const r: any = await fsqos.categories();
    const rows = (r.categories ?? r.rows ?? r ?? []) as any[];
    if (Array.isArray(rows) && rows.length) return { source: "fsq_os", categories: rows.map((c: any) => ({
      id: c.category_id ?? c.id, name: c.category_name ?? c.name, path: c.category_label ?? c.label ?? null })).filter((c) => c.id && c.name) };
  } catch { /* not imported: fall back */ }
  const mine = await withMember(uid, (tx) => queryRows(tx, sql`select category_id id, category name, count(*)::int n from venues
    where category is not null group by category_id, category order by n desc limit 400`));
  return { source: "yours", categories: mine.map((c: any) => ({ id: c.id, name: c.name, path: null })) };
}
