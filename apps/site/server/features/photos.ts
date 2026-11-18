/**
 * Linked photo libraries: Immich and PhotoPrism. Originals stay in the member's library. We read each item's time and
 * location: the location becomes a point in their history (filling gaps between check-ins), the item a photo on their
 * timeline that opens in their library. For Immich we also keep a small thumbnail on R2.
 *
 * The library's API key is sealed at rest. We only call addresses that resolve to public IPs (a member can't point us
 * at our own network). Each sync runs for a bounded time and resumes from its cursor.
 */
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryRows, withMember } from "../db/client.js";
import { imports, photoSources, photos } from "../db/schema.js";
import { env } from "../env.js";
import { ingest, type Point } from "./points.js";
import { seal, unseal } from "./seal.js";
import * as storage from "./storage.js";

export const PHOTO_KINDS = ["immich", "photoprism"] as const;
type Kind = (typeof PHOTO_KINDS)[number];
const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 | 409 | 502 = 400) => new HTTPException(s, { message: m });
const srcOf = (id: string) => `import:ph_${id}`;   // photo points live under an import, so removing a library reuses its purge

// ------------------------------------------------------------------------------------------- safe outbound calls
const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^f[cd]/i, /^fe80/i, /^::ffff:(10|127|192\.168|169\.254)\./i];
async function safeBase(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw bad("Give the library's web address, like https://photos.example.com."); }
  const allowPrivate = env("PHOTOS_ALLOW_PRIVATE") === "1";
  if (u.protocol !== "https:" && !(allowPrivate && u.protocol === "http:")) throw bad("Use the library's https:// address.");
  if (u.username || u.password) throw bad("Leave the user name out of the address; use an API key.");
  if (!allowPrivate) {
    const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true }).catch(() => []);
    if (!addrs.length) throw bad(`We couldn't find ${u.hostname}.`);
    if (addrs.some((a) => PRIVATE.some((r) => r.test(a.address)))) throw bad("That address is on a private network; we can only reach libraries on the internet.");
  }
  return u.origin + u.pathname.replace(/\/+$/, "");
}
async function call(base: string, path: string, kind: Kind, key: string, init: RequestInit = {}, ms = 15_000) {
  const headers: Record<string, string> = { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(kind === "immich" ? { "x-api-key": key } : { Authorization: `Bearer ${key}` }) };
  const r = await fetch(`${base}${path}`, { ...init, headers, redirect: "manual", signal: AbortSignal.timeout(ms) }).catch(() => null);
  if (!r) throw bad("The library didn't answer.", 502);
  if (r.status === 401 || r.status === 403) throw bad("The library refused the API key.", 502);
  if (r.status >= 300) throw bad(`The library answered ${r.status}.`, 502);
  return r;
}

// ---------------------------------------------------------------------------------------------------- linking
export async function connect(uid: string, b: { kind?: string; url?: string; key?: string }) {
  if (!(PHOTO_KINDS as readonly string[]).includes(String(b.kind))) throw bad(`Kind is ${PHOTO_KINDS.join(" or ")}.`);
  const kind = b.kind as Kind, key = String(b.key ?? "").trim();
  if (key.length < 8) throw bad("Paste an API key from the library.");
  const base = await safeBase(String(b.url ?? ""));
  // check the key works before keeping it
  await call(base, kind === "immich" ? "/api/users/me" : "/api/v1/photos?count=1", kind, key);
  const id = randomBytes(6).toString("hex");
  await withMember(uid, async (tx) => {
    await tx.insert(photoSources).values({ userId: uid, id, kind, baseUrl: base, secret: seal("photo-key", key), createdAt: now() });
    await tx.insert(imports).values({ userId: uid, id: `ph_${id}`, kind: "photos", name: `${kind === "immich" ? "Immich" : "PhotoPrism"} (${new URL(base).host})`, createdAt: now() });
  });
  return { id, kind, host: new URL(base).host };
}

export const sources = (uid: string) => withMember(uid, (tx) => queryRows(tx, sql`select id, kind, base_url, state, error, items, created_at, synced_at
  from photo_sources where user_id = ${uid} order by created_at`)).then((rs) => rs.map((r) => ({ ...r, host: r.base_url ? new URL(r.base_url).host : null, base_url: undefined })));

