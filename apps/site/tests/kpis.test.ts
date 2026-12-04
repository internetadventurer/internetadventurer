/**
 * Admin › KPIs: every product KPI with its source; reader events counted per day and never who (and not at all under
 * Do Not Track / GPC); the privacy incident log; accuracy audits on the administrator's own data; administrator only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";
import { sql } from "drizzle-orm";
import { db } from "../server/db/client.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });

const kpi = (r: any, name: string) => r.kpis.find((k: any) => k.name === name);

describe("KPIs", () => {
  it("reports all 21 KPIs in four groups, each with a source", async () => {
    const r = await h.client.json("/api/v1/admin/kpis?fresh=1");
    expect(r.kpis).toHaveLength(21);
    expect(new Set(r.kpis.map((k: any) => k.group))).toEqual(new Set(["Archive", "Editorial", "Audience", "Quality"]));
    for (const k of r.kpis) expect(k.source).toBeTruthy();
    expect(r.members_counted).toBeGreaterThan(0);
    const v = kpi(r, "Location verification rate");
    expect(v.value).toBeGreaterThan(0); expect(v.value).toBeLessThanOrEqual(100);
    expect(kpi(r, "Imported media classified").value).toBeGreaterThanOrEqual(0);
    expect(kpi(r, "Media provenance coverage").value).toBe(100);
    expect(kpi(r, "Public privacy incidents")).toMatchObject({ value: 0, target: "0" });
  });

  it("counts reader events anonymously: domains only, yes/no only, nothing under Do Not Track or GPC", async () => {
    const v = h.newClient();
    expect((await v.post("/api/v1/public/event", { name: "referral", detail: "https://www.news.example/story?id=secret" })).status).toBe(204);
    await v.post("/api/v1/public/event", { name: "returning", detail: "yes" });
    await v.post("/api/v1/public/event", { name: "returning", detail: "no" });
    await v.post("/api/v1/public/event", { name: "returning", detail: "maybe" });                 // ignored
    // the browser batches events into one request
    expect((await v.post("/api/v1/public/event", { events: [{ name: "story_end", path: "/journey/some-slug" }, { name: "pin_click", path: "/place/united-states" }] })).status).toBe(204);
    await v.post("/api/v1/public/event", { name: "steal_cookies", path: "/" });                     // ignored
    // a page's error in the browser: its type and route only; anything else in the detail is dropped
    await v.post("/api/v1/public/event", { name: "client_error", path: "/journey/some-slug", detail: "TypeError" });
    await v.post("/api/v1/public/event", { name: "client_error", path: "/explorer", detail: "Cannot read secret of user 42" });
    await v.req("/api/v1/public/event", { method: "POST", json: { name: "referral", detail: "https://dnt.example/" }, headers: { dnt: "1" } });
    await v.req("/api/v1/public/event", { method: "POST", json: { name: "referral", detail: "https://gpc.example/" }, headers: { "sec-gpc": "1" } });
    await v.post("/api/v1/public/beacon", { path: "/journey/some-slug" });
    const r = await h.client.json("/api/v1/admin/kpis?fresh=1");
    expect(kpi(r, "Referral traffic")).toMatchObject({ value: 1 });
    expect(kpi(r, "Referral traffic").detail).toContain("news.example");
    expect(JSON.stringify(r)).not.toMatch(/secret|dnt\.example|gpc\.example|some-slug|maybe|steal/);
    expect(kpi(r, "Returning readers").value).toBe(50);
    expect(kpi(r, "Travel story completion").value).toBe(100);
    expect(kpi(r, "Map interactions").value).toBeGreaterThan(0);
    const { flush } = await import("../server/features/analytics.js");
    await flush();
    const errs = (await db().execute(sql`select a, b from ui_daily where kind = 'error' and b like 'browser %' order by b`)).rows;
    expect(errs).toEqual([{ a: "/explorer", b: "browser Error" }, { a: "/journey/:slug", b: "browser TypeError" }]);
  });

  it("keeps a privacy incident log, and the 30-day count follows it", async () => {
    expect((await h.client.post("/api/v1/admin/kpis/incidents", {})).status).toBe(400);
    const add = await h.client.post("/api/v1/admin/kpis/incidents", { what: "A circle-only check-in showed on a public page", affected: 1 });
    expect(add.status).toBe(201);
    const { incidents } = await add.json();
    expect(incidents[0]).toMatchObject({ what: expect.stringContaining("circle-only"), affected: 1, fixed_at: null });
    let r = await h.client.json("/api/v1/admin/kpis");
    expect(kpi(r, "Public privacy incidents").value).toBe(1);
    const fixed = await (await h.client.post(`/api/v1/admin/kpis/incidents/${incidents[0].id}/fixed`, { cause: "Cache kept an old copy" })).json();
    expect(fixed.incidents[0]).toMatchObject({ cause: "Cache kept an old copy", fixed_at: expect.any(Number) });
    r = await h.client.json("/api/v1/admin/kpis");
    expect(kpi(r, "Public privacy incidents").detail).toMatch(/^0 open/);
    expect((await h.client.post("/api/v1/admin/kpis/incidents/nope/fixed", {})).status).toBe(404);
  });

  it("audits found trips on the administrator's own data", async () => {
    expect((await h.client.get("/api/v1/admin/kpis/audit/everything")).status).toBe(400);
    const s = await h.client.json("/api/v1/admin/kpis/audit/trips");
    expect(s.items.length).toBeGreaterThan(0);
    const it0 = s.items[0];
    expect(it0).toMatchObject({ item: expect.any(String), name: expect.any(String), start: expect.any(String) });
    expect(await h.client.json("/api/v1/admin/kpis/audit", { method: "POST", json: { kind: "trips", item: it0.item, correct: true } })).toEqual({ ok: 1, n: 1 });
    // answered items aren't offered again
    expect((await h.client.json("/api/v1/admin/kpis/audit/trips")).items.map((x: any) => x.item)).not.toContain(it0.item);
    expect((await h.client.post("/api/v1/admin/kpis/audit", { kind: "trips", item: it0.item })).status).toBe(400);
    const r = await h.client.json("/api/v1/admin/kpis");
    expect(kpi(r, "Journey reconstruction accuracy").detail).toContain("audit: 1 of 1 right");
    expect((await h.client.json("/api/v1/admin/kpis/audit/duplicates")).items).toEqual(expect.any(Array));
  });

  it("is for the administrator only", async () => {
    const v = h.newClient();
    expect([401, 403]).toContain((await v.get("/api/v1/admin/kpis")).status);
    expect([401, 403]).toContain((await v.post("/api/v1/admin/kpis/incidents", { what: "x" })).status);
  });
});
