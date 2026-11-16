/**
 * Object storage (Cloudflare R2, or any S3-compatible store) for media, backups, the offline cache and map tiles.
 *
 * Like a filing cabinet with four labelled drawers, every object lives under one top-level folder:
 *   media/     photos/<member>/…, stickers/…              the media archive (copies of Foursquare images)
 *   backups/   database/<backup id>/…, community/<date>…, latest.json   backups and the community roll-ups
 *   cache/     offline/v1/<member or public>/…            the offline-mode cache (safe to delete; it rebuilds)
 *   tiles/     planet.pmtiles                             self-hosted Protomaps map tiles
 * Everything runs from one bucket. A second, archive bucket (R2_ARCHIVE_BUCKET) can take the backups/ drawer later,
 * with a cheaper storage class (R2 Infrequent Access); which bucket and class each drawer uses is chosen in
 * Admin › Backups › Storage layout and kept in app_state. Callers always use these logical keys; this module puts each
 * drawer in its bucket and still finds objects at their old (pre-November 2026) paths or in the other bucket while
 * features/layout.ts moves them, so nothing breaks mid-move.
 *
 * Credentials: Cloudflare's names R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (the endpoint is
 * built from the account id), or generic S3 names S3_ENDPOINT, S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
 * (S3_REGION defaults to "auto"); the S3 names win when both are set. The archive bucket uses the same endpoint and keys
 * unless R2_ARCHIVE_ACCESS_KEY_ID / R2_ARCHIVE_SECRET_ACCESS_KEY (or S3_ARCHIVE_ENDPOINT) say otherwise.
 */
import { AwsClient } from "aws4fetch";
import { env } from "../env.js";

export type BucketId = "primary" | "archive";
export type StorageClass = "STANDARD" | "STANDARD_IA";
export type Area = "media" | "backups" | "cache" | "tiles" | "other";
const AREAS = ["media", "backups", "cache", "tiles"] as const;
export type Layout = { backups: { bucket: BucketId; class: StorageClass }; media: { class: StorageClass } };
const DEFAULT_LAYOUT: Layout = { backups: { bucket: "primary", class: "STANDARD" }, media: { class: "STANDARD" } };

// ------------------------------------------------------------------------------------------- the buckets ---
/** A bucket's settings, from whichever names are present (read on use; secrets never kept in module state). */
const cfg = (b: BucketId) => {
  const account = env("R2_ACCOUNT_ID")?.trim();
  const endpoint = env("S3_ENDPOINT") ?? (account ? `https://${account}.r2.cloudflarestorage.com` : undefined);
  const key = env("AWS_ACCESS_KEY_ID") ?? env("R2_ACCESS_KEY_ID"), secret = env("AWS_SECRET_ACCESS_KEY") ?? env("R2_SECRET_ACCESS_KEY");
  if (b === "primary") return { endpoint, bucket: env("S3_BUCKET") ?? env("R2_BUCKET"), key, secret };
  return { endpoint: env("S3_ARCHIVE_ENDPOINT") ?? endpoint, bucket: env("S3_ARCHIVE_BUCKET") ?? env("R2_ARCHIVE_BUCKET"),
    key: env("R2_ARCHIVE_ACCESS_KEY_ID") ?? key, secret: env("R2_ARCHIVE_SECRET_ACCESS_KEY") ?? secret };
};
const ready = (b: BucketId) => { const c = cfg(b); return Boolean(c.endpoint && c.bucket && c.key && c.secret); };
export const configured = () => ready("primary");
export const archiveConfigured = () => ready("primary") && ready("archive");
export const bucketName = (b: BucketId) => cfg(b).bucket ?? null;
/** Do the two buckets share an endpoint and keys (so a copy between them is one server-side request)? */
const sameAccount = () => { const a = cfg("primary"), b = cfg("archive"); return a.endpoint === b.endpoint && a.key === b.key; };

