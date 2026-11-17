/** Durability: backups to object storage, retention, restore, media archive, master and community files, the life
 * PDF, email sign-in (switch, Foursquare-down, direct link) and emailing everyone their archive. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FAKE_PORT } from "./setup.js";
import { harness } from "./harness.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
beforeAll(() => { Object.assign(process.env, { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" }); });
afterAll(() => { for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) delete process.env[k]; });
let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const run = async (c: any) => { let s = await c.json("/api/v1/admin/archive"); for (let i = 0; i < 50 && s.job && !s.job.done && !s.job.error; i++) s = await c.json("/api/v1/admin/archive/step", { method: "POST" }); return s; };

describe("archive", () => {
  it("backs up everything, restores it exactly, and keeps the media", async () => {
    await h.signIn("owner");
    await h.client.post("/api/v1/sync/restart");
    await h.drain();
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const count = async () => Object.fromEntries((await db().execute(sql`select 'checkins' t, count(*)::int n from checkins union all select 'venues', count(*)::int from venues
      union all select 'user', count(*)::int from "user" union all select 'sites', count(*)::int from sites union all select 'stickers', count(*)::int from stickers`)).rows.map((r: any) => [r.t, r.n]));
    // RLS hides member rows from the owner connection, so count the member's own
    const mine = async () => (await h.client.json("/api/v1/status")).totals;
    const before = { ...(await count()), ...(await mine()) };

    let s = await h.client.json("/api/v1/admin/archive");
    expect(s.configured).toBe(true);
    expect(s.settings.schedule).toBe("daily");
    await h.client.json("/api/v1/admin/archive/backup", { method: "POST", json: { scope: "data+app" } });
    s = await run(h.client);
    expect(s.job.error).toBeNull();
    expect(s.backups.length).toBe(1);
    const id = s.backups[0].id;
    expect(s.backups[0].rows).toBeGreaterThan(100);
    const man = await (await h.client.get(`/api/v1/admin/archive/backups/${id}/manifest.json`)).json();
    expect(man.tables.checkins.rows).toBeGreaterThan(0);
    expect(man.app.migrations).toBeGreaterThanOrEqual(1);   // the baseline, plus any since
    expect(h.fake.s3.has(`backups/database/${id}/app/app.json`)).toBe(true);
    // a second backup can't start while one runs; an app-only one is small
    await h.client.json("/api/v1/admin/archive/backup", { method: "POST", json: { scope: "app" } });
    s = await run(h.client);
    expect(s.backups.length).toBe(2);
    const appOnly = s.backups.find((b: any) => b.scope === "app");
    expect((await h.client.post("/api/v1/admin/archive/restore", { id: appOnly.id, confirm: `RESTORE ${appOnly.id}` })).status).toBe(409);
    expect((await h.client.post("/api/v1/admin/archive/restore", { id, confirm: "yes" })).status).toBe(400);

    // Eve joins, is in the backup, then deletes her account: a restore must not bring her back
    const eve = h.newClient();
    await h.signIn("eve", eve);
    await h.client.json("/api/v1/admin/archive/backup", { method: "POST", json: { scope: "data+app" } });
    s = await run(h.client);
    // the new full backup (two backups in the same second can tie on order, so don't rely on position)
    const id2 = s.backups.find((b: any) => b.scope !== "app" && b.id !== id).id;
    expect((await eve.json("/api/authentication/delete-user", { method: "POST", json: {} })).success).toBe(true);

    // damage the data, then restore
    await db().execute(sql`delete from sites where collection = 'unesco'`);
    await db().execute(sql`update "user" set name = 'Changed' where role = 'admin'`);
    await h.client.json("/api/v1/admin/archive/restore", { method: "POST", json: { id: id2, confirm: `RESTORE ${id2}` } });
    s = await run(h.client);
    expect(s.job.error).toBeNull();
    expect(s.job.kind).toBe("restore");
    expect(s.last_restore.from).toBe(id2);
    expect(((await db().execute(sql`select count(*)::int n from "user" where name like 'Eve%'`)).rows[0] as any).n).toBe(0);
    expect({ ...(await count()), ...(await mine()) }).toEqual(before);
    expect((await h.client.json("/api/v1/session")).user.name).not.toBe("Changed");   // still signed in, data back
    expect(s.backups.some((b: any) => b.tags.includes("pre-restore"))).toBe(true);

    // retention: daily backups beyond 7 go
    const archive = await import("../server/features/archive.js");
    for (let i = 0; i < 9; i++) h.fake.s3.set(`backups/2020010${i}T000000000Z-full/manifest.json`, { body: new TextEncoder().encode(JSON.stringify({ id: `2020010${i}T000000000Z-full`, at: 1577836800 + i * 86400, scope: "data+app", tags: ["daily"], rows: 1, bytes: 1 })), type: "application/json" });
    const gone = await archive.prune();
    expect(gone.length).toBe(6);   // 9 daily, keep 3 (and the newest data backup, which is a newer real one)

    // media: sticker images are copied once and served from storage
    await db().execute(sql`update stickers set image = ${`${fake}/img/` } || id || '.png'`);
    const m = await h.client.json("/api/v1/admin/archive/media", { method: "POST" });
    expect(m.copied).toBeGreaterThan(0);
    const sid = ((await db().execute(sql`select id from stickers limit 1`)).rows[0] as any).id;
    const img = await h.newClient().get(`/api/v1/public/media/sticker/${sid}`);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect((await h.client.json("/api/v1/admin/archive/media", { method: "POST" })).copied).toBe(0);   // nothing new

    // master and community files, and the life PDF
    const master = await h.client.get("/api/v1/admin/archive/master.json.gz");
    expect(master.headers.get("content-type")).toBe("application/gzip");
    const com = await h.newClient().json("/api/v1/public/archive/community.json");
    expect(com.format).toBe("internetadventurer/community-v1");
    expect(com.collections.length).toBeGreaterThan(10);
    expect(JSON.stringify(com)).not.toMatch(/"email"/);
    const pdf = await h.client.get("/api/v1/account/life.pdf");
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    // anyone else: no admin endpoints
    expect((await h.newClient().get("/api/v1/admin/archive")).status).toBe(401);
  });

  it("records monthly and yearly backups as long-term (for the backup bucket) and keeps daily ones out", async () => {
    const archive = await import("../server/features/archive.js"), settings = await import("../server/features/settings.js");
    const man = (id: string, tags: string[], i: number) => h.fake.s3.set(`backups/database/${id}/manifest.json`,
      { body: new TextEncoder().encode(JSON.stringify({ id, at: 1577836800 + i * 86400, scope: "data+app", tags, rows: 1, bytes: 1 })), type: "application/json" });
    man("20200101T000000000Z-full", ["daily", "monthly"], 0); man("20200102T000000000Z-full", ["daily"], 1); man("20200103T000000000Z-full", ["yearly"], 2);
    await archive.index(true);
    expect(await settings.stateGet("storage_long_term", [])).toEqual(["20200101T000000000Z-full", "20200103T000000000Z-full"]);
    const j = await archive.start("backup", { tags: ["daily", "monthly"], by: "test" });   // a new monthly one, long-term from its first file
    expect(await settings.stateGet<string[]>("storage_long_term", [])).toContain(j.id);
    await archive.control("stop", "test");
  });

  it("email sign-in: off by default, on by switch or when Foursquare is down; links work once", async () => {
    await h.signIn("owner");
    const anon = h.newClient();
    expect((await anon.json("/api/v1/public/auth-options")).email).toBe(false);
    const { outbox } = await import("../server/features/mailer.js");
    // the direct way always works for an existing account; unknown addresses get nothing (and no hint)
    const n0 = outbox.length;
    expect((await anon.post("/api/authentication/sign-in/magic-link", { email: "nobody@example.com", callbackURL: "/" })).status).toBe(200);
    expect(outbox.length).toBe(n0);
    const me = (await h.client.json("/api/v1/session")).user;
    await anon.post("/api/authentication/sign-in/magic-link", { email: me.email, callbackURL: "/" });
    const mail = outbox.at(-1)!;
    expect(mail.subject).toBe("Sign in to Internet Adventurer");
    const link = new URL(mail.text.match(/https?:\/\/\S+magic-link\/verify\S+/)![0]);
    const v = await anon.get(`${link.pathname}${link.search}`);
    // the Foursquare connection (and the other devices' sessions) survive the first email sign-in
    expect((await h.client.json("/api/v1/session")).user?.id).toBe(me.id);
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    expect(((await db().execute(sql`select count(*)::int n from account where user_id = ${me.id}`)).rows[0] as any).n).toBe(1);
    expect(v.status).toBeLessThan(400);
    expect((await anon.json("/api/v1/session")).user.id).toBe(me.id);
    const again = h.newClient();
    await again.get(`${link.pathname}${link.search}`);
    expect((await again.json("/api/v1/session")).user).toBeNull();   // used once

    await h.client.post("/api/v1/admin/archive/email-signin", { on: true });
    expect((await anon.json("/api/v1/public/auth-options")).email).toBe(true);
    await h.client.post("/api/v1/admin/archive/email-signin", { on: false });
    const { stateSet } = await import("../server/features/settings.js");
    await stateSet("fsq_health", { fails: 3, since: 1, last: 2 });
    expect((await anon.json("/api/v1/public/auth-options"))).toMatchObject({ email: true, foursquare_down: true });
    // the health probe brings it back when Foursquare answers
    const archive = await import("../server/features/archive.js");
    await archive.probeFoursquare();
    expect((await anon.json("/api/v1/public/auth-options")).foursquare_down).toBe(false);

    // email everyone their archive
    expect((await h.client.post("/api/v1/admin/archive/email-all", { confirm: "no" })).status).toBe(400);
    const r = await h.client.json("/api/v1/admin/archive/email-all", { method: "POST", json: { confirm: "EMAIL EVERYONE" } });
    expect(r.sent).toBe(1);
    expect(outbox.at(-1)!.subject).toBe("Your Internet Adventurer archive");
  });
  it("pauses scheduled backups and the daily roll-up until a time, and deletes every backup only with the exact confirmation", async () => {
    await h.signIn("owner");
    await run(await h.client.post("/api/v1/admin/archive/backup", { scope: "app" }).then(() => h.client));
    h.fake.s3.set("backups/community/2026-11-01.json.gz", { body: new Uint8Array([1]), type: "application/gzip" });
    h.fake.s3.set("master/backup-latest.json", { body: new Uint8Array([1]), type: "application/json" });     // an old path too
    h.fake.s3.set("media/photos/u1/p1", { body: new Uint8Array([1]), type: "image/jpeg" });
    const until = new Date(Date.now() + 7 * 86400_000).toISOString();
    let s = await h.client.json("/api/v1/admin/archive/settings", { method: "POST", json: { paused_until: until } });
    expect(s.settings.paused_until).toBe(Math.floor(Date.parse(until) / 1000));
    expect(s.next_run).toBeGreaterThanOrEqual(s.settings.paused_until);                // the next run waits for the pause
    const { nextRun } = await import("../server/features/archive.js");
    const base = { schedule: "weekly", hour: 3, weekday: 1, paused_until: null } as any;
    expect(new Date(nextRun(base, new Date("2026-11-17T12:00:00Z"))! * 1000).toISOString()).toBe("2026-11-23T03:00:00.000Z");
    const bad = await h.client.req("/api/v1/admin/archive/settings", { method: "POST", json: { paused_until: "2001-01-01T00:00:00Z" } });
    expect((await bad.json()).detail).toBe("The pause has to end in the future.");
    const archive = await import("../server/features/archive.js");
    const before = [...h.fake.s3.keys()].filter((k) => k.startsWith("backups/community/")).length;
    const t = await archive.tick(5_000);
    expect(t.started).toBeUndefined();                                                 // no scheduled backup while paused
    expect(t.master).toBeUndefined();                                                  // nor the daily roll-up
    expect([...h.fake.s3.keys()].filter((k) => k.startsWith("backups/community/")).length).toBe(before);
    const no = await h.client.req("/api/v1/admin/archive/delete-all", { method: "POST", json: { confirm: "yes" } });
    expect(no.status).toBe(400);
    expect((await no.json()).detail).toMatch(/Type DELETE ALL BACKUPS/);
    const r = await h.client.json("/api/v1/admin/archive/delete-all", { method: "POST", json: { confirm: "DELETE ALL BACKUPS" } });
    expect(r.deleted).toBeGreaterThan(2);
    expect(r.backups).toEqual([]);
    expect([...h.fake.s3.keys()].filter((k) => k.startsWith("backups/") || k.startsWith("master/"))).toEqual([]);
    expect(h.fake.s3.has("media/photos/u1/p1")).toBe(true);                           // media is not a backup
    s = await h.client.json("/api/v1/admin/archive/settings", { method: "POST", json: { paused_until: null } });
    expect(s.settings.paused_until).toBeNull();
  });
  it("starts fresh: purges backups older than a day, keeps today's, and runs a new full backup", async () => {
    await h.signIn("owner");
    const { stateSet } = await import("../server/features/settings.js");
    h.fake.s3.set("backups/database/20200101T000000000Z-full/manifest.json", { body: new TextEncoder().encode(JSON.stringify({ id: "20200101T000000000Z-full", at: 1577836800, scope: "data+app", tags: ["daily"], rows: 1, bytes: 1 })), type: "application/json" });
    h.fake.s3.set("backups/community/2020-01-01.json.gz", { body: new Uint8Array([1]), type: "application/gzip" });
    const today = new Date().toISOString().slice(0, 10);
    h.fake.s3.set(`backups/community/${today}.json.gz`, { body: new Uint8Array([1]), type: "application/gzip" });
    void stateSet;
    const no = await h.client.req("/api/v1/admin/archive/purge-old", { method: "POST", json: { confirm: "purge" } });
    expect((await no.json()).detail).toMatch(/Type PURGE/);
    let r = await h.client.json("/api/v1/admin/archive/purge-old", { method: "POST", json: { confirm: "PURGE" } });
    expect(r.purged).toEqual(["20200101T000000000Z-full"]);
    expect(r.started).toBe(true);
    expect(h.fake.s3.has("backups/community/2020-01-01.json.gz")).toBe(false);
    expect(h.fake.s3.has(`backups/community/${today}.json.gz`)).toBe(true);                // today's stays
    r = await run(h.client);
    expect(r.backups.map((b: any) => b.scope)).toEqual(["data+app"]);                         // only the fresh one
  });
});
