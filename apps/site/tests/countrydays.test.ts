/** Days per country per year: each local day counts once per country, from check-ins and from visits, with which
 * witness saw it; another member's days never show. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); await h.signIn("owner"); await h.client.post("/api/v1/sync/restart"); await h.drain(); });
afterAll(async () => { await h.close(); });

describe("days per country", () => {
  it("counts each day once per country, year by year, and says which witness saw it", async () => {
    const d = await h.client.json("/api/v1/stats/country-days");
    expect(d.years.length).toBeGreaterThan(0);
    const y = d.years[0];
    expect(y.countries[0]).toMatchObject({ cc: expect.stringMatching(/^[A-Z]{2}$/), days: expect.any(Number), checkin_days: expect.any(Number), visit_days: expect.any(Number) });
    for (const c of y.countries) {
      expect(c.days).toBeGreaterThanOrEqual(Math.max(c.checkin_days, c.visit_days));
      expect(c.days).toBeLessThanOrEqual(c.checkin_days + c.visit_days);
      expect(c.days).toBeLessThanOrEqual(366);
    }
    // the all-years totals are the sum of the years
    const cc = d.countries[0].cc;
    expect(d.countries[0].days).toBe(d.years.flatMap((x: any) => x.countries).filter((c: any) => c.cc === cc).reduce((n: number, c: any) => n + c.days, 0));
    // someone else sees only their own (none yet)
    const eve = h.newClient(); await h.signIn("eve", eve);
    const id = (await eve.json("/api/v1/session")).user.id;
    await h.client.post(`/api/v1/admin/users/${id}/status`, { status: "approved", notify: false });
    expect((await eve.json("/api/v1/stats/country-days")).countries).toEqual([]);
  });
});
