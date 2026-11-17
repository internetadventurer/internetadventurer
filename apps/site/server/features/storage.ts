/**
 * Object storage: two S3-compatible buckets (Cloudflare R2 by default, any S3 store works).
 *
 *   primary  internetadventurer         the site's own data: media/, cache/, tiles/ (and backups/ until a backup bucket is ready)
 *   backup   internetadventurer-backup  long-term backups/, in a cheaper storage class (R2 Infrequent Access by default)
 *
 * Like a house and an off-site safe: everyday things live in the house; the safe has its own key, so losing one key never
 * opens both. Inside the primary bucket every object sits under one top-level folder:
 *   media/     photos/<member>/…, stickers/…                  copies of Foursquare images
 *   backups/   database/<backup id>/…, community/<date>…, latest.json
 *   cache/     offline/v1/<member or public>/…                the offline-mode cache (safe to delete; it rebuilds)
 *   tiles/     planet.pmtiles                                 self-hosted Protomaps map tiles
 *
 * What lives where is split in two:
 *   - keys, only from the environment: S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY for the primary bucket and
 *     BACKUP_S3_ACCESS_KEY_ID / BACKUP_S3_SECRET_ACCESS_KEY for the backup bucket (two separate tokens, each scoped to one bucket);
 *   - everything else (provider, account or endpoint, region, bucket name, storage class) in app_state ("storage_buckets",
 *     "storage_layout"), set in Admin › Backups › Storage. Until it is saved, the defaults come from how things run today.
 * The backup bucket takes backups only after a check (write, read, delete) has passed with its own keys, so a typo never
 * loses a backup; until then backups stay in the primary bucket. Callers always use logical keys; this module puts each one
 * in its bucket and still finds objects at their old paths or in the other bucket while features/layout.ts moves them.
 */
import { AwsClient } from "aws4fetch";
import { env } from "../env.js";

export type BucketId = "primary" | "backup";
type Provider = "r2" | "s3";
export type StorageClass = "STANDARD" | "STANDARD_IA";
export type Area = "media" | "backups" | "cache" | "tiles" | "other";
const AREAS = ["media", "backups", "cache", "tiles"] as const;
export type BucketSettings = { provider: Provider; account: string | null; endpoint: string | null; region: string; bucket: string };
export type Buckets = { primary: BucketSettings; backup: BucketSettings & { enabled: boolean } };
type Layout = { backups: { class: StorageClass }; media: { class: StorageClass } };
export type Check = { ok: boolean; at: number; error?: string | null; fingerprint: string };
export const DEFAULT_LAYOUT: Layout = { backups: { class: "STANDARD_IA" }, media: { class: "STANDARD" } };

/** The environment variables that hold each bucket's keys (the only storage settings kept in the environment). */
export const KEY_NAMES = {
  primary: { id: "S3_ACCESS_KEY_ID", secret: "S3_SECRET_ACCESS_KEY", legacy: ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] },
  backup: { id: "BACKUP_S3_ACCESS_KEY_ID", secret: "BACKUP_S3_SECRET_ACCESS_KEY", legacy: [] as string[] },
} as const;

// ------------------------------------------------------------------------------------------- the buckets ---
/** Today's defaults: the account and bucket the site already uses (R2_ACCOUNT_ID, R2_BUCKET or S3_ENDPOINT, S3_BUCKET). */
export function defaults(): Buckets {
  const endpoint = env("S3_ENDPOINT")?.trim() || null, account = env("R2_ACCOUNT_ID")?.trim() || null;
  const primary: BucketSettings = { provider: endpoint ? "s3" : "r2", account, endpoint, region: env("S3_REGION") ?? "auto",
    bucket: env("S3_BUCKET") ?? env("R2_BUCKET") ?? "internetadventurer" };
  return { primary, backup: { ...primary, bucket: "internetadventurer-backup", enabled: true } };
}
/** A bucket's keys (read on use; never kept in module state or returned by any API). */
function keys(b: BucketId) {
  const n = KEY_NAMES[b];
  const id = env(n.id) ?? (n.legacy[0] ? env(n.legacy[0]) : undefined), secret = env(n.secret) ?? (n.legacy[1] ? env(n.legacy[1]) : undefined);
  return { id, secret };
}
/** @public Are the keys for a bucket set (names only, for the admin and the setup check)? */
export const hasKeys = (b: BucketId) => { const k = keys(b); return Boolean(k.id && k.secret); };
export const endpointOf = (s: BucketSettings) =>
  s.provider === "r2" ? (s.account ? `https://${s.account}.r2.cloudflarestorage.com` : null) : s.endpoint?.replace(/\/$/, "") || null;

