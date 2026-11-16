/**
 * The storage layout, as the administrator sees and steers it (Admin › Backups › Storage layout, `ia storage`).
 *
 *   - which bucket the backups/ folder lives in (the main bucket, or a separate archive bucket set up later with
 *     R2_ARCHIVE_BUCKET) and the storage class of backups/ and media/ (Standard, or R2 Infrequent Access: about a
 *     third cheaper to keep, with a 30-day minimum and a small fee per read, right for files that are rarely read)
 *   - the move: a resumable job, run a slice at a time by the scheduler, that takes every object from its old path
 *     (backups/<id>/, master/, ia/offline/) or the wrong bucket to where the layout says, copy first, then delete.
 *     Changing the backups bucket starts it again. Files over 5 GB (the 120 GB map tiles) aren't copied: the monthly
 *     Protomaps run writes tiles/planet.pmtiles itself, then the old root copy can be deleted here.
 *   - a privacy check: if the bucket is reachable through the public tiles domain, backups would be too.
 */
import { env } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";

type Migration = { status: "idle" | "running" | "done" | "error"; started?: number; finished?: number; moved: number; bytes: number;
  skipped: { key: string; size: number; why: string }[]; error?: string | null; reason?: string };
const KEY = "storage_migration";
const MAX_COPY = 5 * 1024 ** 3;   // the S3 single-request copy limit
const now = () => Math.floor(Date.now() / 1000);

const migration = () => stateGet<Migration>(KEY, { status: "idle", moved: 0, bytes: 0, skipped: [] });

export async function saveLayout(b: any): Promise<storage.Layout> {
  const cur = await storage.layout(), cls = (x: unknown, d: storage.StorageClass) => (x === "STANDARD" || x === "STANDARD_IA" ? x : d);
  const bucket = b?.backups?.bucket === "archive" || b?.backups?.bucket === "primary" ? b.backups.bucket : cur.backups.bucket;
  if (bucket === "archive" && !storage.archiveConfigured())
    throw Object.assign(new Error("Set R2_ARCHIVE_BUCKET in Vercel first (same account and keys as the main bucket, or R2_ARCHIVE_ACCESS_KEY_ID / R2_ARCHIVE_SECRET_ACCESS_KEY)."), { status: 400 });
  const next: storage.Layout = { backups: { bucket, class: cls(b?.backups?.class, cur.backups.class) }, media: { class: cls(b?.media?.class, cur.media.class) } };
  await stateSet("storage_layout", next);
  storage.forgetLayout();
  if (next.backups.bucket !== cur.backups.bucket) await start(`backups moved to the ${next.backups.bucket} bucket`);
  return next;
}

/** Start (or restart) the move. */
export async function start(reason = "started by the administrator") {
  const m: Migration = { status: "running", started: now(), moved: 0, bytes: 0, skipped: [], error: null, reason };
  await stateSet(KEY, m);
  storage.forgetLayout();
  return m;
}

/** One slice of the move: as many objects as fit in the budget. Returns the job state. */
export async function step(budgetMs = 15_000): Promise<Migration> {
  let m = await migration();
  if (!storage.configured()) return m;
  // never run yet: start on its own if anything sits at an old path (the first deploy of this layout)
  if (m.status === "idle") { if (!(await pending()).length) return m; m = await start("objects found at their old paths"); }
  if (m.status !== "running") return m;
  const until = Date.now() + budgetMs;
  try {
    const todo = await pending();
    for (const o of todo) {
      if (Date.now() > until) break;
      if (o.size > MAX_COPY) { if (!m.skipped.some((s) => s.key === o.stored)) m.skipped.push({ key: o.stored, size: o.size, why: "over 5 GB: rewritten by its own job" }); continue; }
      const to = await storage.place(o.key);
      await storage.rawCopy({ bucket: o.bucket, key: o.stored }, { bucket: to.bucket, key: o.key }, to.cls);
      await storage.rawDel(o.bucket, o.stored);
      m.moved++; m.bytes += o.size;
    }
    const left = (await pending()).filter((o) => o.size <= MAX_COPY);
    if (!left.length) { m.status = "done"; m.finished = now(); }
  } catch (e: any) {
    m.error = String(e?.message ?? e).slice(0, 300);   // kept running: the next slice retries
  }
  await stateSet(KEY, m);
  storage.forgetLayout();
  return m;
}