/** Unlink: the library's photos, thumbnails and the points they gave go; the library itself is untouched. */
export async function disconnect(uid: string, id: string) {
  const r = await withMember(uid, (tx) => tx.delete(photoSources).where(and(eq(photoSources.userId, uid), eq(photoSources.id, id))).returning({ id: photoSources.id }));
  if (!r.length) throw bad("No such library.", 404);
  await withMember(uid, (tx) => tx.delete(photos).where(and(eq(photos.userId, uid), eq(photos.sourceId, id))));
  await (await import("./imports.js")).remove(uid, `ph_${id}`).catch(() => null);
  if (storage.configured()) await storage.delPrefix(`photos/${uid}/${id}/`).catch(() => null);
  return { ok: true };
}

// -------------------------------------------------------------------------------------------------- syncing
type Item = { remoteId: string; takenAt: number; lat: number | null; lng: number | null; city: string | null; cc: string | null; openUrl: string; thumb?: string };
const sec = (s: unknown) => { const t = Date.parse(String(s ?? "")); return Number.isFinite(t) ? Math.floor(t / 1000) : null; };
const coord = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v !== 0 ? v : null);

async function page(kind: Kind, base: string, key: string, cursor: string | null): Promise<{ items: Item[]; next: string | null }> {
  if (kind === "immich") {
    const p = Number(cursor ?? 1);
    const r = await (await call(base, "/api/search/metadata", kind, key, { method: "POST", body: JSON.stringify({ page: p, size: 250, withExif: true, order: "asc" }) })).json();
    const items = (r.assets?.items ?? []).map((a: any): Item | null => {
      const t = sec(a.localDateTime ?? a.fileCreatedAt); if (t == null) return null;
      return { remoteId: String(a.id), takenAt: t, lat: coord(a.exifInfo?.latitude), lng: coord(a.exifInfo?.longitude), city: a.exifInfo?.city ?? null,
        cc: null, openUrl: `${base}/photos/${a.id}`, thumb: `/api/assets/${a.id}/thumbnail?size=thumbnail` };
    }).filter(Boolean) as Item[];
    return { items, next: r.assets?.nextPage ? String(r.assets.nextPage) : null };
  }
  const off = Number(cursor ?? 0);
  const r = await (await call(base, `/api/v1/photos?count=500&offset=${off}&order=oldest&merged=true`, kind, key)).json();
  const items = (Array.isArray(r) ? r : []).map((p: any): Item | null => {
    const t = sec(p.TakenAt ?? p.TakenAtLocal); if (t == null) return null;
    return { remoteId: String(p.UID), takenAt: t, lat: coord(p.Lat), lng: coord(p.Lng), city: p.PlaceCity ?? null, cc: p.PlaceCountry && p.PlaceCountry !== "zz" ? String(p.PlaceCountry).toUpperCase() : null,
      openUrl: `${base}/library/browse?view=cards&q=uid:${p.UID}` };
  }).filter(Boolean) as Item[];
  return { items, next: Array.isArray(r) && r.length === 500 ? String(off + 500) : null };
}

