/** Backups to a member's own S3-compatible bucket: saved only after a test write, the whole export written, on a
 * schedule, the secret never shown or written, the endpoint guarded in production, removal. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_PORT } from "./setup.js";
import { harness } from "./harness.js";

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const SECRET = "my-own-s3cret-value-123";
let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const owner = async () => {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
};
const target = (over: Record<string, string> = {}) => ({ endpoint: `${fake}/s3`, region: "auto", bucket: "mine", prefix: "me/",
  key_id: "AKIAEXAMPLEKEY1234", secret: SECRET, schedule: "weekly", ...over });
const text = (o?: { body: Uint8Array }) => (o ? new TextDecoder().decode(o.body) : "");

describe("own backups", () => {
  it("saves a bucket only after a test write, then writes the whole export there", async () => {
    await owner();
    const c = h.client;
    expect((await c.json("/api/v1/account/backup")).configured).toBe(false);
    // a bucket that refuses the write is never saved, and says why
    const refused = await c.req("/api/v1/account/backup", { method: "PUT", body: JSON.stringify(target({ endpoint: `${fake}/nowhere` })), headers: { "content-type": "application/json" } });
    expect(refused.status).toBe(400);
    expect((await refused.json()).detail).toContain("Your bucket refused the write");
    expect((await c.json("/api/v1/account/backup")).configured).toBe(false);
    const nameless = await c.req("/api/v1/account/backup", { method: "PUT", body: JSON.stringify(target({ bucket: "" })), headers: { "content-type": "application/json" } });
    expect(nameless.status).toBe(400);

    const saved = await c.json("/api/v1/account/backup", { method: "PUT", body: JSON.stringify(target()), headers: { "content-type": "application/json" } });
    expect(saved).toMatchObject({ configured: true, bucket: "mine", prefix: "me", key_id: "…1234", schedule: "weekly", where: "mine/me/internetadventurer/" });
    expect(JSON.stringify(saved)).not.toContain(SECRET);
    const bucket = h.fake.bucket("mine");
    expect(bucket.has("me/internetadventurer/.write-test")).toBe(true);

    const ran = await c.json("/api/v1/account/backup/run", { method: "POST" });
    expect(ran.last).toMatchObject({ ok: true });
    expect(ran.running).toBeNull();
    const latest = JSON.parse(text(bucket.get("me/internetadventurer/latest.json")));
    const dir = latest.folder as string;
    expect(dir).toMatch(/^me\/internetadventurer\/\d{4}-\d{2}-\d{2}T[\d-]+Z\/$/);
    // the same export as the download: the manifest, everything else, and every synced table, row for row
    const manifest = JSON.parse(text(bucket.get(`${dir}account.json`)));
    expect(manifest.format).toBe("internetadventurer/export-v2");
    expect(bucket.has(`${dir}more.json`)).toBe(true);
    const checkins = [...bucket.keys()].filter((k) => k.startsWith(`${dir}tables/checkins-`)).flatMap((k) => text(bucket.get(k)).trim().split("\n"));
    expect(checkins).toHaveLength(manifest.tables.find((t: any) => t.name === "checkins").rows);
    expect(JSON.parse(checkins[0])._rowid).toBeTruthy();
    // the secret is in none of it
    for (const k of bucket.keys()) expect(text(bucket.get(k))).not.toContain(SECRET);
  });

  it("backs up on its schedule, keeps the saved secret when it isn't given again, and forgets everything on removal", async () => {
    await owner();
    const c = h.client, json = { "content-type": "application/json" };
    await c.json("/api/v1/account/backup", { method: "PUT", body: JSON.stringify(target({ schedule: "daily" })), headers: json });
    // never backed up, so it's due now
    const own = await import("../server/features/own-backup.js");
    expect(await own.tick(20_000)).toMatchObject({ due: 1, ran: 1 });
    const v = await c.json("/api/v1/account/backup");
    expect(v.last.ok).toBe(true);
    expect(v.next).toBe(v.last.at + 86_400);
    expect(await own.tick(5_000)).toMatchObject({ due: 0 });
    // change only the schedule: the secret stays
    const changed = await c.json("/api/v1/account/backup", { method: "PUT", body: JSON.stringify(target({ secret: "", schedule: "off" })), headers: json });
    expect(changed).toMatchObject({ configured: true, schedule: "off", next: null });
    // removed: no settings, and nothing due
    expect(await c.json("/api/v1/account/backup", { method: "DELETE" })).toEqual({ configured: false });
    expect(await own.tick(5_000)).toMatchObject({ due: 0 });
    const gone = await c.req("/api/v1/account/backup/run", { method: "POST" });
    expect(gone.status).toBe(400);
  });

  it("in production, allows only https to a public host name", async () => {
    const { checkEndpoint } = await import("../server/features/own-backup.js");
    const was = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(checkEndpoint("https://abc123.r2.cloudflarestorage.com/")).toBe("https://abc123.r2.cloudflarestorage.com");
      expect(checkEndpoint("")).toBeNull();
      for (const bad of ["http://s3.example.com", "https://169.254.169.254", "https://localhost", "https://[::1]", "https://minio.internal",
        "https://storage:9000", "https://s3.example.com:8443", "https://user:pw@s3.example.com", "https://s3.example.com/bucket", "not a url"])
        expect(() => checkEndpoint(bad), bad).toThrow();
    } finally { process.env.NODE_ENV = was; }
  });
});
