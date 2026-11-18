/**
 * Object storage: two S3-compatible buckets (Cloudflare R2 by default, any S3 store works).
 *
 *   primary  internetadventurer         everything the site uses: media/, cache/, tiles/ and the recent backups/ (daily,
 *                                       weekly, on-demand, the community roll-ups), all in Standard
 *   backup   internetadventurer-backup  long-term storage only: the monthly and yearly database backups, in a cheaper class
 *                                       (R2 Infrequent Access by default)
 *
 * Like a house and an off-site safe: everyday things live in the house; the safe has its own key, so losing one key never
 * opens both. Inside the primary bucket every object sits under one top-level folder:
 *   media/     photos/<member>/…, stickers/…                  copies of Foursquare images
 *   backups/   database/<backup id>/…, community/<date>…, latest.json
 *   cache/     offline/v1/<member or public>/…                the offline-mode cache (safe to delete; it rebuilds)
 *   tiles/     planet.pmtiles                                 self-hosted Protomaps map tiles
 *   content/   <item>/<sha256>.<ext>                          images uploaded in Admin › Content (logo, icons, social preview)
 *
 * What lives where is split in two:
 *   - keys, only from the environment: S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY for the primary bucket and
 *     BACKUP_S3_ACCESS_KEY_ID / BACKUP_S3_SECRET_ACCESS_KEY for the backup bucket (two separate tokens, each scoped to one bucket);
 *   - everything else (provider, account or endpoint, region, bucket name, storage class) in app_state ("storage_buckets",
 *     "storage_layout"), set in Admin › Backups › Storage.
 * Why the split by age: Infrequent Access bills every object for at least 30 days, and daily backups are pruned after a few
 * days, so short-lived backups are cheaper in Standard; only backups kept for months belong in the cheaper class.
 * The backup bucket takes long-term backups only after a check (write, read, delete) has passed with its own keys, so a typo
 * never loses a backup; until then they stay in the primary bucket. Callers use keys only; this module puts each one in its
 * bucket and still finds it in the other bucket while features/layout.ts moves it there.
 */
import { AwsClient } from "aws4fetch";
import { env, key } from "../env.js";

export type BucketId = "primary" | "backup";
type Provider = "r2" | "s3";
export type StorageClass = "STANDARD" | "STANDARD_IA";
export type Area = "media" | "backups" | "cache" | "tiles" | "places" | "content" | "other";
const AREAS = ["media", "backups", "cache", "tiles", "places", "content"] as const;
export type BucketSettings = { provider: Provider; account: string | null; endpoint: string | null; region: string; bucket: string };
export type Buckets = { primary: BucketSettings; backup: BucketSettings & { enabled: boolean } };
type Layout = { backups: { class: StorageClass }; media: { class: StorageClass } };
export type Check = { ok: boolean; at: number; error?: string | null; fingerprint: string };
export const DEFAULT_LAYOUT: Layout = { backups: { class: "STANDARD_IA" }, media: { class: "STANDARD" } };

/** The environment variables that hold each bucket's keys (the only storage settings kept in the environment). */
export const KEY_NAMES = {
  primary: { id: "S3_ACCESS_KEY_ID", secret: "S3_SECRET_ACCESS_KEY" },
  backup: { id: "BACKUP_S3_ACCESS_KEY_ID", secret: "BACKUP_S3_SECRET_ACCESS_KEY" },
} as const;

// ------------------------------------------------------------------------------------------- the buckets ---
/** The defaults until Admin › Backups › Storage is saved: Cloudflare R2 with no account yet, or, for local development and
 * tests, the S3_ENDPOINT / S3_BUCKET / S3_REGION a container or test points at. */
export function defaults(): Buckets {
  const endpoint = env("S3_ENDPOINT")?.trim() || null, account = null;
  const primary: BucketSettings = { provider: endpoint ? "s3" : "r2", account, endpoint, region: env("S3_REGION") ?? "auto",
    bucket: env("S3_BUCKET") ?? "internetadventurer" };
  return { primary, backup: { ...primary, bucket: "internetadventurer-backup", enabled: true } };
}
/** A bucket's keys (read on use; never kept in module state or returned by any API). */
function keys(b: BucketId) {
  const n = KEY_NAMES[b];
  return { id: key(n.id), secret: key(n.secret) };
}
/** @public Are the keys for a bucket set (names only, for the admin and the setup check)? */
export const hasKeys = (b: BucketId) => { const k = keys(b); return Boolean(k.id && k.secret); };
export const endpointOf = (s: BucketSettings) =>
  s.provider === "r2" ? (s.account ? `https://${s.account}.r2.cloudflarestorage.com` : null) : s.endpoint?.replace(/\/$/, "") || null;

