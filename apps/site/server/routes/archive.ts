/** Backups, restore, the master copy, media archive, email sign-in switches, the community roll-up and the life PDF. */
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { gzipSync } from "node:zlib";
import { auth, contactEmail, isApproved, type Member } from "../auth.js";
import { db, queryRows, withMember } from "../db/client.js";
import { user } from "../db/schema.js";
import * as archive from "../features/archive.js";
import { communityCached } from "../features/cache.js";
import { community } from "../features/community-archive.js";
import { lifePdf } from "../features/lifepdf.js";
import * as mailer from "../features/mailer.js";
import { stateGet, stateSet } from "../features/settings.js";
import * as storage from "../features/storage.js";
import { siteUrl } from "../env.js";
import type { Env } from "./types.js";

const A = "/api/v1/admin/archive";
const body = async (c: any) => c.req.json().catch(() => ({}));

async function status() {
  const [s, job, last, backups, media, health, emailSignin, daily, lastRestore] = await Promise.all([
    archive.settings(), archive.current(), stateGet("backup_last", null), archive.index(), archive.mediaStats().catch(() => []),
    stateGet("fsq_health", { fails: 0 }), stateGet("email_signin", false), stateGet("archive_daily", {}), stateGet("backup_last_restore", null)]);
  return { configured: storage.configured(), mail: mailer.configured(), settings: s, next_run: archive.nextRun(s), job: archive.summary(job), last: archive.summary(last as any), backups,
    media, foursquare: { ...(health as any), down: (health as any).fails >= 3 }, email_signin: emailSignin, daily, last_restore: lastRestore };
}

