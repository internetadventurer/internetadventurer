/**
 * File imports into the location layer. The browser reads the file (see web/src/lib/importers.ts), shows a preview,
 * then sends points in numbered batches; a batch already received is skipped, so an interrupted import resumes where it
 * stopped. Points are stored with src "import:<id>", so one import can be removed without touching anything else:
 * deleting hides them at once, and the nightly compaction rewrites the months they were in (points-history.ts).
 * A Foursquare export (kind foursquare_export) sends check-ins and liked places instead (foursquare-export.ts).
 */
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryRows, withMember } from "../db/client.js";
import { imports } from "../db/schema.js";
import { ingest, type Point } from "./points.js";
import { removeExport, storeExport } from "./foursquare-export.js";

export const IMPORT_KINDS = ["google_records", "google_timeline", "google_ios", "google_edits", "google_semantic", "gpx", "kml", "geojson", "csv", "arc", "foursquare_export"] as const;
const MAX_BATCH = 5000, EXPORT_BATCH = 1000;
const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });
export const srcOf = (id: string) => `import:${id}`;

export async function start(uid: string, b: { kind?: string; name?: string; bytes?: number; total?: number }) {
  if (!(IMPORT_KINDS as readonly string[]).includes(String(b.kind))) throw bad(`Kind is one of ${IMPORT_KINDS.join(", ")}.`);
  const name = String(b.name ?? "").slice(0, 200) || "Import";
  // the same file again, unfinished: resume it
  const [open] = await withMember(uid, (tx) => queryRows(tx, sql`select id, cursor, received from imports where user_id = ${uid} and state = 'running'
    and name = ${name} and bytes is not distinct from ${b.bytes ?? null} and kind = ${b.kind} order by created_at desc limit 1`));
  if (open) return { id: open.id, cursor: open.cursor, received: open.received, resumed: true };
  const id = randomBytes(8).toString("hex");
  await withMember(uid, (tx) => tx.insert(imports).values({ userId: uid, id, kind: String(b.kind), name, bytes: b.bytes ?? null,
    total: Number.isFinite(b.total) ? Math.round(b.total!) : null, createdAt: now() }));
  return { id, cursor: -1, received: 0, resumed: false };
}

/** One batch: [t, lat, lng, acc?, alt?, speed?] rows. */
export async function batch(uid: string, id: string, seq: number, rows: unknown) {
  const [imp] = await withMember(uid, (tx) => queryRows(tx, sql`select kind, state, cursor from imports where user_id = ${uid} and id = ${id}`));
  if (!imp) throw bad("No such import.", 404);
  if (imp.state !== "running") throw bad("This import is finished.", 409);
  if (!Number.isInteger(seq) || seq < 0) throw bad("Send seq, the batch number from 0.");
  if (seq <= imp.cursor) return { skipped: true, cursor: imp.cursor };
  if (seq !== imp.cursor + 1) throw bad(`Send batch ${imp.cursor + 1} next.`, 409);
  if (!Array.isArray(rows) || rows.length > MAX_BATCH) throw bad(`Send up to ${MAX_BATCH} points a batch.`);
  if (imp.kind === "foursquare_export") {
    if (rows.length > EXPORT_BATCH) throw bad(`Send up to ${EXPORT_BATCH} check-ins a batch.`);
    return withMember(uid, async (tx) => {
      const r = await storeExport(tx, id, rows);
      await tx.execute(sql`update imports set cursor = ${seq}, received = received + ${rows.length}, added = added + ${r.added},
        first_t = least(first_t, ${r.first}), last_t = greatest(last_t, ${r.last}) where user_id = ${uid} and id = ${id}`);
      return { cursor: seq, added: r.added, likes: r.likes };
    });
  }
  const ps: Point[] = [];
  for (const r of rows as any[]) {
    if (!Array.isArray(r)) continue;
    const [t, lat, lng, acc, alt, speed] = r.map((x: unknown) => (x == null ? null : Number(x)));
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat!) > 90 || Math.abs(lng!) > 180) continue;
    if (t! < 631152000 || t! > now() + 86400) continue;    // 1990 to tomorrow
    ps.push({ t: Math.round(t!), lat: lat!, lng: lng!, acc: Number.isFinite(acc) ? acc : null, alt: Number.isFinite(alt) ? alt : null, speed: Number.isFinite(speed) ? speed : null });
  }
  const r = await ingest(uid, srcOf(id), null, ps);
  const lo = ps.length ? Math.min(...ps.map((p) => p.t)) : null, hi = ps.length ? Math.max(...ps.map((p) => p.t)) : null;
  await withMember(uid, (tx) => tx.execute(sql`update imports set cursor = ${seq}, received = received + ${rows.length}, added = added + ${r.added},
    first_t = least(first_t, ${lo}), last_t = greatest(last_t, ${hi}) where user_id = ${uid} and id = ${id}`));
  return { cursor: seq, added: r.added, flagged: r.flagged };
}

export async function finish(uid: string, id: string) {
  const r = await withMember(uid, (tx) => tx.update(imports).set({ state: "done", finishedAt: now() })
    .where(and(eq(imports.userId, uid), eq(imports.id, id), eq(imports.state, "running"))).returning());
  if (!r.length) throw bad("No running import with that id.", 404);
  // the member's dashboards rebuild from their data version
  await withMember(uid, (tx) => tx.execute(sql`insert into kv(k, v) values ('data_version', '1') on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`));
  // the stays in it become visits (and so trips and tour stops): what fits in a few seconds now, the rest tonight
  await import("./visits.js").then((v) => v.fromImports(uid, Date.now() + 8_000)).catch((e) => console.error(`visits for import ${id} wait for tonight`, e));
  return r[0];
}

export const list = (uid: string) => withMember(uid, (tx) => queryRows(tx, sql`select id, kind, name, bytes, state, total, received, added, cursor, first_t, last_t, created_at, finished_at
  from imports where user_id = ${uid} and state <> 'deleted' order by created_at desc, rid desc limit 100`));

/** Remove an import: its recent points now, its compacted months at the next nightly run. */
export async function remove(uid: string, id: string) {
  const r = await withMember(uid, async (tx) => {
    const u = await tx.update(imports).set({ state: "deleting" }).where(and(eq(imports.userId, uid), eq(imports.id, id))).returning({ id: imports.id });
    if (u.length) await removeExport(tx, id);
    if (u.length) await tx.execute(sql`insert into kv(k, v) values ('data_version', '1') on conflict (user_id, k) do update set v = (coalesce(nullif(kv.v, ''), '0')::numeric + 1)::text`);
    if (u.length) await tx.execute(sql`delete from points where user_id = ${uid} and src = ${srcOf(id)}`);
    if (u.length) await tx.execute(sql`delete from held_out where kind = 'point' and ref like ${`${srcOf(id)}@%`}`);
    return u.length;
  });
  if (!r) throw bad("No such import.", 404);
  return { ok: true };
}

/** Sources being removed, which history leaves out until their months are rewritten. */
export const hiddenSources = (uid: string) => withMember(uid, (tx) => queryRows<{ id: string }>(tx, sql`select id from imports where user_id = ${uid} and state = 'deleting'`))
  .then((rs) => rs.map((r) => srcOf(r.id)));
