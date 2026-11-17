/**
 * The ops clean-up: provider rules on their own (Vercel deployments, Kubernetes revisions, GitHub runs), and the
 * whole run through the admin API against the fake object store, in normal and aggressive (low-cost) mode.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { FAKE_PORT } from "./setup.js";
import { choose } from "../server/cleanup/providers/vercel.js";
import { oldReplicaSets } from "../server/cleanup/providers/kubernetes.js";
import { oldRuns } from "../server/cleanup/providers/github.js";
import { policy } from "../server/cleanup/index.js";

const DAY = 86_400, NOW = 1_800_000_000;
const dep = (uid: string, daysAgo: number, target: string | null, state = "READY") => ({ uid, url: `${uid}.vercel.app`, state, target, created: (NOW - daysAgo * DAY) * 1000 });

describe("clean-up rules", () => {
  it("aggressive mode keeps only the live deployment and one rollback; normal keeps the configured count", () => {
    const all = [dep("live", 0, "production"), dep("p1", 1, "production"), dep("p2", 2, "production"), dep("p3", 3, "production"),
      dep("pre-new", 1, null), dep("pre-old", 30, null), dep("bad", 5, "production", "ERROR"), dep("me", 9, null)];
    const low = choose(all, "live", "me", policy("low").deployments, NOW);
    expect(low.kept.sort()).toEqual(["live", "me", "p1"].sort());       // live, the one running this code, one rollback
    expect(low.old.map((d) => d.uid)).toEqual(["p2", "p3"]);
    expect(low.previews.map((d) => d.uid).sort()).toEqual(["pre-new", "pre-old"]);   // every preview but the running one
    expect(low.failed.map((d) => d.uid)).toEqual(["bad"]);
    const normal = choose(all, "live", null, { keep: 3, previewDays: 14, failedDays: 1 }, NOW);
    expect(normal.old.map((d) => d.uid)).toEqual(["p3"]);
    expect(normal.previews.map((d) => d.uid)).toEqual(["pre-old"]);
    // a rollback made an older deployment live: it stays, whatever its age
    expect(choose(all, "p3", null, { keep: 2, previewDays: 0, failedDays: 0 }, NOW).kept).toContain("p3");
  });

  it("Kubernetes keeps the running revision plus rollbacks; GitHub keeps the newest runs of each workflow", () => {
    const rs = [{ name: "a", replicas: 2, revision: 5, at: 0 }, { name: "b", replicas: 0, revision: 4, at: 0 }, { name: "c", replicas: 0, revision: 3, at: 0 }, { name: "d", replicas: 0, revision: 2, at: 0 }];
    expect(oldReplicaSets(rs, 2).map((r) => r.name)).toEqual(["c", "d"]);
    const runs = [1, 2, 3, 4].map((i) => ({ id: i, workflow: 7, at: NOW - i * 10 * DAY, done: true })).concat([{ id: 9, workflow: 8, at: NOW - 90 * DAY, done: true }]);
    expect(oldRuns(runs, 2, NOW - 15 * DAY).map((r) => r.id)).toEqual([3, 4]);   // workflow 8's only run stays
  });

  it("low-cost mode keeps one daily, weekly and monthly backup and the newest yearly", () => {
    expect(policy("minimal")).toMatchObject({ aggressive: true, backups: { keep: { daily: 1, weekly: 1, monthly: 1, yearly: 1 } } });
    expect(policy("normal")).toMatchObject({ aggressive: false, backups: { keep: null } });
  });
});

const fake = `http://127.0.0.1:${FAKE_PORT}`;
const ENV = { S3_ENDPOINT: `${fake}/s3`, S3_BUCKET: "ia", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s", OWNER_EMAIL: "owner@example.com" };
let h: Awaited<ReturnType<typeof harness>>;
const saved: Record<string, string | undefined> = {};
beforeAll(async () => {
  for (const k of Object.keys(ENV)) saved[k] = process.env[k];
  Object.assign(process.env, ENV);
  h = await harness();
  await h.signIn("owner");
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  (await import("../server/features/storage.js")).forget();
  await h.close();
});
const put = (k: string, daysAgo = 0) => h.fake.s3.set(k, { body: new TextEncoder().encode("x"), type: "application/json", at: Date.now() - daysAgo * DAY * 1000 });
const backup = (id: string, daysAgo: number, tags: string[]) =>
  h.fake.s3.set(`backups/database/${id}/manifest.json`, { body: new TextEncoder().encode(JSON.stringify({ id, at: Math.floor(Date.now() / 1000) - daysAgo * DAY, scope: "data+app", tags, rows: 1, bytes: 1 })), type: "application/json" });

describe("clean-up runs", () => {
  it("lists what's stale without touching it, then removes it on a typed confirmation and emails the owner", async () => {
    put("cache/offline/v1/public/old.json", 60); put("cache/offline/v1/public/fresh.json", 1);
    put("places/fsq-os/2026-09-09/manifest.json"); put("places/fsq-os/2026-10-14/manifest.json"); put("places/fsq-os/2026-11-11/manifest.json");
    h.fake.s3.set("places/fsq-os/latest.json", { body: new TextEncoder().encode(JSON.stringify({ release: "2026-11-11" })), type: "application/json" });
    h.fake.s3uploads.set("stuck", { key: "backups/big.bin", bucket: "ia", at: Date.now() - 5 * DAY * 1000, parts: new Map(), type: "application/octet-stream" });

    const s = await h.client.json("/api/v1/admin/cleanup");
    expect(s.providers.find((p: any) => p.id === "storage")).toMatchObject({ ready: true });
    expect(s.providers.find((p: any) => p.id === "vercel")).toMatchObject({ ready: false });    // no cleanup token, not on Vercel
    const plan = await (await h.client.req("/api/v1/admin/cleanup/plan", { method: "POST", json: {} })).json();
    const kinds = Object.fromEntries(plan.findings.map((f: any) => [f.kind, f.targets.map((t: any) => t.ref)]));
    expect(kinds.cache).toEqual(["cache/offline/v1/public/old.json"]);
    expect(kinds.fsq_os).toEqual(["2026-09-09"]);                                                // the live release and the one before stay
    expect(kinds.multipart).toEqual(["primary|backups/big.bin|stuck"]);
    expect(h.fake.s3.has("cache/offline/v1/public/old.json")).toBe(true);                        // a dry run changes nothing

    expect((await h.client.req("/api/v1/admin/cleanup/run", { method: "POST", json: {} })).status).toBe(400);   // needs the typed confirmation
    const { outbox } = await import("../server/features/mailer.js");
    outbox.length = 0;
    const r = await (await h.client.req("/api/v1/admin/cleanup/run", { method: "POST", json: { confirm: "CLEAN UP" } })).json();
    expect(r.run.finished).toBeTruthy();
    expect(h.fake.s3.has("cache/offline/v1/public/old.json")).toBe(false);
    expect(h.fake.s3.has("cache/offline/v1/public/fresh.json")).toBe(true);
    expect(h.fake.s3.has("places/fsq-os/2026-09-09/manifest.json")).toBe(false);
    expect(h.fake.s3.has("places/fsq-os/2026-10-14/manifest.json")).toBe(true);
    expect(h.fake.s3uploads.has("stuck")).toBe(false);
    expect(r.runs[0]).toMatchObject({ by: expect.stringMatching(/^admin:/), finished: expect.any(Number) });
    expect(outbox.at(-1)).toMatchObject({ to: "owner@example.com", subject: expect.stringMatching(/^Clean-up finished/) });
  });

  it("in low-cost mode trims backups to one of each kind and keeps the newest yearly", async () => {
    backup("d1", 1, ["daily"]); backup("d2", 2, ["daily"]); backup("d3", 3, ["daily"]);
    backup("w1", 7, ["weekly"]); backup("w2", 14, ["weekly"]);
    backup("m1", 30, ["monthly"]); backup("m2", 60, ["monthly"]);
    backup("y1", 400, ["yearly"]); backup("y2", 800, ["yearly"]);
    await h.client.req("/api/v1/admin/costs", { method: "POST", json: { mode: "low" } });
    const plan = await (await h.client.req("/api/v1/admin/cleanup/plan", { method: "POST", json: {} })).json();
    expect(plan.policy.aggressive).toBe(true);
    expect(plan.findings.find((f: any) => f.kind === "backups").targets.map((t: any) => t.ref).sort()).toEqual(["d2", "d3", "m2", "w2", "y2"]);
    await h.client.req("/api/v1/admin/costs", { method: "POST", json: { mode: "auto" } });
  });

  it("the monthly run starts once a month from the scheduler", async () => {
    const cleanup = await import("../server/cleanup/index.js");
    const { stateSet } = await import("../server/features/settings.js");
    await stateSet("cleanup", { current: null, runs: [], monthly_at: 0 });
    expect(await cleanup.tick(20_000)).toBeNull();                 // never on the first tick after it ships
    await stateSet("cleanup", { current: null, runs: [], monthly_at: 1 });   // last ran long ago
    const first = await cleanup.tick(20_000);
    expect(first).toMatchObject({ by: "schedule" });
    expect(await cleanup.tick(20_000)).toBeNull();                 // already ran this month
  });
});