export function archiveRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------ administrator
  app.get(A, async (c) => c.json(await status()));
  app.post(`${A}/settings`, async (c) => { await archive.saveSettings(await body(c)); return c.json(await status()); });
  app.post(`${A}/backup`, async (c) => {
    const b = await body(c);
    try { await archive.start("backup", { scope: b.scope === "app" ? "app" : "data+app", tags: ["manual"], by: c.get("user").id }); }
    catch (e: any) { throw new HTTPException(409, { message: e.message }); }
    await archive.step(20_000);
    return c.json(await status());
  });
  // the Admin page calls this while a job runs: each call does up to ~40 s of it
  app.post(`${A}/step`, async (c) => { await archive.step(40_000); return c.json(await status()); });
  app.post(`${A}/restore`, async (c) => {
    const b = await body(c);
    const id = String(b.id ?? "");
    if (b.confirm !== `RESTORE ${id}`) throw new HTTPException(400, { message: `Type RESTORE ${id} to confirm. Every table is replaced from that backup (a safety backup is taken first).` });
    try { await archive.start("restore", { from: id, by: c.get("user").id }); } catch (e: any) { throw new HTTPException(409, { message: e.message }); }
    await archive.step(20_000);
    return c.json(await status());
  });
  app.post(`${A}/delete`, async (c) => {
    const b = await body(c);
    if (!(await archive.remove(String(b.id ?? "")))) throw new HTTPException(404, { message: "No such backup" });
    return c.json(await status());
  });
  app.post(`${A}/delete-all`, async (c) => {
    const b = await body(c);
    if (b.confirm !== "DELETE ALL BACKUPS") throw new HTTPException(400, { message: "Type DELETE ALL BACKUPS to confirm. Every database backup, community roll-up and latest.json is deleted for good; there is no restore point until the next backup." });
    const r = await archive.removeAll();
    console.warn(`[backups] ${c.get("user").id} deleted all backups: ${r.deleted} objects, ${r.bytes} bytes`);
    return c.json({ ...r, ...(await status()) });
  });
  // purge everything older than a day and start a fresh full backup (the clean slate)
  app.post(`${A}/purge-old`, async (c) => {
    const b = await body(c);
    if (b.confirm !== "PURGE") throw new HTTPException(400, { message: "Type PURGE to confirm. Every backup older than a day is deleted for good, then a fresh full backup starts." });
    const r = await archive.removeAll(86_400);
    console.warn(`[backups] ${c.get("user").id} purged backups older than a day: ${r.purged.length} backups, ${r.deleted} objects`);
    let started = false;
    if (b.then_backup !== false) {
      try { await archive.start("backup", { scope: "data+app", tags: ["manual"], by: c.get("user").id }); started = true; await archive.step(20_000); }
      catch (e: any) { throw new HTTPException(409, { message: `Purged ${r.purged.length} backups, but the fresh backup didn't start: ${e.message}` }); }
    }
    return c.json({ ...r, started, ...(await status()) });
  });
  app.get(`${A}/backups/:id/:path{.+}`, async (c) => {
    const r = await archive.fileStream(c.req.param("id"), c.req.param("path"));
    if (!r) throw new HTTPException(404, { message: "Not found" });
    const name = c.req.param("path").split("/").pop()!;
    return new Response(r.body, { headers: { "Content-Type": r.headers.get("content-type") ?? "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"` } });
  });
  app.post(`${A}/media`, async (c) => { const r = await archive.archiveMedia(40_000); return c.json({ ...r, ...(await status()) }); });
  app.post(`${A}/media-handles`, async (c) => {
    const b = await body(c);
    const hs = (Array.isArray(b.handles) ? b.handles : String(b.handles ?? "").split(/[\s,]+/)).map((h: string) => h.replace(/^@/, "").trim()).filter(Boolean).slice(0, 50);
    await stateSet("media_handles", hs);
    return c.json({ handles: hs });
  });
  // the master roll-up: the community file plus every approved explorer's published aggregates
  app.get(`${A}/master.json.gz`, async (c) => {
    const [com, people] = await Promise.all([community(), queryRows(db(), sql`select u.id, u.handle, u.name, u.role, u.is_public, u.created_at, s.*,
      (select json_agg(json_build_object('cc', x.cc, 'checkins', x.checkins, 'places', x.places)) from user_countries x where x.user_id = u.id) countries,
      (select count(*)::int from user_cities x where x.user_id = u.id) cities_n
      from "user" u left join user_stats s on s.user_id = u.id order by u.created_at`)]);
    const out = { format: "internetadventurer/master-v1", generated_at: new Date().toISOString(), community: com, explorers: people,
      backups: await archive.index(), settings: await queryRows(db(), sql`select k, v, at from app_state`) };
    return new Response(gzipSync(Buffer.from(JSON.stringify(out))), { headers: { "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="internetadventurer-master-${new Date().toISOString().slice(0, 10)}.json.gz"` } });
  });
  // email sign-in: the switch, and "email everyone their archive" (a one-day sign-in link each)
  app.post(`${A}/email-signin`, async (c) => { await stateSet("email_signin", Boolean((await body(c)).on)); return c.json(await status()); });
  app.post(`${A}/email-all`, async (c) => {
    if ((await body(c)).confirm !== "EMAIL EVERYONE") throw new HTTPException(400, { message: "Type EMAIL EVERYONE to confirm." });
    const people = await db().select().from(user);
    let sent = 0, skipped = 0;
    for (const u of people as Member[]) {
      const to = contactEmail(u);
      if (!isApproved(u) || !to) { skipped++; continue; }
      try {
        await auth.api.signInMagicLink({ body: { email: to, callbackURL: "/account?archive=1", metadata: { purpose: "archive" } }, headers: new Headers({ origin: siteUrl() }) });
        sent++;
      } catch { skipped++; }
    }
    return c.json({ sent, skipped });
  });

  // ------------------------------------------------------------------ everyone
  // how to sign in right now: Foursquare, plus email when the administrator turns it on or Foursquare is down hard
  app.get("/api/v1/public/auth-options", async (c) => {
    c.header("Cache-Control", "public, max-age=0, s-maxage=60");
    const [on, down] = await Promise.all([stateGet("email_signin", false), archive.foursquareDown()]);
    return c.json({ email: Boolean(on) || down, foursquare_down: down, mail: mailer.configured() });
  });
  app.get("/api/v1/public/archive/community.json", async (c) => {
    c.header("Cache-Control", "public, max-age=0, s-maxage=3600");
    c.header("Content-Disposition", `inline; filename="internetadventurer-community.json"`);
    return c.json(await communityCached("archive:community", community, 3600));
  });
  // sticker images, from the archive when we have them (so they survive Foursquare's CDN), else the original
  app.get("/api/v1/public/media/sticker/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new HTTPException(404);
    const hit = await archive.archived("sticker", id);
    if (hit) return hit;
    const s = (await queryRows(db(), sql`select image from stickers where id = ${id}`))[0];
    if (!s?.image) throw new HTTPException(404);
    return c.redirect(s.image, 302);
  });

  // ------------------------------------------------------------------ members
  app.get("/api/v1/account/life.pdf", async (c) => {
    const u = c.get("user");
    const pdf = await withMember(u.id, (tx) => lifePdf(tx, { name: u.name, handle: u.isPublic ? u.handle : null }));
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="life-on-foursquare-${u.handle ?? "explorer"}.pdf"`, "Cache-Control": "private, no-store" } });
  });
  return app;
}
