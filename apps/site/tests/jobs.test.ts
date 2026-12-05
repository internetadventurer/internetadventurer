/**
 * @purpose The data jobs in Vercel Sandbox: off by default, held to the monthly cap, started with the repository at the
 *   deployed commit, settled to their real cost when the script reports back, and the sandbox stopped then.
 * @why Sandbox is paid compute; a job must never start unasked, run twice at once, or cost more than the cap allows.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
const calls: { method: string; path: string; auth: string | null; body: any }[] = [];
beforeAll(async () => {
  h = await harness();
  Object.assign(process.env, { VERCEL_TOKEN: "vt", VERCEL_TEAM_ID: "team_x", VERCEL_PROJECT_ID: "prj_x", HF_TOKEN: "hf", NOMINATIM_EMAIL: "ops@example.org" });
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any, init?: any) => {
    const url = new URL(String(input));
    if (url.host !== "api.vercel.com") return real(input, init);
    calls.push({ method: init?.method ?? "GET", path: url.pathname, auth: new Headers(init?.headers).get("authorization"), body: init?.body ? JSON.parse(init.body) : null });
    const body = url.pathname === "/v2/sandboxes" ? { sandbox: { name: "x", currentSessionId: "sbx_1" } } : { cmdId: "cmd_1" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterAll(async () => { vi.restoreAllMocks(); for (const k of ["VERCEL_TOKEN", "VERCEL_TEAM_ID", "VERCEL_PROJECT_ID", "HF_TOKEN", "NOMINATIM_EMAIL"]) delete process.env[k]; await h.close(); });

describe("data jobs in Vercel Sandbox", () => {
  it("are off by default, and the cron route needs the secret", async () => {
    // the cron routes reach the cron check, not the sign-in wall (Vercel Cron sends no session)
    for (const path of ["/api/v1/vercel/jobs/places", "/api/v1/vercel/reference"]) {
      const r = await h.newClient().req(path);
      expect(r.status).toBe(401);
      expect(await r.text()).toMatch(/cron secret/);
    }
    const r = await h.newClient().json("/api/v1/vercel/jobs/places", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/Data jobs are off/) });
    expect(calls).toEqual([]);
  });

  it("start under the cap, run once at a time, settle on the report and stop the sandbox", async () => {
    await h.signIn("owner");
    await h.client.json("/api/v1/admin/settings", { method: "POST", json: { values: { "jobs.sandbox": true, "jobs.monthly_usd": 2 } } });
    const cron = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };
    // the worldwide import could cost up to $6.82: over a $2 cap, so it never starts
    expect(await h.newClient().json("/api/v1/vercel/jobs/fsq_os", cron)).toMatchObject({ ok: false });
    // tiles only run when the site serves them
    expect((await h.newClient().json("/api/v1/vercel/jobs/tiles", cron)).message).toMatch(/not in use/);
    const started = await h.newClient().json("/api/v1/vercel/jobs/places", cron);
    expect(started).toMatchObject({ ok: true, message: expect.stringMatching(/at most \$1\.79/) });
    const create = calls.find((c) => c.path === "/v2/sandboxes")!;
    expect(create.auth).toBe("Bearer vt");
    expect(create.body).toMatchObject({ projectId: "prj_x", runtime: "python3.13", persistent: false, resources: { vcpus: 2, memory: 4096 },
      source: { type: "git", url: "https://github.com/internetadventurer/internetadventurer.git", depth: 1 } });
    const cmd = calls.find((c) => c.path === "/v2/sandboxes/sessions/sbx_1/cmd")!;
    expect(cmd.body.args).toEqual(["ops/jobs/sandbox-run.sh", "uv", "run", "ops/jobs/places/enrich.py", "--minutes", "300"]);
    expect(cmd.body.env).toMatchObject({ JOB: "places", HF_TOKEN: "hf", NOMINATIM_EMAIL: "ops@example.org", CRON_SECRET: process.env.CRON_SECRET });
    expect(cmd.body.env.MAPBOX_SECRET_TOKEN).toBeUndefined();   // paid: only when asked for by name
    // a second start while it runs is refused, and so is anything that no longer fits under the cap
    expect((await h.newClient().json("/api/v1/vercel/jobs/places", cron)).message).toMatch(/already running/);
    expect((await h.client.json("/api/v1/admin/jobs")).spent).toBe(1.79);
    // the script reports back: the run is settled to its real length and the sandbox stopped
    expect((await h.newClient().req("/api/v1/system/jobs/done", { method: "POST", json: { job: "places", code: 0, tail: "x" } })).status).toBe(401);
    const done = await h.newClient().json("/api/v1/system/jobs/done", { method: "POST", ...cron, json: { job: "places", code: 0, tail: "done: 1,204 places" } });
    expect(done.cost).toBeLessThan(0.1);
    expect(calls.some((c) => c.path === "/v2/sandboxes/sessions/sbx_1/stop")).toBe(true);
    const st = await h.client.json("/api/v1/admin/jobs");
    expect(st.spent).toBeLessThan(0.1);
    expect(st.jobs.find((j: any) => j.id === "places").last).toMatchObject({ code: 0, tail: "done: 1,204 places" });
  });
});
