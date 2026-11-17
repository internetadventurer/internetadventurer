/** Settings: secrets only by name, everything else in the admin, old environment values imported once, then safe to delete. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  Object.assign(process.env, { MAIL_REPLY_TO: "replies@example.com", GOOGLE_PLACES_DAILY_CAP: "500", TILES_BUCKET: "old", PMTILES_URL: "https://tiles.example.com/x.pmtiles" });
  h = await harness();
  await h.signIn("owner");
});
afterAll(async () => { for (const k of ["MAIL_REPLY_TO", "GOOGLE_PLACES_DAILY_CAP", "TILES_BUCKET", "PMTILES_URL"]) delete process.env[k]; await h.close(); });
const values = async () => Object.fromEntries((await h.client.json("/api/v1/admin/settings")).settings.map((s: any) => [s.key, s]));

describe("settings", () => {
  it("imports old environment values once, and lists those names as safe to delete", async () => {
    const o = await h.client.json("/api/v1/admin/settings");
    const s = Object.fromEntries(o.settings.map((x: any) => [x.key, x]));
    expect(s["email.reply_to"]).toMatchObject({ value: "replies@example.com", source: "imported from MAIL_REPLY_TO" });
    expect(s["limits.google_places_daily"]).toMatchObject({ value: 500, source: "imported from GOOGLE_PLACES_DAILY_CAP" });
    expect(s["map.tiles_path"]).toMatchObject({ value: "", source: "default" });      // an off-site tiles URL isn't supported any more
    expect(s["services.nominatim"].value).toMatch(/\/osm\/search$/);                 // the test fakes, imported the same way
    const stale = o.stale.map((x: any) => x.name);
    expect(stale).toEqual(expect.arrayContaining(["MAIL_REPLY_TO", "GOOGLE_PLACES_DAILY_CAP", "TILES_BUCKET"]));
    expect(o.stale.find((x: any) => x.name === "TILES_BUCKET").why).toBe("no longer used");
    // changing the environment afterwards changes nothing: the setting lives in the database now
    process.env.MAIL_REPLY_TO = "other@example.com";
    expect((await values())["email.reply_to"].value).toBe("replies@example.com");
  });
  it("validates every value and says exactly what's wrong; one bad value saves nothing", async () => {
    const r = await h.client.req("/api/v1/admin/settings", { method: "POST", json: { values: { "email.from": "Us <hello@example.com>", "limits.google_places_daily": -4 } } });
    expect(r.status).toBe(400);
    expect((await r.json()).detail).toBe("Google Places requests a day: at least 0");
    expect((await values())["email.from"].value).toBe("");
    const bad = await h.client.req("/api/v1/admin/settings", { method: "POST", json: { values: { nope: 1 } } });
    expect((await bad.json()).detail).toBe("There is no setting called nope.");
    const o = await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "email.from": "Us <hello@example.com>", "limits.rate_limit_scale": 50 } } });
    expect(o.settings.find((s: any) => s.key === "email.from")).toMatchObject({ value: "Us <hello@example.com>", source: "admin" });
    const mailer = await import("../server/features/mailer.js");
    expect(mailer.sender()).toBe("Us <hello@example.com>");
  });
  it("names the keys in the environment without ever returning a value, and notes older names in use", async () => {
    const o = await h.client.json("/api/v1/admin/settings");
    const env = Object.fromEntries(o.environment.map((e: any) => [e.name, e]));
    expect(env.BETTER_AUTH_SECRET).toMatchObject({ kind: "secret", set: true, required: true });
    expect(env.BACKUP_S3_ACCESS_KEY_ID).toMatchObject({ set: false, required: false });
    expect(JSON.stringify(o)).not.toContain(process.env.BETTER_AUTH_SECRET!);
    expect(JSON.stringify(o)).not.toContain(process.env.CRON_SECRET!);
    expect((await h.newClient().get("/api/v1/admin/settings")).status).toBe(401);
  });
  it("walks through getting started, and won't finish with a required step open", async () => {
    const s = await h.client.json("/api/v1/admin/setup");
    expect(s.steps.map((x: any) => x.id)).toEqual(["site", "foursquare", "scheduler", "email", "storage", "backup", "costs", "environment"]);
    const storage = s.steps.find((x: any) => x.id === "storage");
    expect(storage).toMatchObject({ status: "todo", detail: expect.stringMatching(/S3_ACCESS_KEY_ID/) });
    const r = await h.client.req("/api/v1/admin/setup/complete", { method: "POST" });
    expect(r.status).toBe(409);
    expect((await r.json()).detail).toMatch(/still open: .*Storage/);
  });
});