/** Objects not where the layout says (old path, or the other bucket). */
async function pending() {
  const out: { key: string; size: number; bucket: storage.BucketId; stored: string }[] = [];
  for (const b of (storage.archiveConfigured() ? ["primary", "archive"] : ["primary"]) as storage.BucketId[])
    for (const prefix of ["backups/", "master/", "ia/", "planet.pmtiles"])
      for (const o of await storage.rawList(b, prefix)) {
        const key = storage.canonical(o.key), to = await storage.place(key);
        if (o.key !== key || to.bucket !== b) out.push({ key, size: o.size, bucket: b, stored: o.key });
      }
  return out;
}

/** Delete the old root copy of the map tiles once PMTILES_URL points at tiles/planet.pmtiles. */
export async function dropOldTiles() {
  if (!/\/tiles\/planet\.pmtiles$/.test(env("PMTILES_URL") ?? ""))
    throw Object.assign(new Error("Point PMTILES_URL at …/tiles/planet.pmtiles first (after the next Protomaps run), so the map never loses its tiles."), { status: 409 });
  if (!(await storage.rawList("primary", "tiles/planet.pmtiles")).length)
    throw Object.assign(new Error("tiles/planet.pmtiles isn't there yet: run the Protomaps workflow first."), { status: 409 });
  await storage.rawDel("primary", "planet.pmtiles");
  const m = await migration();
  await stateSet(KEY, { ...m, skipped: m.skipped.filter((s) => s.key !== "planet.pmtiles") });
  return { deleted: "planet.pmtiles" };
}

/** Is anything besides tiles readable through the public tiles domain? (A custom domain exposes the whole bucket.) */
async function exposure(): Promise<{ checked: boolean; exposed: string[] }> {
  const u = env("PMTILES_URL");
  if (!u) return { checked: false, exposed: [] };
  if (u.startsWith("/")) return { checked: true, exposed: [] };   // served through the app: no public bucket at all
  const origin = new URL(u).origin, exposed: string[] = [];
  for (const k of ["backups/latest.json", "master/backup-latest.json"]) {
    const r = await fetch(`${origin}/${k}`, { method: "HEAD", signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (r?.ok) exposed.push(k);
  }
  return { checked: true, exposed };
}

const FOLDERS: Record<storage.Area, string> = { media: "Photos and stickers copied from Foursquare", backups: "Database backups, community roll-ups",
  cache: "Offline-mode copies (safe to delete; they rebuild)", tiles: "Self-hosted map tiles (Protomaps)", other: "Anything else" };

export async function overview() {
  const l = await storage.layout(), m = await migration();
  const base = { configured: storage.configured(), layout: l, migration: m,
    buckets: { primary: storage.bucketName("primary"), archive: storage.archiveConfigured() ? storage.bucketName("archive") : null,
      archive_hint: "Create an R2 bucket (e.g. internetadventurer-archive), set R2_ARCHIVE_BUCKET in Vercel, redeploy, then choose it here." },
    classes: [{ id: "STANDARD", label: "Standard", usd_gb_month: 0.015 }, { id: "STANDARD_IA", label: "Infrequent Access", usd_gb_month: 0.01, note: "30-day minimum; $0.01 per GB read" }] };
  if (!storage.configured()) return { ...base, folders: [], exposure: { checked: false, exposed: [] } };
  const inv = await storage.inventory("");
  const folders = (["media", "backups", "cache", "tiles", "other"] as storage.Area[]).map((area) => {
    const items = inv.filter((o) => storage.areaOf(o.key) === area);
    const bytes = items.reduce((a, o) => a + o.size, 0);
    const where = area === "backups" ? l.backups : area === "media" ? { bucket: "primary", class: l.media.class } : { bucket: "primary", class: "STANDARD" };
    return { area, folder: area === "other" ? "(other)" : `${area}/`, what: FOLDERS[area], objects: items.length, bytes,
      bucket: where.bucket === "archive" && storage.archiveConfigured() ? "archive" : "primary", class: where.class,
      configurable: area === "backups" ? ["bucket", "class"] : area === "media" ? ["class"] : [],
      at_old_paths: items.filter((o) => o.stored !== o.key).length,
      monthly_usd: Math.round((bytes / 1024 ** 3) * (where.class === "STANDARD_IA" ? 0.01 : 0.015) * 100) / 100 };
  }).filter((f) => f.area !== "other" || f.objects);
  return { ...base, folders, exposure: await exposure() };
}
