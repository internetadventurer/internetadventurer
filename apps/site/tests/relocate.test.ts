/** Moving everything in from another bucket: media and tiles move (big files in parts), the site reads from the old bucket
 * until each file has moved, old backups and cache are deleted only on confirmation, and the old bucket ends up empty. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const ENV = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia-old", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" };
let h: Awaited<ReturnType<typeof harness>>;
let storage: typeof import("../server/features/storage.js");
let relocate: typeof import("../server/features/relocate.js");
beforeAll(async () => {
  Object.assign(process.env, ENV);
  h = await harness();
  storage = await import("../server/features/storage.js");
  relocate = await import("../server/features/relocate.js");
  Object.assign(relocate.LIMITS, { part: 4, maxCopy: 10 });   // "big" means over 10 bytes here, copied 4 bytes at a time
  await h.signIn("owner");
});
afterAll(async () => { for (const k of Object.keys(ENV)) delete process.env[k]; storage.forget(); await h.close(); });

const bytes = (s: string) => ({ body: new TextEncoder().encode(s), type: "application/octet-stream" });
const path = "/api/v1/admin/storage/relocate";

describe("relocate", () => {
  it("moves the site's files into the primary bucket and deletes the old backups only when asked", async () => {
    const old = h.fake.bucket("ia-old");
    old.set("media/photos/u1/p1", bytes("jpg")); old.set("tiles/planet.pmtiles", bytes("0123456789abcdefghij"));   // 20 bytes: 5 parts
    old.set("backups/database/20200101T000000000Z-full/manifest.json", bytes("{}")); old.set("cache/offline/v1/public/a.json", bytes("{}"));
    const bad = await h.client.req(path, { method: "POST", json: { action: "start", from: "ia-old", to: "ia-old" } });
    expect(bad.status).toBe(400);
    expect((await bad.json()).detail).toMatch(/is the primary bucket/);

    // the primary becomes "ia-new" (new and empty); until a file moves, the site reads it from the old bucket
    await h.client.json("/api/v1/admin/storage/layout", { method: "POST", json: { buckets: { primary: { bucket: "ia-new" } } } });
    expect((await h.client.req(path, { method: "POST", json: { action: "finish", confirm: "DELETE OLD BACKUPS" } })).status).toBe(409);   // nothing started
    expect(await (await storage.get("media/photos/u1/p1"))).toBeNull();
    let o = await h.client.json(path, { method: "POST", json: { action: "start", from: "ia-old" } });
    // a slice ran at once; keep stepping until moved (the big file takes several parts)
    for (let i = 0; i < 10 && o.relocation.status === "running"; i++) o = await h.client.json(path, { method: "POST", json: { action: "step" } });
    expect(o.relocation).toMatchObject({ from: "ia-old", to: "ia-new", status: "moved", moved: 2, error: null, in_old: { to_move: 0, to_delete: 2 } });
    expect(new TextDecoder().decode(h.fake.bucket("ia-new").get("tiles/planet.pmtiles")!.body)).toBe("0123456789abcdefghij");   // assembled from its parts
    expect(h.fake.bucket("ia-new").has("media/photos/u1/p1")).toBe(true);
    expect([...old.keys()].sort()).toEqual(["backups/database/20200101T000000000Z-full/manifest.json", "cache/offline/v1/public/a.json"]);
    // still readable from the old bucket while it holds them
    expect(await (await storage.get("backups/database/20200101T000000000Z-full/manifest.json"))?.text()).toBe("{}");

    // the old backups go only with the exact confirmation, and the bucket is checked empty afterwards
    const no = await h.client.req(path, { method: "POST", json: { action: "finish", confirm: "yes" } });
    expect(no.status).toBe(400);
    o = await h.client.json(path, { method: "POST", json: { action: "finish", confirm: "DELETE OLD BACKUPS" } });
    expect(o.relocation).toMatchObject({ status: "done", empty: true, deleted: 2 });
    expect(old.size).toBe(0);
    expect(await storage.sourceBucket()).toBeNull();   // the site stops looking in the old bucket
  });

  it("keeps going when one copy fails: that original stays and is retried next slice", async () => {
    const old = h.fake.bucket("ia-old");
    old.set("media/photos/u2/a", bytes("aaa")); old.set("media/photos/u2/b", bytes("bbb"));
    h.fake.corruptCopies = true;   // every cross-bucket copy comes out wrong (start runs the first slice at once)
    let o = await h.client.json(path, { method: "POST", json: { action: "start", from: "ia-old" } });
    expect(o.relocation).toMatchObject({ status: "running", error: expect.stringMatching(/doesn't match the original/) });
    expect(old.has("media/photos/u2/a") && old.has("media/photos/u2/b")).toBe(true);   // both originals kept
    h.fake.corruptCopies = false;
    o = await h.client.json(path, { method: "POST", json: { action: "step" } });
    expect(o.relocation).toMatchObject({ status: "moved", error: null });
    expect(h.fake.bucket("ia-new").has("media/photos/u2/a") && h.fake.bucket("ia-new").has("media/photos/u2/b")).toBe(true);
  });

  it("is admin-only", async () => {
    expect((await h.newClient().req(path, { method: "POST", json: { action: "step" } })).status).toBe(401);
  });
});