let memo: { at: number; buckets: Buckets; layout: Layout; moved: boolean; check: Check | null } | null = null;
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
  const d = defaults(), b = await get<Partial<Buckets>>("storage_buckets", {}), l = await get<any>("storage_layout", {});
  memo = { at: Date.now(),
    buckets: { primary: { ...d.primary, ...(b.primary ?? {}) }, backup: { ...d.backup, ...(b.backup ?? {}) } },
    layout: { backups: { class: l.backups?.class ?? DEFAULT_LAYOUT.backups.class }, media: { class: l.media?.class ?? DEFAULT_LAYOUT.media.class } },
    moved: (await get<{ status?: string } | null>("storage_migration", null))?.status === "done",
    check: await get<Check | null>("storage_backup_check", null) };
  return memo;
}
export const layout = async () => (await state()).layout;
export const buckets = async () => (await state()).buckets;
export const backupCheck = async () => (await state()).check;
/** Drop the cached settings (after a save, and in tests). */
export const forget = () => { memo = null; };
/** Backups go to the backup bucket: it is enabled, its keys are set and a check passed with the current settings. */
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
/** Where a key belongs in the layout (identity for keys already there; old paths map to their new folder). */
export function canonical(key: string): string {
  let m: RegExpMatchArray | null;
  if (/^backups\/(database|community)\//.test(key) || key === "backups/latest.json") return key;
  if ((m = key.match(/^backups\/(.+)$/))) return `backups/database/${m[1]}`;          // backups/<id>/…
  if (key === "master/backup-latest.json") return "backups/latest.json";
  if ((m = key.match(/^master\/community-(.*)$/))) return `backups/community/${m[1]}`;
  if ((m = key.match(/^ia\/offline\/(.*)$/))) return `cache/offline/${m[1]}`;
  if (key === "planet.pmtiles") return "tiles/planet.pmtiles";
  return key;
}
/** The old paths a key (or prefix) under the layout had, to look in while the move runs. */
function legacy(prefix: string): string[] {
  let m: RegExpMatchArray | null;
  if (prefix === "") return [];
  if (prefix === "backups/" || prefix === "backups") return ["backups/", "master/"];
  if ((m = prefix.match(/^backups\/database\/(.*)$/))) return [`backups/${m[1]}`];
  if (prefix === "backups/latest.json") return ["master/backup-latest.json"];
  if ((m = prefix.match(/^backups\/community\/(.*)$/))) return [`master/community-${m[1]}`];
  if ((m = prefix.match(/^cache\/(.*)$/))) return [`ia/${m[1]}`];
  if (prefix.startsWith("tiles/")) return [prefix.slice(6)];
  return [];
}
export const areaOf = (key: string): Area => (AREAS as readonly string[]).includes(key.split("/")[0]) ? (key.split("/")[0] as Area) : "other";

/** Which bucket and storage class a (canonical) key goes to. Cache and tiles stay hot: Infrequent Access has a 30-day
 * minimum and retrieval fees, wrong for files rewritten or read all the time. */
export async function place(key: string): Promise<{ bucket: BucketId; cls: StorageClass }> {
  const l = await layout(), area = areaOf(key);
  if (area === "backups") return { bucket: (await backupActive()) ? "backup" : "primary", cls: l.backups.class };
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
async function rawHead(b: BucketId, key: string): Promise<{ size: number; etag: string } | null> {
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
export async function rawList(b: BucketId, prefix: string): Promise<{ key: string; size: number; cls: string }[]> {
  const out: { key: string; size: number; cls: string }[] = [];
  let token: string | null = null;
  do {
    const q: URLSearchParams = new URLSearchParams({ "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) });
    const xml: string = await (await ok(await aws(b).fetch(`${url(b).replace(/\/$/, "")}?${q}`), `list ${prefix}`)).text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = m[1].match(/<Key>([\s\S]*?)<\/Key>/)?.[1] ?? "";
      out.push({ key: key.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'"),
        size: Number(m[1].match(/<Size>(\d+)<\/Size>/)?.[1] ?? 0), cls: m[1].match(/<StorageClass>([\s\S]*?)<\/StorageClass>/)?.[1] ?? "STANDARD" });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] ?? null : null;
  } while (token);
  return out;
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

// ---------------------------------------------------------------------------------------- the interface ---
export async function put(key: string, body: Uint8Array | string, type = "application/octet-stream") {
  const k = canonical(key), p = await place(k);
  await rawPut(p.bucket, k, body, type, p.cls);
}
/** An object by its logical key: where the layout says it lives, else the other bucket, else its old path. */
export async function get(key: string): Promise<Response | null> {
  const k = canonical(key), p = await place(k), s = await state();
  const hit = await rawGet(p.bucket, k);
  if (hit) return hit;
  for (const b of await readable()) {
    if (b !== p.bucket) { const r = await rawGet(b, k); if (r) return r; }
    if (!s.moved) for (const old of legacy(k)) { const r = await rawGet(b, old); if (r) return r; }
  }
  return null;
}
/** Where each object under a logical prefix actually is (canonical key, bucket, stored key), old paths included. */
async function locate(prefix: string) {
  const p = canonical(prefix), s = await state();
  const seen = new Map<string, { key: string; size: number; bucket: BucketId; stored: string; cls: string }>();
  for (const b of await readable()) {
    const sources = p === "" ? [""] : [p, ...(s.moved ? [] : legacy(p))];
    for (const src of sources)
      for (const o of await rawList(b, src)) {
        if (o.key.startsWith(".ia-check/")) continue;
        const key = canonical(o.key);
        if (!key.startsWith(p)) continue;
        const prev = seen.get(key);
        if (!prev || (prev.stored !== key && o.key === key)) seen.set(key, { key, size: o.size, bucket: b, stored: o.key, cls: o.cls });   // the new path wins
      }
  }
  return [...seen.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
/** Every object under a logical prefix, by logical key (wherever it is stored right now). */
export async function list(prefix: string): Promise<{ key: string; size: number }[]> {
  return (await locate(prefix)).map(({ key, size }) => ({ key, size }));
}
/** Where everything is stored, for the inventory and the move (bucket, stored key, class). */
export const inventory = (prefix = "") => locate(prefix);
/** @public (layout) The buckets to look through. */
export const readableBuckets = readable;
export async function delPrefix(prefix: string) {
  const p = canonical(prefix), s = await state();
  for (const b of await readable())
    for (const src of [p, ...(s.moved ? [] : legacy(p))])
      for (const o of await rawList(b, src)) if (canonical(o.key).startsWith(p)) await rawDel(b, o.key);
}
