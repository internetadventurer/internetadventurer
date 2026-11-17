/**
 * The storage settings and layout, as the administrator sees and steers them (Admin › Backups › Storage, `ia storage`).
 *
 *   - the two buckets (primary: media, cache, tiles and recent backups; backup: the monthly and yearly backups only), each
 *     with its provider, account or endpoint, region and name. Keys are never set here: each bucket has its own pair in the
 *     environment.
 *   - the storage class of the long-term backups (Infrequent Access by default: about a third cheaper to keep, with a 30-day
 *     minimum and a small fee per read, right for files kept for months and rarely read) and media/ (Standard). Recent
 *     backups are always Standard: they are deleted within weeks.
 *   - the backup check: a write, read and delete with the backup bucket's own keys. Long-term backups go to the backup bucket only
 *     after it passes; the scheduler runs it on its own once the keys appear, and again after any change.
 *   - the move: a resumable job, run a slice at a time by the scheduler, that takes every object from its old path
 *     (backups/<id>/, master/, ia/offline/) or the wrong bucket to where the layout says: copy, check the copy is the same
 *     object (size and checksum), and only then delete the original. Files over 5 GB (the map tiles) aren't copied: the
 *     monthly Protomaps run writes tiles/planet.pmtiles itself, then the old root copy can be deleted here.
 */
import { setting } from "../config.js";
import { stateGet, stateSet } from "./settings.js";
import * as relocate from "./relocate.js";
import * as storage from "./storage.js";

type Migration = { status: "idle" | "running" | "done" | "error"; started?: number; finished?: number; moved: number; bytes: number;
  skipped: { key: string; size: number; why: string }[]; error?: string | null; reason?: string };
const KEY = "storage_migration";
const MAX_COPY = 5 * 1024 ** 3;        // the S3 single-request copy limit
const MAX_BUFFERED = 1024 ** 3;        // a copy between two accounts goes through memory
const now = () => Math.floor(Date.now() / 1000);
const bad = (msg: string) => Object.assign(new Error(msg), { status: 400 });

const migration = () => stateGet<Migration>(KEY, { status: "idle", moved: 0, bytes: 0, skipped: [] });

// ---------------------------------------------------------------------------------------------- settings ---
const BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, REGION = /^(auto|[a-z0-9-]{2,32})$/, ACCOUNT = /^[0-9a-f]{32}$/i;
function bucketSettings(x: any, cur: storage.BucketSettings, which: storage.BucketId): storage.BucketSettings {
  const provider = x?.provider === "r2" || x?.provider === "s3" ? x.provider : cur.provider;
  const s: storage.BucketSettings = { provider, account: x?.account !== undefined ? (String(x.account ?? "").trim() || null) : cur.account,
    endpoint: x?.endpoint !== undefined ? (String(x.endpoint ?? "").trim().replace(/\/$/, "") || null) : cur.endpoint,
    region: x?.region !== undefined ? String(x.region).trim() || "auto" : cur.region, bucket: x?.bucket !== undefined ? String(x.bucket).trim() : cur.bucket };
  const name = which === "primary" ? "primary bucket" : "backup bucket";
  if (!BUCKET.test(s.bucket)) throw bad(`The ${name} name must be 3 to 63 lowercase letters, digits, dots or hyphens.`);
  if (!REGION.test(s.region)) throw bad(`The ${name} region must be "auto" or a region name such as eu-central-1.`);
  if (provider === "r2" && s.account && !ACCOUNT.test(s.account)) throw bad(`The ${name}'s Cloudflare account id is 32 hexadecimal characters.`);
  if (provider === "s3") {
    let u: URL;
    try { u = new URL(s.endpoint ?? ""); } catch { throw bad(`The ${name} needs an endpoint URL, e.g. https://s3.eu-central-1.amazonaws.com.`); }
    if (u.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) throw bad(`The ${name} endpoint must use https.`);
  }
  return s;
}
const cls = (x: unknown, d: storage.StorageClass) => (x === "STANDARD" || x === "STANDARD_IA" ? x : d);