/** Read new items for a while, then stop; the next sync picks up from the cursor. */
export async function sync(uid: string, id: string, budgetMs = 30_000) {
  const [s] = await withMember(uid, (tx) => queryRows(tx, sql`select * from photo_sources where user_id = ${uid} and id = ${id}`));
  if (!s) throw bad("No such library.", 404);
  if (s.kind === "upload") throw bad("Uploads have nothing to sync: add more photos instead.", 409);
  const end = Date.now() + budgetMs, key = unseal("photo-key", s.secret), kind = s.kind as Kind;
  let cursor: string | null = s.cursor, added = 0, thumbs = 0, done = false;
  try {
    while (Date.now() < end - 5_000) {
      const { items, next } = await page(kind, s.base_url, key, cursor);
      const ps: Point[] = items.filter((i) => i.lat != null && i.lng != null).map((i) => ({ t: i.takenAt, lat: i.lat!, lng: i.lng! }));
      if (ps.length) await ingest(uid, srcOf(id), null, ps);
      // thumbnails for Immich, while time allows
      for (const i of items) {
        let thumbKey: string | null = null;
        if (i.thumb && storage.configured() && Date.now() < end - 3_000) {
          const r = await call(s.base_url, i.thumb, kind, key, {}, 8_000).catch(() => null);
          const type = r?.headers.get("content-type") ?? "";
          if (r && /^image\/(jpeg|webp|png)$/.test(type)) {
            const bytes = new Uint8Array(await r.arrayBuffer());
            if (bytes.length <= 300_000) { thumbKey = `photos/${uid}/${id}/${i.remoteId}`; await storage.put(thumbKey, bytes, type); thumbs++; }
          }
        }
        await withMember(uid, (tx) => tx.insert(photos).values({ userId: uid, sourceId: id, remoteId: i.remoteId, takenAt: i.takenAt, lat: i.lat, lng: i.lng,
          city: i.city, cc: i.cc, thumbKey, openUrl: i.openUrl }).onConflictDoUpdate({ target: [photos.userId, photos.sourceId, photos.remoteId],
          set: { takenAt: i.takenAt, lat: i.lat, lng: i.lng, city: i.city, cc: i.cc, openUrl: i.openUrl, ...(thumbKey ? { thumbKey } : {}) } }));
        added++;
      }
      if (!next) { done = true; break; }
      cursor = next;
    }
    await withMember(uid, (tx) => tx.execute(sql`update photo_sources set cursor = ${done ? null : cursor}, state = 'ok', error = null, synced_at = ${now()},
      items = (select count(*) from photos where user_id = ${uid} and source_id = ${id}) where user_id = ${uid} and id = ${id}`));
    await withMember(uid, (tx) => tx.execute(sql`update imports set state = 'done', added = (select count(*) from photos where user_id = ${uid} and source_id = ${id} and lat is not null),
      first_t = (select min(taken_at) from photos where user_id = ${uid} and source_id = ${id}), last_t = (select max(taken_at) from photos where user_id = ${uid} and source_id = ${id}),
      finished_at = ${now()} where user_id = ${uid} and id = ${`ph_${id}`} and state <> 'deleting'`));
    await markDuplicates(uid);
    return { added, thumbnails: thumbs, done };
  } catch (e: any) {
    await withMember(uid, (tx) => tx.execute(sql`update photo_sources set state = 'error', error = ${String(e?.message ?? e).slice(0, 200)}, cursor = ${cursor} where user_id = ${uid} and id = ${id}`));
    throw e;
  }
}

/** Your photos in a time range, for the timeline (thumbnails through our own address, never the library's). */
export const list = (uid: string, from: number, to: number) => withMember(uid, (tx) => queryRows(tx, sql`select source_id, remote_id, taken_at, lat, lng, city, cc,
  thumb_key is not null has_thumb, open_url from photos where user_id = ${uid} and duplicate_of is null and taken_at between ${from} and ${to} order by taken_at limit 500`))
  .then((rs) => rs.map(({ has_thumb, ...r }) => ({ ...r, thumb: has_thumb ? `/api/v1/photo-libraries/thumb/${r.source_id}/${encodeURIComponent(r.remote_id)}` : null })));

export async function thumb(uid: string, source: string, remote: string) {
  const [p] = await withMember(uid, (tx) => queryRows(tx, sql`select thumb_key from photos where user_id = ${uid} and source_id = ${source} and remote_id = ${remote}`));
  if (!p?.thumb_key) return null;
  return storage.get(p.thumb_key);
}

// ------------------------------------------------------------------------------------------------- uploads
/**
 * Uploads: photos from your devices or a Google Photos Takeout export. The browser reads each file's time and GPS
 * (EXIF, or Takeout's .json sidecar), makes a small thumbnail and sends only those; the original never leaves the device.
 * Items are keyed by the file's SHA-256, so the same photo uploaded twice is one item.
 */
async function uploadsSource(uid: string) {
  const [s] = await withMember(uid, (tx) => queryRows(tx, sql`select id from photo_sources where user_id = ${uid} and kind = 'upload' limit 1`));
  if (s) return s.id as string;
  const id = randomBytes(6).toString("hex");
  await withMember(uid, async (tx) => {
    await tx.insert(photoSources).values({ userId: uid, id, kind: "upload", baseUrl: "", secret: "", createdAt: now() });
    await tx.insert(imports).values({ userId: uid, id: `ph_${id}`, kind: "photos", name: "Your photo uploads", createdAt: now() });
  });
  return id;
}

