/** Linked photo libraries: Immich and PhotoPrism stand-ins. Keys checked before keeping, private addresses refused,
 * locations become points, Immich thumbnails kept small on object storage, and unlinking removes it all. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { FAKE_PORT, PORT_OFFSET } from "./setup.js";
import { harness } from "./harness.js";

const LIB = 18590 + PORT_OFFSET, base = `http://127.0.0.1:${LIB}`;
const s3 = `http://127.0.0.1:${FAKE_PORT}`;
let h: Awaited<ReturnType<typeof harness>>, lib: any;
const T = (d: number) => new Date(Date.UTC(2023, 5, d, 10)).toISOString();

function library() {
  const app = new Hono();
  const immichOk = (c: any) => c.req.header("x-api-key") === "immich-key-123";
  app.get("/immich/api/users/me", (c) => (immichOk(c) ? c.json({ id: "u1" }) : c.json({}, 401)));
  app.post("/immich/api/search/metadata", async (c) => {
    if (!immichOk(c)) return c.json({}, 401);
    const { page } = await c.req.json();
    const items = page === 1
      ? [{ id: "a1", localDateTime: T(1), exifInfo: { latitude: 48.8584, longitude: 2.2945, city: "Paris" } }, { id: "a2", localDateTime: T(2), exifInfo: {} }]
      : [{ id: "a3", localDateTime: T(3), exifInfo: { latitude: 41.4036, longitude: 2.1744, city: "Barcelona" } }];
    return c.json({ assets: { items, nextPage: page === 1 ? "2" : null } });
  });
  app.post("/immich/api/search/smart", async (c) => (immichOk(c) && (await c.req.json()).query === "cathedral" ? c.json({ assets: { items: [{ id: "a3" }] } }) : c.json({ assets: { items: [] } })));
  app.get("/immich/api/assets/:id/thumbnail", (c) => new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
  app.get("/pp/api/v1/photos", (c) => {
    if (c.req.header("authorization") !== "Bearer pp-token-1234") return c.json({}, 401);
    if (c.req.query("count") === "1") return c.json([]);
    return c.json([{ UID: "p1", TakenAt: T(5), Lat: 35.6762, Lng: 139.6503, PlaceCity: "Tokyo", PlaceCountry: "jp" }, { UID: "p2", TakenAt: T(6), Lat: 0, Lng: 0 }]);
  });
  return app;
}

beforeAll(async () => {
  Object.assign(process.env, { S3_ENDPOINT: `${s3}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" });
  h = await harness();
  await h.signIn("owner");
  const { serve } = await import("@hono/node-server");
  lib = serve({ fetch: library().fetch, port: LIB });
});
afterAll(async () => {
  for (const k of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "PHOTOS_ALLOW_PRIVATE"]) delete process.env[k];
  lib?.close(); await h.close();
});

describe("photo libraries", () => {
  it("refuses private addresses and wrong keys, links Immich, reads locations into points and keeps thumbnails", async () => {
    delete process.env.PHOTOS_ALLOW_PRIVATE;
    expect((await h.client.post("/api/v1/photo-libraries", { kind: "immich", url: `${base}/immich`, key: "immich-key-123" })).status).toBe(400);   // http, private
    expect((await h.client.post("/api/v1/photo-libraries", { kind: "immich", url: "https://127.0.0.1/immich", key: "immich-key-123" })).status).toBe(400);
    process.env.PHOTOS_ALLOW_PRIVATE = "1";   // this suite's stand-ins run on this machine
    expect((await h.client.post("/api/v1/photo-libraries", { kind: "immich", url: `${base}/immich`, key: "wrong-key-000" })).status).toBe(502);
    const src = await h.client.json("/api/v1/photo-libraries", { method: "POST", json: { kind: "immich", url: `${base}/immich/`, key: "immich-key-123" } });
    expect(src).toMatchObject({ kind: "immich", host: `127.0.0.1:${LIB}` });
    const r = await h.client.json(`/api/v1/photo-libraries/${src.id}/sync`, { method: "POST" });
    expect(r).toMatchObject({ added: 3, thumbnails: 3, done: true });
    const from = Date.UTC(2023, 5, 1) / 1000, to = Date.UTC(2023, 5, 30) / 1000;
    const ps = (await h.client.json(`/api/v1/photo-libraries/photos?from=${from}&to=${to}`)).photos;
    expect(ps.map((p: any) => [p.remote_id, p.city])).toEqual([["a1", "Paris"], ["a2", null], ["a3", "Barcelona"]]);
    expect(ps[0].open_url).toBe(`${base}/immich/photos/a1`);
    const th = await h.client.req(ps[0].thumb);
    expect(th.status).toBe(200);
    expect(th.headers.get("content-type")).toBe("image/jpeg");
    // only photos with a location become points, under their own source
    const imports = (await h.client.json("/api/v1/imports")).imports;
    expect(imports.find((i: any) => i.id === `ph_${src.id}`)).toMatchObject({ kind: "photos", added: 2, state: "done" });
    // the key is never shown back
    const list = await h.client.json("/api/v1/photo-libraries");
    expect(JSON.stringify(list)).not.toContain("immich-key-123");
    // unlinking removes photos, thumbnails and their points
    await h.client.req(`/api/v1/photo-libraries/${src.id}`, { method: "DELETE" });
    expect((await h.client.json(`/api/v1/photo-libraries/photos?from=${from}&to=${to}`)).photos).toEqual([]);
    expect((await h.client.req(ps[0].thumb)).status).toBe(404);
    expect((await h.client.json("/api/v1/imports")).imports.find((i: any) => i.id === `ph_${src.id}`).state).toBe("deleting");
  });

  it("links PhotoPrism: locations as points, items open in the library, 0,0 isn't a place", async () => {
    const src = await h.client.json("/api/v1/photo-libraries", { method: "POST", json: { kind: "photoprism", url: `${base}/pp`, key: "pp-token-1234" } });
    expect(await h.client.json(`/api/v1/photo-libraries/${src.id}/sync`, { method: "POST" })).toMatchObject({ added: 2, thumbnails: 0, done: true });
    const ps = (await h.client.json(`/api/v1/photo-libraries/photos?from=${Date.UTC(2023, 5, 1) / 1000}&to=${Date.UTC(2023, 5, 30) / 1000}`)).photos;
    expect(ps.map((p: any) => [p.remote_id, p.lat, p.cc, p.thumb])).toEqual([["p1", 35.6762, "JP", null], ["p2", null, null, null]]);
    expect(ps[0].open_url).toBe(`${base}/pp/library/browse?view=cards&q=uid:p1`);
  });

  it("uploads: details and a thumbnail, never the original; duplicates of a library photo are hidden; memories, nearby and smart search", async () => {
    const lib = await h.client.json("/api/v1/photo-libraries", { method: "POST", json: { kind: "immich", url: `${base}/immich`, key: "immich-key-123" } });
    await h.client.json(`/api/v1/photo-libraries/${lib.id}/sync`, { method: "POST" });
    const hex = (c: string) => c.repeat(64);
    const lastYear = new Date(); lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1);
    const items = [
      { id: hex("a"), taken_at: Date.parse(T(1)) / 1000 + 1, lat: 48.8584, lng: 2.2945 },   // the same moment and place as Immich's a1
      { id: hex("b"), taken_at: Math.floor(lastYear.getTime() / 1000), lat: 41.4036, lng: 2.1744 },   // a year ago today
      { id: hex("c"), taken_at: Date.parse(T(7)) / 1000 },   // no location
      { id: "not-a-hash", taken_at: 1 },
    ];
    const up = await h.client.json("/api/v1/photo-libraries/uploads", { method: "POST", json: { items } });
    expect(up).toMatchObject({ added: 3, located: 2, skipped: 1, duplicates: 1 });
    // the upload library appears beside Immich and can't be "synced"
    const libs = (await h.client.json("/api/v1/photo-libraries")).sources;
    const uploads = libs.find((x: any) => x.kind === "upload");
    expect(uploads).toMatchObject({ items: 3, host: null });
    expect((await h.client.post(`/api/v1/photo-libraries/${uploads.id}/sync`)).status).toBe(409);
    // a thumbnail for an uploaded photo: small WebP/JPEG only
    const put = (id: string, body: Uint8Array<ArrayBuffer>, type: string) => h.client.req(`/api/v1/photo-libraries/uploads/${id}/thumb`, { method: "PUT", headers: { "content-type": type }, body });
    expect((await put(hex("b"), new Uint8Array([1, 2, 3]), "image/webp")).status).toBe(200);
    expect((await put(hex("b"), new Uint8Array(3), "image/svg+xml")).status).toBe(400);
    expect((await put(hex("d"), new Uint8Array(3), "image/webp")).status).toBe(404);
    // June: the duplicate upload of a1 is hidden; the library's copy stays
    const june = (await h.client.json(`/api/v1/photo-libraries/photos?from=${Date.UTC(2023, 5, 1) / 1000}&to=${Date.UTC(2023, 5, 30) / 1000}`)).photos;
    expect(june.filter((p: any) => p.remote_id === "a1")).toHaveLength(1);
    expect(june.find((p: any) => p.remote_id === hex("a"))).toBeUndefined();
    // memories: on this day a year ago
    const m = await h.client.json("/api/v1/photo-libraries/memories");
    expect(m.on_this_day[0]).toMatchObject({ years_ago: 1 });
    expect(m.on_this_day[0].items[0]).toMatchObject({ remote_id: hex("b"), thumb: expect.stringContaining("/api/v1/photo-libraries/thumb/") });
    // near a place
    const near = (await h.client.json("/api/v1/photo-libraries/near?lat=41.4036&lng=2.1744&radius=300")).photos;
    expect(near.map((p: any) => p.remote_id).sort()).toEqual(["a3", hex("b")].sort());
    // search by what's in a photo, through Immich
    expect((await h.client.json("/api/v1/photo-libraries/search?q=cathedral")).results.map((r: any) => r.remote_id)).toEqual(["a3"]);
    expect((await h.client.json("/api/v1/photo-libraries/search?q=volcano")).results).toEqual([]);
  });
});