/** Save bucket settings and/or the layout. Changing the backup bucket checks it again at once; a pass starts the move. */
export async function save(b: any) {
  const cur = await storage.buckets(), l = await storage.layout(), before = await storage.backupActive().catch(() => false);
  if (b?.buckets) {
    const next: storage.Buckets = { primary: b.buckets.primary ? bucketSettings(b.buckets.primary, cur.primary, "primary") : cur.primary,
      backup: { ...(b.buckets.backup ? bucketSettings(b.buckets.backup, cur.backup, "backup") : cur.backup),
        enabled: typeof b.buckets.backup?.enabled === "boolean" ? b.buckets.backup.enabled : cur.backup.enabled } };
    if (next.primary.bucket === next.backup.bucket && storage.endpointOf(next.primary) === storage.endpointOf(next.backup))
      throw bad("The backup bucket must be a different bucket from the primary one.");
    await stateSet("storage_buckets", next);
  }
  if (b?.layout || b?.backups || b?.media) {
    const src = b.layout ?? b;
    await stateSet("storage_layout", { backups: { class: cls(src.backups?.class, l.backups.class) }, media: { class: cls(src.media?.class, l.media.class) } });
  }
  storage.forget();
  if (b?.buckets?.backup && (await storage.buckets()).backup.enabled) await checkBackup();
  if ((await storage.backupActive()) !== before) await start((await storage.backupActive()) ? "backups move to the backup bucket" : "backups move back to the primary bucket");
  return overview();
}

/** Check the backup bucket with its own keys and remember the result (for the current settings and key). */
export async function checkBackup(): Promise<storage.Check> {
  const r = await storage.probe("backup"), c: storage.Check = { ok: r.ok, at: now(), error: r.error, fingerprint: storage.fingerprint() };
  await stateSet("storage_backup_check", c);
  storage.forget();
  return c;
}

/** Start (or restart) the move. */
export async function start(reason = "started by the administrator") {
  const m: Migration = { status: "running", started: now(), moved: 0, bytes: 0, skipped: [], error: null, reason };
  await stateSet(KEY, m);
  storage.forget();
  return m;
}

/** One slice of the scheduler's work: check a newly keyed backup bucket, then move as many objects as fit in the budget. */
export async function step(budgetMs = 15_000): Promise<Migration> {
  let m = await migration();
  if (!storage.configured()) return m;
  // moving everything in from another bucket comes first (relocate.ts); the layout move waits until that's done
  const rel = await relocate.step(budgetMs);
  if (rel?.status === "running") return m;
  const b = await storage.buckets(), last = await storage.backupCheck();
  // keys for the backup bucket appeared or a setting changed: check it (and again hourly after a failure)
  const keyed = b.backup.enabled && storage.hasKeys("backup");
  const stale = !last || last.fingerprint !== storage.fingerprint(), retry = Boolean(last && !last.ok && now() - last.at > 3600);
  if (keyed && (stale || retry)) {
    const was = await storage.backupActive(), c = await checkBackup();
    if (c.ok && !was) m = await start("the backup bucket passed its check");
  }
  // not running: start on its own if anything movable sits at an old path or in the wrong bucket
  if (m.status !== "running") {
    if (!(await pending()).some((o) => !o.why)) return m;
    m = await start(m.status === "idle" ? "objects found at their old paths" : "objects found in the wrong bucket");
  }
  const until = Date.now() + budgetMs;
  try {
    for (const o of await pending()) {
      if (Date.now() > until) break;
      if (o.why) { if (!m.skipped.some((s) => s.key === o.stored)) m.skipped.push({ key: o.stored, size: o.size, why: o.why }); continue; }
      await storage.rawCopy({ bucket: o.bucket, key: o.stored }, { bucket: o.to.bucket, key: o.key }, o.to.cls);
      if (!(await storage.sameObject({ bucket: o.bucket, key: o.stored }, { bucket: o.to.bucket, key: o.key })))
        throw new Error(`the copy of ${o.stored} doesn't match the original; the original is kept`);
      await storage.rawDel(o.bucket, o.stored);
      m.moved++; m.bytes += o.size;
    }
    if (!(await pending()).some((o) => !o.why)) { m.status = "done"; m.finished = now(); }
    m.error = null;
  } catch (e: any) {
    m.error = String(e?.message ?? e).slice(0, 300);   // kept running: the next slice retries
  }
  await stateSet(KEY, m);
  storage.forget();
  return m;
}

