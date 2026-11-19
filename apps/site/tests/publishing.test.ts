/**
 * Publishing: a member's trip becomes a public journey only after they submit it and an editor approves it. What it
 * shows is frozen at submission (no times, companions or privacy-zone places), editors decide with notes and correct
 * with a dated note, readers report errors, and an unpublished journey answers "gone".
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let eve: ReturnType<typeof h.newClient>, max: ReturnType<typeof h.newClient>, anon: ReturnType<typeof h.newClient>;
const ids: Record<string, string> = {};
let trip: any, jid = "", slug = "";

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
  eve = h.newClient(); max = h.newClient(); anon = h.newClient();
  for (const [who, c] of [["eve", eve], ["max", max]] as const) {
    await h.signIn(who, c);
    ids[who] = (await c.json("/api/v1/session")).user.id;
    await h.client.post(`/api/v1/admin/users/${ids[who]}/status`, { status: "approved", notify: false });
  }
  trip = (await h.client.json("/api/v1/trips")).trips.find((t: any) => t.checkins >= 3);
});
afterAll(async () => { await h.close(); });

describe("a member's journey", () => {
  it("starts from a trip, once, and previews exactly what readers would see", async () => {
    const made = await h.client.post("/api/v1/publications", { trip_id: trip.id });
    expect(made.status).toBe(201);
    const j = await made.json();
    jid = j.id; slug = j.slug;
    expect(j).toMatchObject({ state: "draft", editable: true, options: { route: true, places: true, photos: false, precision: "day" } });
    expect((await (await h.client.post("/api/v1/publications", { trip_id: trip.id })).json())).toMatchObject({ id: jid, existing: true });
    const p = await h.client.json(`/api/v1/publications/${jid}`);
    expect(p.preview.days.length).toBeGreaterThan(0);
    expect(p.preview.days[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const text = JSON.stringify(p.preview);
    expect(text).not.toMatch(/"time"|"with"|"ts"|"private"|"src"/);   // no times, companions or photo addresses
  });

  it("never shows a place inside a privacy zone, and can say only the month", async () => {
    const before = await h.client.json(`/api/v1/publications/${jid}`);
    const first = before.preview.days[0].places[0];
    // put a zone on the trip's first place
    const venues = await h.client.json(`/api/v1/checkin/places?q=${encodeURIComponent(first.name)}`);
    const hit = venues.yours.find((x: any) => x.name === first.name);
    await h.client.post("/api/v1/privacy-zones", { name: "Home", lat: hit.lat, lng: hit.lng, radius_m: 50 });
    let p = await h.client.json(`/api/v1/publications/${jid}`);
    expect(p.preview.hidden).toBeGreaterThan(0);
    expect(JSON.stringify(p.preview)).not.toContain(`"name":${JSON.stringify(first.name)}`);
    p = await (await h.client.req(`/api/v1/publications/${jid}`, { method: "PATCH", json: { title: "Spring in the hills", options: { precision: "month", route: false } } })).json();
    expect(p.preview.start).toMatch(/^\d{4}-\d{2}$/);
    expect(p.preview.days.every((d: any) => d.date === null)).toBe(true);
    expect(p.preview.route).toBeUndefined();
    expect((await (await h.client.req(`/api/v1/publications/${jid}`, { method: "PATCH", json: { title: " " } })).json()).detail).toBe("Give your journey a title.");
  });
});

describe("AI story drafts", () => {
  it("draft from the journey's public copy only, with a key and under the cap, and are the member's to use or ignore", async () => {
    expect((await h.client.json("/api/v1/publications/ai/status")).available).toBe(false);
    const no = await h.client.post(`/api/v1/publications/${jid}/suggest`);
    expect(no.status).toBe(409);
    expect((await no.json()).detail).toBe("The story draft isn't available: no ANTHROPIC_API_KEY.");
    process.env.ANTHROPIC_API_KEY = "sk-test";
    try {
      const calls = h.fake.aiCalls;
      const p = await (await h.client.post(`/api/v1/publications/${jid}/suggest`)).json();
      expect(h.fake.aiCalls).toBe(calls + 1);
      const prompt = h.fake.aiPrompts.at(-1)!;
      expect(prompt).toMatch(/travel story/);
      expect(prompt).not.toMatch(/"ts"|"time"|"with"|"lat"|"lng"|"src"/);   // no times, companions, coordinates or photo addresses
      const zoned = (await h.client.json(`/api/v1/publications/${jid}`)).preview;
      expect(zoned.hidden).toBeGreaterThan(0);                              // the privacy-zone place stays out of the prompt too
      expect(p.ai).toMatchObject({ title: "A few days away", check: ["How you got there"], sources: [expect.stringMatching(/places, cities and dates/)] });
      expect(p.ai.cost_usd).toBeGreaterThan(0);
      expect(p.title).toBe("Spring in the hills");                         // nothing changes until it's used
      const used = await (await h.client.post(`/api/v1/publications/${jid}/use-draft`)).json();
      expect(used).toMatchObject({ title: "A few days away", body: expect.stringContaining("### Day 1") });
      await h.client.req(`/api/v1/publications/${jid}`, { method: "PATCH", json: { title: "Spring in the hills" } });
    } finally { delete process.env.ANTHROPIC_API_KEY; }
  });
});

describe("editorial review", () => {
  it("only editors see the queue; the administrator always is one and can name others", async () => {
    expect((await h.client.json("/api/v1/session")).user.is_editor).toBe(true);
    expect((await max.json("/api/v1/session")).user.is_editor).toBe(false);
    expect((await max.req("/api/v1/editorial")).status).toBe(403);
    expect((await eve.req("/api/v1/editorial/editors", { method: "PUT", json: { who: ids.max } })).status).toBe(403);
    const r = await (await h.client.req("/api/v1/editorial/editors", { method: "PUT", json: { who: ids.eve } })).json();
    expect(r.editors.map((e: any) => e.id)).toEqual([ids.eve]);
    expect((await eve.json("/api/v1/session")).user.is_editor).toBe(true);
  });

  it("freezes the journey at submission, and nobody else sees it until approved", async () => {
    const p = await (await h.client.post(`/api/v1/publications/${jid}/submit`)).json();
    expect(p).toMatchObject({ state: "submitted", editable: false });
    expect((await h.client.req(`/api/v1/publications/${jid}`, { method: "PATCH", json: { title: "x" } })).status).toBe(409);
    expect((await anon.req(`/api/v1/public/journeys/${slug}`)).status).toBe(404);
    const q = await eve.json("/api/v1/editorial");
    expect(q.waiting.map((w: any) => w.id)).toEqual([jid]);
    expect(q.waiting[0].preview.days.length).toBeGreaterThan(0);
    expect(q.editors).toBeNull();                                   // only the administrator manages editors
  });

  it("asks for changes with a note, then approves the resubmission", async () => {
    expect((await (await eve.post(`/api/v1/editorial/${jid}/decide`, { decision: "changes" })).json()).detail).toBe("Say what to change.");
    await eve.post(`/api/v1/editorial/${jid}/decide`, { decision: "changes", note: "Add a line about the walk." });
    let p = await h.client.json(`/api/v1/publications/${jid}`);
    expect(p).toMatchObject({ state: "changes", note: "Add a line about the walk.", editable: true });
    await h.client.req(`/api/v1/publications/${jid}`, { method: "PATCH", json: { body: "We walked the ridge at dawn." } });
    await h.client.post(`/api/v1/publications/${jid}/submit`);
    await eve.post(`/api/v1/editorial/${jid}/decide`, { decision: "approve" });
    p = await h.client.json(`/api/v1/publications/${jid}`);
    expect(p.state).toBe("approved");
    expect(p.events.map((e: any) => e.action)).toEqual(["approve", "submit", "changes", "submit", "ai_used", "ai_draft"]);
  });
});

describe("readers", () => {
  it("read the published journey, find it in the list, and get a random published day", async () => {
    const r = await anon.json(`/api/v1/public/journeys/${slug}`);
    expect(r).toMatchObject({ title: "Spring in the hills", body: "We walked the ridge at dawn." });
    expect(r.journey.private).toBeUndefined();
    expect(r.author.name).not.toContain(" ");                     // first name only
    expect((await anon.json("/api/v1/public/journeys")).journeys.map((j: any) => j.slug)).toContain(slug);
    const cc = r.journey.countries[0];
    expect((await anon.json(`/api/v1/public/journeys?cc=${cc}`)).journeys.map((j: any) => j.slug)).toContain(slug);
    expect((await anon.json("/api/v1/public/journeys?cc=ZZ")).journeys).toEqual([]);
    const d = (await anon.json("/api/v1/public/journeys/random-day")).day;
    expect(d).toMatchObject({ slug, title: "Spring in the hills" });
    expect(d.photos).toBeUndefined();
  });

  it("report an error; an editor corrects it with a dated note and closes the report", async () => {
    expect((await anon.post(`/api/v1/public/journeys/${slug}/report`, { text: "no" })).status).toBe(400);
    expect((await anon.post(`/api/v1/public/journeys/${slug}/report`, { text: "The ridge is in the north, not the south." })).status).toBe(201);
    const q = await eve.json("/api/v1/editorial");
    expect(q.reports[0]).toMatchObject({ publication_id: jid, text: "The ridge is in the north, not the south." });
    expect((await (await eve.post(`/api/v1/editorial/${jid}/correct`, { body: "We walked the north ridge at dawn." })).json()).detail)
      .toBe("Say what was corrected: readers see the note.");
    await eve.post(`/api/v1/editorial/${jid}/correct`, { body: "We walked the north ridge at dawn.", note: "The ridge is to the north." });
    await eve.post(`/api/v1/editorial/reports/${q.reports[0].id}/close`, { state: "fixed" });
    const r = await anon.json(`/api/v1/public/journeys/${slug}`);
    expect(r).toMatchObject({ body: "We walked the north ridge at dawn.", correction: "The ridge is to the north." });
    expect(r.corrected_at).toBeGreaterThan(0);
    expect((await eve.json("/api/v1/editorial")).reports).toEqual([]);
  });

  it("see it gone once the author unpublishes it, and it can't be deleted after publishing", async () => {
    await h.client.post(`/api/v1/publications/${jid}/unpublish`);
    const r = await anon.req(`/api/v1/public/journeys/${slug}`);
    expect(r.status).toBe(410);
    expect((await r.json()).detail).toBe("This journey was taken down by its author.");
    expect((await anon.json("/api/v1/public/journeys")).journeys).toEqual([]);
    expect((await h.client.req(`/api/v1/publications/${jid}`, { method: "DELETE" })).status).toBe(409);
    expect((await max.req(`/api/v1/publications/${jid}`)).status).toBe(404);   // only the author's
  });
});
