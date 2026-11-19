/** On this day: waking days split at sleeps, in local time, with the agenda by city and neighbours. */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
let withMember: typeof import("../server/db/client.js").withMember;
let day: typeof import("../server/features/day.js");

// Tokyo is UTC+9 (540 minutes). Local times below; stored as UTC.
const at = (local: string, tz = 540) => Date.parse(`${local}:00Z`) / 1000 - tz * 60;

beforeAll(async () => {
  h = await harness();
  ({ withMember } = await import("../server/db/client.js"));
  day = await import("../server/features/day.js");
  const { db } = await import("../server/db/client.js");
  const { user } = await import("../server/db/schema.js");
  const { upsertVenue } = await import("../server/sync/venues.js");
  await db().insert(user).values({ id: "daym", name: "daym", email: "daym@x.invalid", role: "member" }).onConflictDoNothing();
  await withMember("daym", async (tx) => {
    const v = (id: string, name: string, lat: number, lng: number, city: string, cc: string) =>
      upsertVenue(tx, { id, name, categories: [{ name: "Spot" }], location: { lat, lng, city, cc } });
    await v("cafe", "Morning Café", 35.66, 139.70, "Tokyo", "JP");
    await v("shrine", "Meiji Shrine", 35.676, 139.699, "Tokyo", "JP");
    await v("bar", "Golden Gai Bar", 35.694, 139.704, "Tokyo", "JP");
    await v("ramen", "Late Ramen", 35.69, 139.70, "Tokyo", "JP");
    await v("station", "Kyoto Station", 34.985, 135.758, "Kyoto", "JP");
    await v("temple", "Fushimi Inari", 34.967, 135.773, "Kyoto", "JP");
    const add = (id: string, local: string, vid: string, shout?: string, raw: object = {}) =>
      tx.execute(sql`insert into checkins(id, created_at, tz_offset, venue_id, shout, raw)
        values (${id}, ${at(local)}, 540, ${vid}, ${shout ?? null}, ${JSON.stringify({ id, ...raw })})`);
    // 2023-04-05: a day in Tokyo that runs past midnight, then a sleep
    await add("a1", "2023-04-05T08:10", "cafe", "Coffee first");
    await add("a2", "2023-04-05T10:30", "shrine", undefined, { with: [{ firstName: "Mika", lastName: "S" }] });
    await add("a3", "2023-04-05T22:45", "bar");
    await add("a4", "2023-04-06T01:20", "ramen");          // after midnight, but no sleep yet: still the 5th
    // 2023-04-06: up again at 09:00 (a 7h40m sleep), train to Kyoto
    await add("b1", "2023-04-06T09:00", "station");
    await add("b2", "2023-04-06T13:15", "temple");
    // a year later, the same calendar day
    await add("c1", "2024-04-05T12:00", "cafe");
  });
  // another member who checks in every hour for six days straight: no sleep gap at all
  await db().insert(user).values({ id: "dayh", name: "dayh", email: "dayh@x.invalid", role: "member" }).onConflictDoNothing();
  await withMember("dayh", async (tx) => {
    const t0 = Date.parse("2011-04-01T00:30:00Z") / 1000;
    for (let i = 0; i < 6 * 24; i++)
      await tx.execute(sql`insert into checkins(id, created_at, tz_offset, raw) values (${`h${i}`}, ${t0 + i * 3600}, 0, '{}')`);
  });
});
afterAll(async () => { await h.close(); });

