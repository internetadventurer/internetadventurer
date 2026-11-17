/**
 * Moving house: empty one bucket into the primary one, then clear out what's left. One-time work for when the site's
 * files live in the wrong bucket (in November 2026 everything was in internetadventurer-backup, now the long-term backup
 * bucket, and the site moved to internetadventurer).
 *
 *   start   the administrator names the bucket to empty (and the primary bucket, which is saved as the primary).
 *   step    the scheduler (or the admin) moves a slice: every object except backups/ and cache/ goes to its folder in the
 *           primary bucket with a server-side copy using the primary keys, so the token for S3_ACCESS_KEY_ID needs access
 *           to both buckets until this is done. Copies run 16 at a time. Each copy is checked (size and checksum) before the original is deleted;
 *           files over 5 GB (the map tiles) are copied in 1 GB parts across as many ticks as it takes. Until an object has
 *           moved, the site reads it from the old bucket, so nothing goes missing in between.
 *   finish  once only backups/ and cache/ are left: deletes them (old backups, and an offline cache that rebuilds), lists
 *           the bucket again and records whether it is empty. It is then free to be the long-term backup bucket.
 */
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";

type Big = { key: string; dest: string; size: number; upload: string; parts: { n: number; etag: string }[] };
export type Relocation = { from: string; to: string; status: "running" | "moved" | "done"; started: number; finished?: number;
  moved: number; bytes: number; left: number; error: string | null; big: Big | null; deleted?: number; deleted_bytes?: number; empty?: boolean; checked_at?: number };
const KEY = "storage_relocate";
/** @public (tests make these small) the part size and the largest single-request copy */
export const LIMITS = { part: 1024 ** 3, maxCopy: 5 * 1024 ** 3 };
const PARALLEL = 16;   // copies in flight at once
const BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const now = () => Math.floor(Date.now() / 1000);
const bad = (msg: string, status = 400) => Object.assign(new Error(msg), { status });

export const current = () => stateGet<Relocation | null>(KEY, null);
/** Save the job; `reload` when the bucket the site reads from changes (start and the end), not after every part. */
const save = async (r: Relocation, reload = true) => { await stateSet(KEY, r); if (reload) storage.forget(); return r; };
/** Left behind on purpose until finish: old backups and the offline cache (it rebuilds). */
const stays = (key: string) => key.startsWith(".ia-check/") || ["backups", "cache"].includes(storage.areaOf(storage.canonical(key)));

/** A specific message for the usual failure: the primary keys can't reach the other bucket. */
function explain(e: any, from: string) {
  const m = String(e?.message ?? e);
  return /\b(401|403)\b/.test(m)
    ? `The primary keys can't reach ${from} (${m.slice(0, 120)}). In Cloudflare › R2 › API tokens, give the token behind S3_ACCESS_KEY_ID access to both buckets until the move is done.`
    : m.slice(0, 300);
}

export async function start(b: { from?: unknown; to?: unknown }) {
  const from = String(b?.from ?? "").trim(), cur = await storage.buckets(), to = String(b?.to ?? cur.primary.bucket).trim();
  if (!BUCKET.test(from) || !BUCKET.test(to)) throw bad("Bucket names are 3 to 63 lowercase letters, digits, dots or hyphens.");
  if (from === to) throw bad(`${from} is the primary bucket: name the bucket to empty, and the primary bucket to move into.`);
  const run = await current();
  if (run && run.status !== "done" && run.from !== from) throw bad(`A move from ${run.from} is under way; finish it first.`, 409);
  if (cur.primary.bucket !== to) await stateSet("storage_buckets", { ...cur, primary: { ...cur.primary, bucket: to } });
  return save({ from, to, status: "running", started: now(), moved: 0, bytes: 0, left: 0, error: null, big: null });
}