const clients = new Map<string, AwsClient>();
function aws(b: BucketId) {
  const c = cfg(b), k = `${c.key}|${env("S3_REGION")}`;
  if (!clients.has(k)) clients.set(k, new AwsClient({ accessKeyId: c.key!, secretAccessKey: c.secret!, service: "s3", region: env("S3_REGION") ?? "auto" }));
  return clients.get(k)!;
}
const enc = (key: string) => key.split("/").map(encodeURIComponent).join("/");
const url = (b: BucketId, key = "") => { const c = cfg(b); return `${c.endpoint!.replace(/\/$/, "")}/${c.bucket}/${enc(key)}`; };
async function ok(r: Response, what: string) {
  if (!r.ok) throw new Error(`storage ${what} failed: ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return r;
}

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

// ------------------------------------------------------------------------------------------- the layout ---
let layoutMemo: { at: number; v: Layout; moved: boolean } | null = null;
async function state() {
  if (layoutMemo && Date.now() - layoutMemo.at < 30_000) return layoutMemo;
  const { stateGet } = await import("./settings.js");
  const v = await stateGet<Partial<Layout>>("storage_layout", {}).catch((): Partial<Layout> => ({}));
  const moved = (await stateGet<{ status?: string } | null>("storage_migration", null).catch(() => null))?.status === "done";
  layoutMemo = { at: Date.now(), v: { backups: { ...DEFAULT_LAYOUT.backups, ...(v.backups ?? {}) }, media: { ...DEFAULT_LAYOUT.media, ...(v.media ?? {}) } }, moved };
  return layoutMemo;
}
export const layout = async () => (await state()).v;
/** @public (tests and the layout module) */
export const forgetLayout = () => { layoutMemo = null; };
/** Which bucket and storage class a (canonical) key goes to. Cache and tiles stay hot: Infrequent Access has a 30-day
 * minimum and retrieval fees, wrong for files rewritten or read all the time. */
export async function place(key: string): Promise<{ bucket: BucketId; cls: StorageClass }> {
  const l = await layout(), area = areaOf(key);
  if (area === "backups") return { bucket: l.backups.bucket === "archive" && archiveConfigured() ? "archive" : "primary", cls: l.backups.class };
  if (area === "media") return { bucket: "primary", cls: l.media.class };
  return { bucket: "primary", cls: "STANDARD" };
}
const buckets = (): BucketId[] => (archiveConfigured() ? ["primary", "archive"] : ["primary"]);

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
/** Copy one object to another place (server-side when both buckets share an account; else read and write). */
export async function rawCopy(from: { bucket: BucketId; key: string }, to: { bucket: BucketId; key: string }, cls: StorageClass) {
  if (from.bucket === to.bucket || sameAccount()) {
    const r = await aws(to.bucket).fetch(url(to.bucket, to.key), { method: "PUT",
      headers: { "x-amz-copy-source": `/${cfg(from.bucket).bucket}/${enc(from.key)}`, ...(cls !== "STANDARD" ? { "x-amz-storage-class": cls } : {}) } });
    if (r.ok) return;
  }
  const src = await rawGet(from.bucket, from.key);
  if (!src) throw new Error(`storage copy: ${from.key} is gone`);
  await rawPut(to.bucket, to.key, new Uint8Array(await src.arrayBuffer()), src.headers.get("content-type") ?? "application/octet-stream", cls);
}

/**
 * Stream part of a map tiles file for /tiles/: from the tiles bucket when TILES_BUCKET is set (same account and keys),
 * else from the main bucket's tiles/ folder. Range and conditional headers pass through, so the CDN-style 206 answers
 * come straight from R2. Nothing is buffered.
 */
export async function tilesFetch(name: string, headers: Headers): Promise<Response> {
  const pass = new Headers();
  for (const h of ["range", "if-none-match", "if-match", "if-modified-since"]) { const v = headers.get(h); if (v) pass.set(h, v); }
  const c = cfg("primary"), bucket = env("TILES_BUCKET");
  const target = bucket ? `${c.endpoint!.replace(/\/$/, "")}/${bucket}/${enc(name)}` : url("primary", `tiles/${name}`);
  return aws("primary").fetch(target, { headers: pass });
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
  for (const b of buckets()) {
    if (b !== p.bucket) { const r = await rawGet(b, k); if (r) return r; }
    if (!s.moved) for (const old of legacy(k)) { const r = await rawGet(b, old); if (r) return r; }
  }
  return null;
}
/** Where each object under a logical prefix actually is (canonical key, bucket, stored key), old paths included. */
async function locate(prefix: string) {
  const p = canonical(prefix), s = await state();
  const seen = new Map<string, { key: string; size: number; bucket: BucketId; stored: string; cls: string }>();
  for (const b of buckets()) {
    const sources = p === "" ? [""] : [p, ...(s.moved ? [] : legacy(p))];
    for (const src of sources)
      for (const o of await rawList(b, src)) {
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
export async function delPrefix(prefix: string) {
  const p = canonical(prefix), s = await state();
  for (const b of buckets())
    for (const src of [p, ...(s.moved ? [] : legacy(p))])
      for (const o of await rawList(b, src)) if (canonical(o.key).startsWith(p)) await rawDel(b, o.key);
}