describe("on this day", () => {
  it("keeps a late night with the day it began, in local time, grouped by city", async () => {
    const d: any = await withMember("daym", (tx) => day.day(tx, "2023-04-05"));
    expect(d.entries.map((e: any) => e.id)).toEqual(["a1", "a2", "a3", "a4"]);
    expect(d.entries.map((e: any) => e.time)).toEqual(["08:10", "10:30", "22:45", "01:20"]);
    expect(d).toMatchObject({ weekday: "Wednesday", start: "08:10", end: "01:20", minutes: 17 * 60 + 10, utc: "UTC+9", gap_hours: 5 });
    expect(d.cities).toEqual([{ city: "Tokyo", cc: "JP", from: "08:10", to: "01:20", stops: [1, 2, 3, 4] }]);
    expect(d.entries[0].shout).toBe("Coffee first");
    expect(d.entries[1].with).toEqual(["Mika S"]);
    expect(d.entries[1].after_min).toBe(140);
    expect(d.km).toBeGreaterThan(0);
    expect(d.next).toBe("2023-04-06");
  });

  it("starts the next day after a sleep, across cities, with neighbours both ways", async () => {
    const d: any = await withMember("daym", (tx) => day.day(tx, "2023-04-06"));
    expect(d.entries.map((e: any) => e.id)).toEqual(["b1", "b2"]);
    expect(d.cities.map((c: any) => c.city)).toEqual(["Kyoto"]);
    expect(d.prev).toBe("2023-04-05");   // where the previous waking day started, not the 01:20 checkin's date
    expect(d.next).toBe("2024-04-05");
    // a shorter sleep gap can't merge them (7h40m > 5h); a 9-hour "sleep" does
    const merged: any = await withMember("daym", (tx) => day.day(tx, "2023-04-05", 9));
    expect(merged.entries.map((e: any) => e.id)).toEqual(["a1", "a2", "a3", "a4", "b1", "b2"]);
    expect(merged.cities.map((c: any) => c.city)).toEqual(["Tokyo", "Kyoto"]);
  });

  it("lists every year with checkins on this calendar day, and handles empty and bad dates", async () => {
    const y = await withMember("daym", (tx) => day.years(tx, "04-05"));
    expect(y.map((r) => r.date)).toEqual(["2024-04-05", "2023-04-05"]);
    const empty: any = await withMember("daym", (tx) => day.day(tx, "2023-06-01"));
    expect(empty.entries).toEqual([]);
    expect(empty.prev).toBe("2023-04-06");
    expect(empty.next).toBe("2024-04-05");
    await expect(withMember("daym", (tx) => day.day(tx, "05/17/2023"))).rejects.toThrow(/2024-05-17/);
    expect(await withMember("daym", (tx) => day.latest(tx))).toBe("2024-04-05");
  });
  it("cuts a stretch with no sleep at each local midnight, the same way from any starting point", async () => {
    const latest = await withMember("dayh", (tx) => day.latest(tx));
    expect(latest).toBe("2011-04-06");
    for (const date of ["2011-04-01", "2011-04-03", "2011-04-06"]) {
      const d: any = await withMember("dayh", (tx) => day.day(tx, date));
      expect(d.entries).toHaveLength(24);
      expect(d.entries[0].local_date).toBe(date);
    }
    const mid: any = await withMember("dayh", (tx) => day.day(tx, "2011-04-03"));
    expect([mid.prev, mid.next]).toEqual(["2011-04-02", "2011-04-04"]);
    const end: any = await withMember("dayh", (tx) => day.day(tx, "2011-04-06"));
    expect(end.next).toBeNull();
  });

  it("picks a random day from the member's own history, preferring days worth replaying", async () => {
    const seen = new Set<string | null>();
    for (let i = 0; i < 12; i++) seen.add(await withMember("daym", (tx) => day.random(tx)));
    // both of daym's local dates have three check-ins (the 01:20 ramen counts on the 6th by calendar date)
    expect([...seen].every((d) => d === "2023-04-05" || d === "2023-04-06")).toBe(true);
    await (await import("../server/db/client.js")).db().insert((await import("../server/db/schema.js")).user)
      .values({ id: "daynone", name: "n", email: "daynone@x.invalid", role: "member" }).onConflictDoNothing();
    expect(await withMember("daynone", (tx) => day.random(tx))).toBeNull();
  });
});
