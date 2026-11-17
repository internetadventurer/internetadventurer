/** The storage layout: four folders, old paths still readable, the move, and long-term backups in their own bucket with their own keys. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const ENV = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
let h: Awaited<ReturnType<typeof harness>>;
let storage: typeof import("../server/features/storage.js");
beforeAll(async () => {
  Object.assign(process.env, ENV);
  h = await harness();
  storage = await import("../server/features/storage.js");
  await h.signIn("owner");
});
afterAll(async () => { for (const k of [...Object.keys(ENV), "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"]) delete process.env[k]; storage.forget(); await h.close(); });

const put = (k: string, body = "x") => h.fake.s3.set(k, { body: new TextEncoder().encode(body), type: "application/json" });
const ID = "20200101T000000000Z-full", DAILY = "20200102T000000000Z-full";   // ID is a monthly backup (long-term)

describe("storage layout", () => {
  it("maps every old path to its folder", () => {
    expect(storage.canonical(`backups/${ID}/manifest.json`)).toBe(`backups/database/${ID}/manifest.json`);
    expect(storage.canonical("master/backup-latest.json")).toBe("backups/latest.json");
    expect(storage.canonical("master/community-2026-11-01.json.gz")).toBe("backups/community/2026-11-01.json.gz");
    expect(storage.canonical("ia/offline/v1/public/abc.json")).toBe("cache/offline/v1/public/abc.json");
    expect(storage.canonical("planet.pmtiles")).toBe("tiles/planet.pmtiles");
    expect(storage.canonical("media/photos/u1/p1")).toBe("media/photos/u1/p1");
    expect(storage.canonical(`backups/database/${ID}/x`)).toBe(`backups/database/${ID}/x`);
  });

  it("reads old paths until they move, then moves everything into media/ backups/ cache/ tiles/", async () => {
    put(`backups/${ID}/manifest.json`, JSON.stringify({ id: ID, at: 1577836800, scope: "data+app", tags: ["daily", "monthly"], rows: 1, bytes: 1 }));
    put("master/backup-latest.json", "{}"); put("master/community-latest.json.gz", "z"); put("ia/offline/v1/public/abc.json", "{}");
    put("media/photos/u1/p1", "jpg"); put("planet.pmtiles", "tiles");
    expect(await (await storage.get(`backups/database/${ID}/manifest.json`))!.json()).toMatchObject({ id: ID });   // found at the old path
    let o = await h.client.json("/api/v1/admin/storage/layout");
    expect(o.folders.map((f: any) => f.folder)).toEqual(["media/", "backups/", "cache/", "tiles/"]);
    expect(o.folders.find((f: any) => f.area === "backups")).toMatchObject({ objects: 3, at_old_paths: 3, bucket: "primary", class: "STANDARD", configurable: [] });
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "start" } });
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.migration).toMatchObject({ status: "done", moved: 5 });
    const keys = [...h.fake.s3.keys()].sort();
    expect(keys).toEqual(["backups/community/latest.json.gz", `backups/database/${ID}/manifest.json`, "backups/latest.json",
      "cache/offline/v1/public/abc.json", "media/photos/u1/p1", "tiles/planet.pmtiles"]);
    expect(keys.every((k) => ["media", "backups", "cache", "tiles"].includes(k.split("/")[0]))).toBe(true);
    expect((await h.client.json("/api/v1/admin/archive")).backups ?? []).toBeDefined();
  });

  it("moves only the long-term backups to the backup bucket, after it passes a check with its own keys, verifying each copy", async () => {
    await storage.setLongTerm([ID]);
    put(`backups/database/${DAILY}/manifest.json`, JSON.stringify({ id: DAILY, at: 1577923200, scope: "data+app", tags: ["daily"], rows: 1, bytes: 1 }));
    // keys missing: the bucket is named but backups stay where they are
    let o = await h.client.json("/api/v1/admin/storage/layout");
    expect(o.buckets.backup).toMatchObject({ bucket: "internetadventurer-backup", keys: false, active: false, key_names: ["BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"] });
    expect(JSON.stringify(o)).not.toMatch(/"s"|secret-b/);                          // keys are never returned
    const bad = await h.client.req("/api/v1/admin/storage/layout", { method: "POST", json: { buckets: { backup: { bucket: "Not A Bucket" } } } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).detail).toMatch(/backup bucket name must be 3 to 63/);
    o = await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { buckets: { backup: { bucket: "ia-backup" } } } });
    expect(o.buckets.backup.check).toMatchObject({ ok: false, error: expect.stringMatching(/BACKUP_S3_ACCESS_KEY_ID/) });
    // its own keys arrive: the scheduler checks it and starts the move
    Object.assign(process.env, { BACKUP_S3_ACCESS_KEY_ID: "kb", BACKUP_S3_SECRET_ACCESS_KEY: "secret-b" });
    storage.forget();
    h.fake.s3auth.length = 0;
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.buckets.backup).toMatchObject({ active: true, check: { ok: true, current: true } });
    expect(o.migration.status).toBe("done");
    const backup = h.fake.bucket("ia-backup");
    expect(backup.get(`backups/database/${ID}/manifest.json`)).toMatchObject({ class: "STANDARD_IA" });   // Infrequent Access by default
    expect(h.fake.s3.has(`backups/database/${ID}/manifest.json`)).toBe(false);                        // deleted from the primary after the check
    expect(h.fake.s3.get(`backups/database/${DAILY}/manifest.json`)?.class ?? "STANDARD").toBe("STANDARD");   // a daily one stays
    expect(h.fake.s3.has("backups/latest.json")).toBe(true);
    expect([...backup.keys()].filter((k) => k.startsWith("backups/"))).toEqual([`backups/database/${ID}/manifest.json`]);
    expect([...backup.keys()].some((k) => k.startsWith(".ia-check/"))).toBe(false);
    // each bucket signs with its own keys
    expect(new Set(h.fake.s3auth.filter((x) => x.startsWith("ia-backup ")))).toEqual(new Set(["ia-backup kb"]));
    expect(h.fake.s3auth.some((x) => x === "ia kb")).toBe(false);
    expect(await (await storage.get(`backups/database/${ID}/manifest.json`))!.json()).toMatchObject({ id: ID });
    // new writes follow: long-term backups to the backup bucket, everything else (and media, with its class) to the primary
    await storage.put(`backups/database/${ID}/extra.json`, "{}", "application/json");
    await storage.put("backups/latest.json", "{\"new\":true}", "application/json");
    expect(backup.has(`backups/database/${ID}/extra.json`)).toBe(true);
    expect(backup.has("backups/latest.json")).toBe(false);
    await storage.delPrefix(`backups/database/${ID}/extra.json`);
    o = await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { layout: { media: { class: "STANDARD_IA" } } } });
    await storage.put("media/photos/u1/p2", "jpg", "image/jpeg");
    expect(h.fake.s3.get("media/photos/u1/p2")).toMatchObject({ class: "STANDARD_IA" });
    expect(o.folders.find((f: any) => f.area === "long-term")).toMatchObject({ bucket: "backup", class: "STANDARD_IA", at_old_paths: 0, configurable: ["class"] });
    expect(o.folders.find((f: any) => f.area === "backups")).toMatchObject({ bucket: "primary", class: "STANDARD", at_old_paths: 0 });
    // turned off: long-term backups come back to the primary bucket
    o = await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { buckets: { backup: { enabled: false } } } });
    expect(o.migration.status).toBe("running");
    await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(h.fake.s3.has(`backups/database/${ID}/manifest.json`)).toBe(true);
    expect([...backup.keys()].filter((k) => k.startsWith("backups/"))).toEqual([]);
  });

  it("keeps the original when a copy doesn't match", async () => {
    await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { buckets: { backup: { enabled: true } } } });
    put(`backups/database/${ID}/extra.json`, "abc");
    h.fake.corruptCopies = true;
    let o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.migration).toMatchObject({ status: "running", error: expect.stringMatching(/doesn't match the original/) });
    expect(h.fake.s3.has(`backups/database/${ID}/extra.json`)).toBe(true);           // the original is kept
    h.fake.corruptCopies = false;
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.migration).toMatchObject({ status: "done", error: null });
    expect(h.fake.s3.has(`backups/database/${ID}/extra.json`)).toBe(false);
  });

  it("keeps the old root map tiles until the tiles path setting points at tiles/", async () => {
    const r = await h.client.req("/api/v1/admin/storage/move", { method: "POST", json: { action: "drop-old-tiles" } });
    expect(r.status).toBe(409);
    expect((await h.newClient().get("/api/v1/admin/storage/layout")).status).toBe(401);
  });
});
