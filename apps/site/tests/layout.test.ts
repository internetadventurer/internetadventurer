/** The storage layout: four folders, old paths still readable, the move, and backups split into an archive bucket. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const ENV = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", AWS_ACCESS_KEY_ID: "k", AWS_SECRET_ACCESS_KEY: "s" };
let h: Awaited<ReturnType<typeof harness>>;
let storage: typeof import("../server/features/storage.js");
beforeAll(async () => {
  Object.assign(process.env, ENV);
  h = await harness();
  storage = await import("../server/features/storage.js");
  await h.signIn("owner");
});
afterAll(async () => { for (const k of [...Object.keys(ENV), "S3_ARCHIVE_BUCKET"]) delete process.env[k]; storage.forgetLayout(); await h.close(); });

const put = (k: string, body = "x") => h.fake.s3.set(k, { body: new TextEncoder().encode(body), type: "application/json" });
const ID = "20200101T000000000Z-full";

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
    put(`backups/${ID}/manifest.json`, JSON.stringify({ id: ID, at: 1577836800, scope: "data+app", tags: ["daily"], rows: 1, bytes: 1 }));
    put("master/backup-latest.json", "{}"); put("master/community-latest.json.gz", "z"); put("ia/offline/v1/public/abc.json", "{}");
    put("media/photos/u1/p1", "jpg"); put("planet.pmtiles", "tiles");
    expect(await (await storage.get(`backups/database/${ID}/manifest.json`))!.json()).toMatchObject({ id: ID });   // found at the old path
    let o = await h.client.json("/api/v1/admin/storage/layout");
    expect(o.folders.map((f: any) => f.folder)).toEqual(["media/", "backups/", "cache/", "tiles/"]);
    expect(o.folders.find((f: any) => f.area === "backups")).toMatchObject({ objects: 3, at_old_paths: 3, bucket: "primary", configurable: ["bucket", "class"] });
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "start" } });
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.migration).toMatchObject({ status: "done", moved: 5 });
    const keys = [...h.fake.s3.keys()].sort();
    expect(keys).toEqual(["backups/community/latest.json.gz", `backups/database/${ID}/manifest.json`, "backups/latest.json",
      "cache/offline/v1/public/abc.json", "media/photos/u1/p1", "tiles/planet.pmtiles"]);
    expect(keys.every((k) => ["media", "backups", "cache", "tiles"].includes(k.split("/")[0]))).toBe(true);
    expect((await h.client.json("/api/v1/admin/archive")).backups ?? []).toBeDefined();
  });

  it("splits backups into an archive bucket with Infrequent Access, and still reads them", async () => {
    const no = await h.client.req("/api/v1/admin/storage/layout", { method: "POST", json: { backups: { bucket: "archive" } } });
    expect(no.status).toBe(400);                                                   // no archive bucket set up yet
    expect((await no.json()).detail).toMatch(/R2_ARCHIVE_BUCKET/);
    process.env.S3_ARCHIVE_BUCKET = "ia-archive";
    let o = await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { backups: { bucket: "archive", class: "STANDARD_IA" }, media: { class: "STANDARD_IA" } } });
    expect(o.layout).toEqual({ backups: { bucket: "archive", class: "STANDARD_IA" }, media: { class: "STANDARD_IA" } });
    expect(o.migration.status).toBe("running");                                    // a new bucket starts the move again
    o = await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(o.migration.status).toBe("done");
    const archive = h.fake.bucket("ia-archive");
    expect(archive.get(`backups/database/${ID}/manifest.json`)).toMatchObject({ class: "STANDARD_IA" });
    expect([...h.fake.s3.keys()].some((k) => k.startsWith("backups/"))).toBe(false);
    expect(await (await storage.get(`backups/database/${ID}/manifest.json`))!.json()).toMatchObject({ id: ID });
    // new writes follow the layout: backups to the archive bucket, media with its class
    await storage.put("backups/latest.json", "{\"new\":true}", "application/json");
    expect(archive.has("backups/latest.json")).toBe(true);
    await storage.put("media/photos/u1/p2", "jpg", "image/jpeg");
    expect(h.fake.s3.get("media/photos/u1/p2")).toMatchObject({ class: "STANDARD_IA" });
    expect((await storage.list("backups/database/")).map((x) => x.key)).toEqual([`backups/database/${ID}/manifest.json`]);
    // and back again
    o = await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { backups: { bucket: "primary", class: "STANDARD" } } });
    await h.client.json("/api/v1/admin/storage/move", { method: "POST", json: { action: "step" } });
    expect(h.fake.s3.has(`backups/database/${ID}/manifest.json`)).toBe(true);
    expect(archive.size).toBe(0);
  });

  it("keeps the old root map tiles until PMTILES_URL points at tiles/", async () => {
    const r = await h.client.req("/api/v1/admin/storage/move", { method: "POST", json: { action: "drop-old-tiles" } });
    expect(r.status).toBe(409);
    expect((await h.newClient().get("/api/v1/admin/storage/layout")).status).toBe(401);
  });
});