type Upload = { id?: string; taken_at?: number; lat?: number | null; lng?: number | null; from?: string };
export async function addUploads(uid: string, items: unknown) {
  if (!Array.isArray(items) || !items.length || items.length > 500) throw bad("Send 1 to 500 photos at a time.");
  const source = await uploadsSource(uid);
  const rows = (items as Upload[]).filter((i) => /^[0-9a-f]{64}$/.test(String(i.id)) && Number.isFinite(i.taken_at) && i.taken_at! > 0 && i.taken_at! < now() + 86400)
    .map((i) => ({ remoteId: String(i.id), takenAt: Math.round(i.taken_at!), lat: coord(i.lat), lng: coord(i.lng) }))
    .map((r) => (r.lat != null && r.lng != null && Math.abs(r.lat) <= 90 && Math.abs(r.lng) <= 180 ? r : { ...r, lat: null, lng: null }));
  if (!rows.length) throw bad("None of these had a date we could read.");
  await withMember(uid, (tx) => tx.insert(photos).values(rows.map((r) => ({ userId: uid, sourceId: source, ...r, openUrl: null })))
    .onConflictDoUpdate({ target: [photos.userId, photos.sourceId, photos.remoteId], set: { takenAt: sql`excluded.taken_at`, lat: sql`excluded.lat`, lng: sql`excluded.lng` } }));
  const ps: Point[] = rows.filter((r) => r.lat != null).map((r) => ({ t: r.takenAt, lat: r.lat!, lng: r.lng! }));
  if (ps.length) await ingest(uid, srcOf(source), null, ps);
  await refreshCounts(uid, source);
  const dup = await markDuplicates(uid);
  return { source, added: rows.length, located: ps.length, skipped: items.length - rows.length, duplicates: dup };
}

export async function putThumb(uid: string, remoteId: string, bytes: Uint8Array, type: string) {
  if (!storage.configured()) throw bad("Thumbnails need object storage, which isn't set up on this server.", 409);
  if (!/^image\/(webp|jpeg)$/.test(type) || bytes.length > 100_000) throw bad("Send a WebP or JPEG thumbnail of at most 100 KB.");
  const [s] = await withMember(uid, (tx) => queryRows(tx, sql`select p.source_id from photos p join photo_sources s on s.user_id = p.user_id and s.id = p.source_id
    where p.user_id = ${uid} and s.kind = 'upload' and p.remote_id = ${remoteId}`));
  if (!s) throw bad("Send the photo's details first.", 404);
  const key = `photos/${uid}/${s.source_id}/${remoteId}`;
  await storage.put(key, bytes, type);
  await withMember(uid, (tx) => tx.execute(sql`update photos set thumb_key = ${key} where user_id = ${uid} and source_id = ${s.source_id} and remote_id = ${remoteId}`));
  return { ok: true };
}

async function refreshCounts(uid: string, id: string) {
  await withMember(uid, (tx) => tx.execute(sql`update photo_sources set synced_at = ${now()}, items = (select count(*) from photos where user_id = ${uid} and source_id = ${id})
    where user_id = ${uid} and id = ${id}`));
  await withMember(uid, (tx) => tx.execute(sql`update imports set state = 'done', added = (select count(*) from photos where user_id = ${uid} and source_id = ${id} and lat is not null),
    first_t = (select min(taken_at) from photos where user_id = ${uid} and source_id = ${id}), last_t = (select max(taken_at) from photos where user_id = ${uid} and source_id = ${id}),
    finished_at = ${now()} where user_id = ${uid} and id = ${`ph_${id}`} and state <> 'deleting'`));
}

// ---------------------------------------------------------------------------------------------- duplicates
/** The same photo in two places (a library and an upload, or two libraries): same moment within 2 s and, where both
 * have a location, within about 50 m. The copy found later points at the first; lists show the first only. */
async function markDuplicates(uid: string) {
  const r = await withMember(uid, (tx) => tx.execute(sql`update photos p set duplicate_of = q.source_id || '/' || q.remote_id from photos q
    where p.user_id = ${uid} and q.user_id = ${uid} and p.duplicate_of is null and q.duplicate_of is null and q.source_id <> p.source_id and q.rid < p.rid
      and abs(p.taken_at - q.taken_at) <= 2 and (p.lat is null or q.lat is null or (abs(p.lat - q.lat) < 0.0005 and abs(p.lng - q.lng) < 0.0005))`));
  return r.rowCount ?? 0;
}

