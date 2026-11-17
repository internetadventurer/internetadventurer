/**
 * The object store, through the S3 API every provider speaks (Cloudflare R2, Hetzner Object Storage, Google Cloud
 * Storage's XML API, MinIO, AWS): backups past retention, unfinished backups, old daily roll-ups, photos of deleted
 * accounts, offline copies nobody has read in a while, superseded Foursquare OS Places releases and multipart uploads
 * that were never finished.
 */
import * as storage from "../../features/storage.js";
import * as archive from "../../features/archive.js";
import * as audit from "../../features/storage-audit.js";
import { DAY, each, finding, nowS, type Finding, type Policy, type Provider, type Target } from "../types.js";

const FSQ = "places/fsq-os/";
const sizeOf = (keys: { key: string; size: number }[], prefix: string) => keys.filter((k) => k.key.startsWith(prefix)).reduce((a, k) => a + k.size, 0);

async function backupsToDrop(p: Policy, dry: boolean) {
  return archive.prune(dry, { ...(p.backups.keep ? { keep: p.backups.keep } : {}),
    ...(p.backups.manualMaxAgeDays != null ? { manualMaxAgeS: p.backups.manualMaxAgeDays * DAY } : {}) });
}

export const objectStore: Provider = {
  id: "storage", label: "Object storage (S3 API)", scope: "storage",
  async status() {
    const ready = storage.configured();
    return { id: "storage", label: this.label, scope: "storage", ready, why: ready ? "the buckets in Admin › Backups › Storage" : "no bucket configured" };
  },
  async plan(p) {
    if (!storage.configured()) return [];
    const out: Finding[] = [];
    const keys = await storage.list("");
    // backups past the policy's keep counts
    const gone = await backupsToDrop(p, true);
    if (gone.length) out.push(finding("storage", "backups", "Backups past retention",
      p.aggressive ? "Low-cost mode: one daily, one weekly, one monthly and the newest yearly backup stay, plus the newest data backup."
        : "Beyond the keep counts in Admin › Backups; the newest data backup, yearly and on-demand backups stay.",
      gone.map((id) => ({ ref: id, label: id, bytes: sizeOf(keys, `backups/database/${id}/`) }))));
    // unfinished backups and photos of deleted accounts (the same rules as Admin › Storage)
    for (const i of await audit.r2Items(keys).catch(() => [])) {
      if (i.id !== "backups_partial" && i.id !== "media_orphans") continue;
      out.push(finding("storage", i.id, i.label, i.what, [{ ref: i.id, label: `${i.count} item(s)`, bytes: i.bytes }], i.count));
    }
    // daily community roll-ups older than the policy (the 1st of each month stays)
    const cut = new Date((nowS() - p.rollupDays * DAY) * 1000).toISOString().slice(0, 10);
    const rollups = keys.filter((k) => /^backups\/community\/\d{4}-\d{2}-\d{2}\.json\.gz$/.test(k.key))
      .filter((k) => { const d = k.key.slice(18, 28); return d < cut && !d.endsWith("-01"); });
    if (rollups.length) out.push(finding("storage", "rollups", "Old daily community roll-ups", `Daily copies older than ${p.rollupDays} days; the 1st of each month and the latest stay.`,
      rollups.map((k) => ({ ref: k.key, label: k.key, bytes: k.size }))));
    // offline-mode copies not rewritten for a while (each is rewritten when its page is read)
    const old = nowS() - p.cacheDays * DAY;
    const cache = (await storage.rawList("primary", "cache/")).filter((o) => o.at && o.at < old);
    if (cache.length) out.push(finding("storage", "cache", "Stale offline copies", `Offline-mode copies of pages nobody has read in ${p.cacheDays} days; they come back when the page is read again.`,
      cache.map((o) => ({ ref: o.key, label: o.key, at: o.at, bytes: o.size }))));
    // Foursquare OS Places releases other than the live one (and, normally, the one before it)
    const live = await storage.get(`${FSQ}latest.json`).then((r) => r?.json() as Promise<{ release?: string }>).catch(() => undefined);
    const releases = [...new Set(keys.filter((k) => k.key.startsWith(FSQ) && /^\d{4}-\d{2}-\d{2}$/.test(k.key.split("/")[2] ?? "")).map((k) => k.key.split("/")[2]))].sort().reverse();
    const keepN = p.aggressive ? 1 : 2, liveAt = live?.release ? releases.indexOf(live.release) : 0;
    const keepSet = new Set(releases.slice(Math.max(0, liveAt), Math.max(0, liveAt) + keepN));
    const stale = releases.filter((r) => !keepSet.has(r));
    if (live?.release && stale.length) out.push(finding("storage", "fsq_os", "Old Foursquare OS Places releases", p.aggressive ? "Only the live release stays." : "The live release and the one before it stay.",
      stale.map((r) => ({ ref: r, label: `release ${r}`, bytes: sizeOf(keys, `${FSQ}${r}/`) }))));
    // multipart uploads started and never finished (they bill like stored data)
    const uploads: Target[] = [];
    for (const b of await storage.readableBuckets())
      for (const u of await storage.rawUploads(b).catch(() => [])) if (u.at < nowS() - p.multipartDays * DAY) uploads.push({ ref: `${b}|${u.key}|${u.id}`, label: `${b}: ${u.key}`, at: u.at });
    if (uploads.length) out.push(finding("storage", "multipart", "Unfinished uploads", `Multipart uploads started over ${p.multipartDays} days ago and never finished.`, uploads));
    return out;
  },
  async apply(f, p, deadline) {
    switch (f.kind) {
      case "backups": return { done: (await backupsToDrop(p, false)).length, failed: 0, errors: [] };
      case "backups_partial": case "media_orphans": return { done: (await audit.optimize([f.kind]))[f.kind] ?? 0, failed: 0, errors: [] };
      case "rollups": return each(f.targets, deadline, (t) => storage.delPrefix(t.ref));
      case "cache": return each(f.targets, deadline, (t) => storage.rawDel("primary", t.ref));
      case "fsq_os": return each(f.targets, deadline, (t) => storage.delPrefix(`${FSQ}${t.ref}/`));
      case "multipart": return each(f.targets, deadline, (t) => { const [b, key, id] = t.ref.split("|"); return storage.rawAbortUpload(b as storage.BucketId, key, id); });
      default: return { done: 0, failed: 0, errors: [`unknown kind ${f.kind}`] };
    }
  },
};