let memo: { at: number; buckets: Buckets; layout: Layout; check: Check | null; longTerm: Set<string> } | null = null;
const settings = (b: BucketId): BucketSettings => (memo?.buckets ?? defaults())[b];
const ready = (b: BucketId) => Boolean(endpointOf(settings(b)) && settings(b).bucket && hasKeys(b));
/** The primary bucket can be used (endpoint, bucket and keys known). */
export const configured = () => ready("primary");
export const bucketName = (b: BucketId) => settings(b).bucket || null;
/** What a successful backup check was made against: a changed setting or key means checking again. */
export const fingerprint = () => { const s = settings("backup"); return [endpointOf(s), s.bucket, s.region, keys("backup").id ?? ""].join("|"); };

async function state() {
  if (memo && Date.now() - memo.at < 30_000) return memo;
  const { stateGet } = await import("./settings.js");
  const get = <T,>(k: string, d: T) => stateGet<T>(k, d).catch(() => d);
  const d = defaults();
  const [b, l, check, long] = await Promise.all([get<Partial<Buckets>>("storage_buckets", {}), get<any>("storage_layout", {}),
    get<Check | null>("storage_backup_check", null), get<string[]>(LONG_TERM, [])]);
  memo = { at: Date.now(),
    buckets: { primary: { ...d.primary, ...(b.primary ?? {}) }, backup: { ...d.backup, ...(b.backup ?? {}) } },
    layout: { backups: { class: l.backups?.class ?? DEFAULT_LAYOUT.backups.class }, media: { class: l.media?.class ?? DEFAULT_LAYOUT.media.class } },
    check, longTerm: new Set(long) };
  return memo;
}
/** The database backups kept for the long term (monthly and yearly), by id: these, and only these, go to the backup bucket. */
const LONG_TERM = "storage_long_term";
/** @public (archive) Record which backups are long-term (the archive keeps this in step with the backup tags). */
export async function setLongTerm(ids: string[]) {
  const { stateSet } = await import("./settings.js");
  await stateSet(LONG_TERM, [...new Set(ids)].sort());
  memo = null;
}

export const layout = async () => (await state()).layout;
export const buckets = async () => (await state()).buckets;
export const backupCheck = async () => (await state()).check;
/** Drop the cached settings (after a save, and in tests). */
export const forget = () => { memo = null; };
/** The backup bucket takes long-term backups: it is enabled, its keys are set and a check passed with the current settings. */
export async function backupActive() {
  const s = await state();
  return s.buckets.backup.enabled && ready("backup") && Boolean(s.check?.ok && s.check.fingerprint === fingerprint());
}
/** Buckets that can be read right now (the backup bucket as soon as its keys work, even when not taking new backups). */
async function readable(): Promise<BucketId[]> { await state(); return ready("backup") ? ["primary", "backup"] : ["primary"]; }