// ------------------------------------------------------------------------------------- memories, near, search
const shape = (r: any) => ({ source_id: r.source_id, remote_id: r.remote_id, taken_at: r.taken_at, lat: r.lat, lng: r.lng, city: r.city, cc: r.cc, open_url: r.open_url,
  thumb: r.thumb_key ? `/api/v1/photo-libraries/thumb/${r.source_id}/${encodeURIComponent(r.remote_id)}` : null });

/** On this day in earlier years, and a year or more ago near where you were last. */
export async function memories(uid: string) {
  return withMember(uid, async (tx) => {
    const today = new Date().toISOString().slice(5, 10), year = new Date().getUTCFullYear();
    const onThisDay = await queryRows(tx, sql`select * from photos where user_id = ${uid} and duplicate_of is null
      and to_char(to_timestamp(taken_at) at time zone 'UTC', 'MM-DD') = ${today} and extract(year from to_timestamp(taken_at) at time zone 'UTC') < ${year}
      order by taken_at desc limit 48`);
    const byYear = new Map<number, any[]>();
    for (const r of onThisDay) { const y = new Date(r.taken_at * 1000).getUTCFullYear(); byYear.set(y, [...(byYear.get(y) ?? []), shape(r)].slice(0, 12)); }
    const [here] = await queryRows(tx, sql`select lat, lng from (select lat, lng, t from points where flag is null
      union all select v.lat, v.lng, k.created_at t from checkins k join venues v on v.id = k.venue_id where v.lat is not null) x order by t desc limit 1`);
    const near = here ? await queryRows(tx, sql`select * from photos where user_id = ${uid} and duplicate_of is null and lat between ${here.lat - 0.01} and ${here.lat + 0.01}
      and lng between ${here.lng - 0.015} and ${here.lng + 0.015} and taken_at < ${now() - 300 * 86400} order by taken_at desc limit 12`) : [];
    return { on_this_day: [...byYear.entries()].map(([y, items]) => ({ year: y, years_ago: year - y, items })), here_before: near.map(shape) };
  });
}

/** Your photos within a radius of a point (place pages, the map). */
export async function near(uid: string, lat: number, lng: number, radiusM = 500) {
  if (![lat, lng].every(Number.isFinite)) throw bad("Give lat and lng.");
  const r = Math.min(20_000, Math.max(50, radiusM)), dLat = r / 111_200, dLng = r / (111_200 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return withMember(uid, (tx) => queryRows(tx, sql`select * from photos where user_id = ${uid} and duplicate_of is null and lat between ${lat - dLat} and ${lat + dLat}
    and lng between ${lng - dLng} and ${lng + dLng} order by taken_at desc limit 60`)).then((rs) => rs.map(shape));
}

/** Search by what's in a photo: asks each linked Immich library (it runs the image model), then shows our records. */
export async function search(uid: string, q: string) {
  const query = q.trim().slice(0, 100);
  if (query.length < 2) throw bad("Say what to look for.");
  const libs = await withMember(uid, (tx) => queryRows(tx, sql`select id, base_url, secret from photo_sources where user_id = ${uid} and kind = 'immich' and state <> 'error'`));
  if (!libs.length) return { results: [], note: "Searching by what's in a photo needs a linked Immich library." };
  const results: any[] = [];
  for (const l of libs) {
    const r = await call(l.base_url, "/api/search/smart", "immich", unseal("photo-key", l.secret), { method: "POST", body: JSON.stringify({ query, size: 60 }) }).then((x) => x.json()).catch(() => null);
    const ids = (r?.assets?.items ?? []).map((a: any) => String(a.id));
    if (!ids.length) continue;
    const rows = await withMember(uid, (tx) => queryRows(tx, sql`select * from photos where user_id = ${uid} and source_id = ${l.id}
      and remote_id in (${sql.join(ids.map((i: string) => sql`${i}`), sql`, `)})`));
    const order = new Map(ids.map((id: string, i: number) => [id, i]));
    results.push(...rows.sort((a, b) => Number(order.get(a.remote_id) ?? 0) - Number(order.get(b.remote_id) ?? 0)).map(shape));
  }
  return { results, note: results.length ? null : "Nothing found. Only photos already read from your library are searchable here." };
}
