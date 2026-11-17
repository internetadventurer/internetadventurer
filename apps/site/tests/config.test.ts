/** Settings: secrets only by name, everything else in the admin; settings are never read from the environment. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  Object.assign(process.env, { MAIL_REPLY_TO: "replies@example.com", GOOGLE_PLACES_DAILY_CAP: "500" });
  h = await harness();
  await h.signIn("owner");
});
afterAll(async () => { for (const k of ["MAIL_REPLY_TO", "GOOGLE_PLACES_DAILY_CAP"]) delete process.env[k]; await h.close(); });
const values = async () => Object.fromEntries((await h.client.json("/api/v1/admin/settings")).settings.map((s: any) => [s.key, s]));

describe("settings", () => {
  it("ignores the environment for settings: a value set there has no effect", async () => {
    const o = await h.client.json("/api/v1/admin/settings");
    const s = Object.fromEntries(o.settings.map((x: any) => [x.key, x]));
    expect(s["email.reply_to"]).toMatchObject({ value: "", source: "default" });              // MAIL_REPLY_TO is not read
    expect(s["limits.google_places_daily"]).toMatchObject({ value: 20000, source: "default" }); // nor GOOGLE_PLACES_DAILY_CAP
    expect(o.stale).toBeUndefined();
    expect(o.renames).toEqual([]);                                                              // only current key names in the tests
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