const clients = new Map<string, AwsClient>();
function aws(b: BucketId) {
  const k = keys(b), region = settings(b).region || "auto", id = `${b}|${k.id}|${region}`;
  if (!clients.has(id)) clients.set(id, new AwsClient({ accessKeyId: k.id!, secretAccessKey: k.secret!, service: "s3", region }));
  return clients.get(id)!;
}
const enc = (key: string) => key.split("/").map(encodeURIComponent).join("/");
const url = (b: BucketId, key = "") => `${endpointOf(settings(b))}/${settings(b).bucket}/${enc(key)}`;
async function ok(r: Response, what: string) {
  if (!r.ok) throw new Error(`storage ${what} failed: ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return r;
}
/** Do the two buckets share an endpoint and keys (so a copy between them is one server-side request)? */
const sameAccount = () => endpointOf(settings("primary")) === endpointOf(settings("backup")) && keys("primary").id === keys("backup").id;

// ---------------------------------------------------------------------------------------------- the map ---
export const areaOf = (key: string): Area => (AREAS as readonly string[]).includes(key.split("/")[0]) ? (key.split("/")[0] as Area) : "other";

/** Which bucket and storage class a key goes to. Everything is in the primary bucket in Standard except the
 * long-term backups: Infrequent Access has a 30-day minimum and retrieval fees, wrong for anything rewritten, read often or
 * deleted within weeks (cache, tiles, daily and weekly backups). */
export async function place(key: string): Promise<{ bucket: BucketId; cls: StorageClass }> {
  const s = await state(), area = areaOf(key);
  if (area === "backups") {
    const id = key.match(/^backups\/database\/([^/]+)\//)?.[1];
    return id && s.longTerm.has(id) && (await backupActive()) ? { bucket: "backup", cls: s.layout.backups.class } : { bucket: "primary", cls: "STANDARD" };
  }
  const l = s.layout;
  if (area === "media") return { bucket: "primary", cls: l.media.class };
  return { bucket: "primary", cls: "STANDARD" };
}

// -------------------------------------------------------------------------------------------- raw calls ---
async function rawPut(b: BucketId, key: string, body: Uint8Array | string, type: string, cls: StorageClass) {
  await ok(await aws(b).fetch(url(b, key), { method: "PUT", body: body as BodyInit,
    headers: { "Content-Type": type, ...(cls !== "STANDARD" ? { "x-amz-storage-class": cls } : {}) } }), `put ${key}`);
}
async function rawGet(b: BucketId, key: string): Promise<Response | null> {
  const r = await aws(b).fetch(url(b, key));
  if (r.status === 404) return null;
  return ok(r, `get ${key}`);
}
/** Size and ETag of one object, or null when it isn't there. */
export async function rawHead(b: BucketId, key: string): Promise<{ size: number; etag: string } | null> {
  const r = await aws(b).fetch(url(b, key), { method: "HEAD" });
  if (r.status === 404) return null;
  await ok(r, `head ${key}`);
  return { size: Number(r.headers.get("content-length") ?? -1), etag: (r.headers.get("etag") ?? "").replace(/"/g, "") };
}
export async function rawDel(b: BucketId, key: string) {
  const r = await aws(b).fetch(url(b, key), { method: "DELETE" });
  if (!r.ok && r.status !== 404) await ok(r, `delete ${key}`);
}
/** Every object under a prefix in one bucket (ListObjectsV2, paged). */
export async function rawList(b: BucketId, prefix: string): Promise<{ key: string; size: number; cls: string; at: number }[]> {
  const out: { key: string; size: number; cls: string; at: number }[] = [];
  let token: string | null = null;
  do {
    const q: URLSearchParams = new URLSearchParams({ "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) });
    const xml: string = await (await ok(await aws(b).fetch(`${url(b).replace(/\/$/, "")}?${q}`), `list ${prefix}`)).text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = m[1].match(/<Key>([\s\S]*?)<\/Key>/)?.[1] ?? "";
      out.push({ key: key.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'"),
        size: Number(m[1].match(/<Size>(\d+)<\/Size>/)?.[1] ?? 0), cls: m[1].match(/<StorageClass>([\s\S]*?)<\/StorageClass>/)?.[1] ?? "STANDARD",
        at: Math.floor(Date.parse(m[1].match(/<LastModified>([\s\S]*?)<\/LastModified>/)?.[1] ?? "") / 1000) || 0 });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] ?? null : null;
  } while (token);
  return out;
}
/** Multipart uploads that were started and never finished or aborted (S3 ListMultipartUploads; any S3 store). */
export async function rawUploads(b: BucketId): Promise<{ key: string; id: string; at: number }[]> {
  const out: { key: string; id: string; at: number }[] = [];
  let marker: { key: string; id: string } | null = null;
  do {
    const q = new URLSearchParams({ uploads: "", ...(marker ? { "key-marker": marker.key, "upload-id-marker": marker.id } : {}) });
    const xml: string = await (await ok(await aws(b).fetch(`${url(b).replace(/\/$/, "")}?${q}`.replace("uploads=", "uploads")), "list uploads")).text();
    for (const m of xml.matchAll(/<Upload>([\s\S]*?)<\/Upload>/g))
      out.push({ key: m[1].match(/<Key>([\s\S]*?)<\/Key>/)?.[1] ?? "", id: m[1].match(/<UploadId>([\s\S]*?)<\/UploadId>/)?.[1] ?? "",
        at: Math.floor(Date.parse(m[1].match(/<Initiated>([\s\S]*?)<\/Initiated>/)?.[1] ?? "") / 1000) || 0 });
    marker = /<IsTruncated>true<\/IsTruncated>/.test(xml)
      ? { key: xml.match(/<NextKeyMarker>([\s\S]*?)<\/NextKeyMarker>/)?.[1] ?? "", id: xml.match(/<NextUploadIdMarker>([\s\S]*?)<\/NextUploadIdMarker>/)?.[1] ?? "" } : null;
  } while (marker?.key);
  return out;
}
export async function rawAbortUpload(b: BucketId, key: string, id: string) {
  const r = await aws(b).fetch(`${url(b, key)}?uploadId=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) await ok(r, `abort ${key}`);
}
/** Can a copy between these two places be one server-side request? (Same bucket, or both buckets on one account and key.) */
export const serverSide = (from: BucketId, to: BucketId) => from === to || sameAccount();
/** Copy one object (server-side when possible; else read and write, which the move limits to objects that fit in memory). */
export async function rawCopy(from: { bucket: BucketId; key: string }, to: { bucket: BucketId; key: string }, cls: StorageClass) {
  if (serverSide(from.bucket, to.bucket)) {
    const r = await aws(to.bucket).fetch(url(to.bucket, to.key), { method: "PUT",
      headers: { "x-amz-copy-source": `/${settings(from.bucket).bucket}/${enc(from.key)}`, ...(cls !== "STANDARD" ? { "x-amz-storage-class": cls } : {}) } });
    if (r.ok) return;
  }
  const src = await rawGet(from.bucket, from.key);
  if (!src) throw new Error(`storage copy: ${from.key} is gone`);
  await rawPut(to.bucket, to.key, new Uint8Array(await src.arrayBuffer()), src.headers.get("content-type") ?? "application/octet-stream", cls);
}
/** Is the copy the same object as the original (same size, and the same ETag when both are single-part)? */
export async function sameObject(a: { bucket: BucketId; key: string }, b: { bucket: BucketId; key: string }) {
  const [x, y] = await Promise.all([rawHead(a.bucket, a.key), rawHead(b.bucket, b.key)]);
  if (!x || !y || x.size !== y.size) return false;
  return x.etag.includes("-") || y.etag.includes("-") || !x.etag || !y.etag ? true : x.etag === y.etag;
}
/**
 * Check a bucket with its own keys: write a small object, read it back, delete it. Never throws; the error says what failed.
 * @public (admin and the scheduler)
 */