/** One slice: move as many objects as fit in the budget. Never throws; the error is kept and the next slice retries. */
export async function step(budgetMs = 15_000): Promise<Relocation | null> {
  let r = await current();
  if (!r || r.status !== "running") return r;
  if (!(await storage.sourceBucket())) return r;   // loads the settings, and with them the bucket being emptied
  const until = Date.now() + budgetMs;
  try {
    if (r.big) r = await bigStep(r, until);
    const all = (await storage.rawList("source", "")).filter((o) => !stays(o.key));
    const one = async (o: (typeof all)[number]) => {
      const dest = storage.canonical(o.key), to = await storage.place(dest);
      const src = { bucket: "source" as const, key: o.key }, dst = { bucket: to.bucket, key: dest };
      const there = await storage.rawHead(to.bucket, dest);
      if (!there || there.size !== o.size) await storage.rawCopy(src, dst, to.cls);
      if (!(await storage.sameObject(src, dst))) throw new Error(`the copy of ${o.key} doesn't match the original; the original is kept`);
      await storage.rawDel("source", o.key);
      r!.moved++; r!.bytes += o.size;
    };
    // files over 5 GB one at a time, in parts; everything else PARALLEL at once (each copy is server-side, so this is waiting, not work)
    const big = all.find((o) => o.size > LIMITS.maxCopy);
    if (big && !r.big) {
      const dest = storage.canonical(big.key), to = await storage.place(dest);
      r.big = { key: big.key, dest, size: big.size, upload: await storage.multipart.start({ bucket: to.bucket, key: dest }, to.cls, "application/octet-stream"), parts: [] };
      r = await bigStep(r, until);
    }
    const small = all.filter((o) => o.size <= LIMITS.maxCopy);
    // one copy that fails (a checksum mismatch, a timeout) keeps its original and is retried next slice; the rest carry on
    let failed: string | null = null;
    for (let i = 0; i < small.length && Date.now() < until; i += PARALLEL)
      for (const res of await Promise.allSettled(small.slice(i, i + PARALLEL).map(one))) if (res.status === "rejected") failed ??= String(res.reason?.message ?? res.reason);
    r.left = (await storage.rawList("source", "")).filter((o) => !stays(o.key)).length;
    if (!r.left && !r.big) r.status = "moved";
    r.error = failed ? explain(failed, r.from) : null;
  } catch (e: any) {
    r.error = explain(e, r.from);
  }
  return save(r, r.status !== "running");
}

/** Copy the next parts of a file over 5 GB; once every part is there, finish it, check it and delete the original. */
async function bigStep(r: Relocation, until: number): Promise<Relocation> {
  const b = r.big!, src = { bucket: "source" as const, key: b.key }, to = await storage.place(b.dest), dst = { bucket: to.bucket, key: b.dest };
  const count = Math.ceil(b.size / LIMITS.part);
  while (b.parts.length < count && Date.now() < until) {
    const n = b.parts.length + 1, first = (n - 1) * LIMITS.part;
    b.parts.push({ n, etag: await storage.multipart.part(src, dst, b.upload, n, [first, Math.min(first + LIMITS.part, b.size) - 1]) });
    await save(r, false);   // a part done is never copied again
  }
  if (b.parts.length < count) return r;
  await storage.multipart.finish(dst, b.upload, b.parts);
  if ((await storage.rawHead(to.bucket, b.dest))?.size !== b.size) throw new Error(`the copy of ${b.key} has the wrong size; the original is kept`);
  await storage.rawDel("source", b.key);
  r.moved++; r.bytes += b.size; r.big = null;
  return r;
}

/** Delete what's left in the emptied bucket (old backups, the offline cache), then check it is empty. */
export async function finish(confirm: unknown) {
  const r = await current();
  await storage.sourceBucket();
  if (!r) throw bad("No move has been started.", 409);
  if (r.status === "running") throw bad(`Still moving: ${r.left} object(s) left${r.big ? `, and ${r.big.key} is being copied in parts` : ""}.`, 409);
  if (confirm !== "DELETE OLD BACKUPS") throw bad('Type DELETE OLD BACKUPS to delete everything left in the old bucket.');
  let deleted = 0, bytes = 0;
  try {
    for (const o of await storage.rawList("source", "")) { await storage.rawDel("source", o.key); deleted++; bytes += o.size; }
    const left = await storage.rawList("source", "");
    return save({ ...r, status: left.length ? "moved" : "done", finished: left.length ? undefined : now(), deleted: (r.deleted ?? 0) + deleted,
      deleted_bytes: (r.deleted_bytes ?? 0) + bytes, empty: !left.length, checked_at: now(), error: left.length ? `${left.length} object(s) are still there; try again.` : null });
  } catch (e: any) {
    return save({ ...r, error: explain(e, r.from), deleted: (r.deleted ?? 0) + deleted, deleted_bytes: (r.deleted_bytes ?? 0) + bytes });
  }
}

/** What the admin shows: the job, plus what is in the old bucket right now (when it can be read). */
export async function overview() {
  const r = await current();
  if (!r) return null;
  await storage.sourceBucket();
  if (r.status === "done") return r;
  const inv = await storage.rawList("source", "").catch((e) => ({ error: explain(e, r.from) }));
  if ("error" in inv) return { ...r, error: r.error ?? inv.error };
  const keep = inv.filter((o) => stays(o.key));
  return { ...r, in_old: { objects: inv.length, bytes: inv.reduce((a, o) => a + o.size, 0), to_move: inv.length - keep.length,
    to_delete: keep.length, to_delete_bytes: keep.reduce((a, o) => a + o.size, 0) } };
}