/** Objects not where the layout says (old path, or the other bucket), each with where it goes and why it can't move, if so. */
async function pending() {
  const out: { key: string; size: number; bucket: storage.BucketId; stored: string; to: { bucket: storage.BucketId; cls: storage.StorageClass }; why: string | null }[] = [];
  for (const b of await storage.readableBuckets())
    for (const prefix of ["backups/", "master/", "ia/", "planet.pmtiles"])
      for (const o of await storage.rawList(b, prefix)) {
        const key = storage.canonical(o.key), to = await storage.place(key);
        if (o.key === key && to.bucket === b) continue;
        const why = o.size > MAX_COPY ? "over 5 GB: rewritten by its own job"
          : !storage.serverSide(b, to.bucket) && o.size > MAX_BUFFERED ? "over 1 GB between two accounts: copy it with rclone" : null;
        out.push({ key, size: o.size, bucket: b, stored: o.key, to, why });
      }
  return out;
}

/** Delete the old root copy of the map tiles once the tiles path setting points at /tiles/planet.pmtiles. */
export async function dropOldTiles() {
  if (setting("map.tiles_path") !== "/tiles/planet.pmtiles")
    throw Object.assign(new Error("Set the Protomaps tiles path to /tiles/planet.pmtiles in Admin › Settings first (after the next Protomaps run), so the map never loses its tiles."), { status: 409 });
  if (!(await storage.rawList("primary", "tiles/planet.pmtiles")).length)
    throw Object.assign(new Error("tiles/planet.pmtiles isn't there yet: run the Protomaps workflow first."), { status: 409 });
  await storage.rawDel("primary", "planet.pmtiles");
  const m = await migration();
  await stateSet(KEY, { ...m, skipped: m.skipped.filter((s) => s.key !== "planet.pmtiles") });
  return { deleted: "planet.pmtiles" };
}

type Row = storage.Area | "long-term";
const FOLDERS: Record<Row, string> = { media: "Photos and stickers copied from Foursquare",
  backups: "Recent backups: daily, weekly, on-demand, the community roll-ups", "long-term": "Monthly and yearly backups, kept for months",
  cache: "Offline-mode copies (safe to delete; they rebuild)", tiles: "Self-hosted map tiles (Protomaps)", other: "Anything else" };
const PRICE = { STANDARD: 0.015, STANDARD_IA: 0.01 } as const;

export async function overview() {
  const l = await storage.layout(), m = await migration(), b = await storage.buckets(), check = await storage.backupCheck(), active = await storage.backupActive();
  const describe = (id: storage.BucketId) => ({ ...b[id], endpoint_url: storage.endpointOf(b[id]), keys: storage.hasKeys(id),
    key_names: [storage.KEY_NAMES[id].id, storage.KEY_NAMES[id].secret] });
  const base = { configured: storage.configured(), layout: l, migration: m, relocation: await relocate.overview(),
    buckets: { primary: describe("primary"), backup: { ...describe("backup"), active, check: check && { ...check, current: check.fingerprint === storage.fingerprint(), fingerprint: undefined } } },
    classes: [{ id: "STANDARD", label: "Standard", usd_gb_month: PRICE.STANDARD }, { id: "STANDARD_IA", label: "Infrequent Access", usd_gb_month: PRICE.STANDARD_IA, note: "30-day minimum; $0.01 per GB read" }] };
  if (!storage.configured()) return { ...base, folders: [] };
  const inv = await storage.inventory("");
  const placed = await Promise.all(inv.map(async (o) => ({ ...o, to: await storage.place(o.key) })));
  const rowOf = (o: (typeof placed)[number]): Row => storage.areaOf(o.key) === "backups" && o.to.bucket === "backup" ? "long-term" : storage.areaOf(o.key);
  const rows: Row[] = ["media", "backups", "long-term", "cache", "tiles", "other"];
  const folders = rows.map((row) => {
    const items = placed.filter((o) => rowOf(o) === row);
    const bytes = items.reduce((a, o) => a + o.size, 0);
    const bucket: storage.BucketId = row === "long-term" && active ? "backup" : "primary";
    const klass: storage.StorageClass = row === "long-term" ? (active ? l.backups.class : "STANDARD") : row === "media" ? l.media.class : "STANDARD";
    return { area: row, folder: row === "other" ? "(other)" : row === "long-term" ? "backups/ (long-term)" : `${row}/`, what: FOLDERS[row], objects: items.length, bytes, bucket, class: klass,
      configurable: row === "long-term" || row === "media" ? ["class"] : [],
      at_old_paths: items.filter((o) => o.stored !== o.key || o.bucket !== o.to.bucket).length,
      monthly_usd: Math.round((bytes / 1024 ** 3) * PRICE[klass] * 100) / 100 };
  }).filter((f) => (f.area !== "other" && f.area !== "long-term") || f.objects || (f.area === "long-term" && active));
  return { ...base, folders };
}