export async function probe(b: BucketId): Promise<{ ok: boolean; error: string | null }> {
  await state();
  if (!endpointOf(settings(b))) return { ok: false, error: settings(b).provider === "r2" ? "The Cloudflare account id is missing." : "The endpoint is missing." };
  if (!hasKeys(b)) return { ok: false, error: `Set ${KEY_NAMES[b].id} and ${KEY_NAMES[b].secret} in the environment.` };
  const key = `.ia-check/${Date.now()}`;
  try {
    await rawPut(b, key, "ok", "text/plain", "STANDARD");
    const r = await rawGet(b, key);
    if ((await r?.text()) !== "ok") throw new Error("the object read back was different");
    await rawDel(b, key);
    return { ok: true, error: null };
  } catch (e: any) {
    return { ok: false, error: String(e?.message ?? e).slice(0, 300) };
  }
}

/**
 * Stream part of a map tiles file for /tiles/ from the primary bucket's tiles/ folder. Range and conditional headers pass
 * through, so the 206 answers come straight from the bucket. Nothing is buffered.
 */
export async function tilesFetch(name: string, headers: Headers): Promise<Response> {
  await state();
  const pass = new Headers();
  for (const h of ["range", "if-none-match", "if-match", "if-modified-since"]) { const v = headers.get(h); if (v) pass.set(h, v); }
  return aws("primary").fetch(url("primary", `tiles/${name}`), { headers: pass });
}

/** Bytes [start, end) of an object in the primary bucket: the places/ Parquet files are read a few row groups at a time. */
export async function readRange(key: string, start: number, end: number): Promise<ArrayBuffer> {
  await state();
  const r = await ok(await aws("primary").fetch(url("primary", key), { headers: { range: `bytes=${start}-${end - 1}` } }), `get ${key}`);
  return r.arrayBuffer();
}
export const primarySize = async (key: string) => { await state(); return (await rawHead("primary", key))?.size ?? null; };

// ---------------------------------------------------------------------------------------- the interface ---
export async function put(key: string, body: Uint8Array | string, type = "application/octet-stream") {
  const p = await place(key);
  await rawPut(p.bucket, key, body, type, p.cls);
}
/** An object by its key: where the layout says it lives, else the other bucket (while a move between them runs). */
export async function get(key: string): Promise<Response | null> {
  const p = await place(key);
  const hit = await rawGet(p.bucket, key);
  if (hit) return hit;
  for (const b of await readable()) if (b !== p.bucket) { const r = await rawGet(b, key); if (r) return r; }
  return null;
}
/** BucketId each object under a prefix actually is (bucket and class), across both buckets. */
async function locate(prefix: string) {
  const seen = new Map<string, { key: string; size: number; bucket: BucketId; stored: string; cls: string }>();
  for (const b of await readable())
    for (const o of await rawList(b, prefix)) {
      if (o.key.startsWith(".ia-check/")) continue;
      const prev = seen.get(o.key);
      if (!prev || b === (await place(o.key)).bucket) seen.set(o.key, { key: o.key, size: o.size, bucket: b, stored: o.key, cls: o.cls });   // where it belongs wins
    }
  return [...seen.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
/** Every object under a logical prefix, by logical key (wherever it is stored right now). */
export async function list(prefix: string): Promise<{ key: string; size: number }[]> {
  return (await locate(prefix)).map(({ key, size }) => ({ key, size }));
}
/** BucketId everything is stored, for the inventory and the move (bucket, stored key, class). */
export const inventory = (prefix = "") => locate(prefix);
/** @public (layout) The buckets to look through. */
export const readableBuckets = readable;
export async function delPrefix(prefix: string) {
  for (const b of await readable()) for (const o of await rawList(b, prefix)) await rawDel(b, o.key);
}
