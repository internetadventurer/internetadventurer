/** Ask your history: exact answers from the member's own check-ins, with the records behind them; no guessing. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
});
afterAll(async () => { await h.close(); });
const ask = (q: string) => h.client.json(`/api/v1/ask?q=${encodeURIComponent(q)}`);

describe("ask your history", () => {
  it("answers last, first, how many, a day, a year, totals and every kind of place", async () => {
    const last = await ask("When was I last in City1?");
    expect(last.intent).toBe("last");
    expect(last.text).toMatch(/^Last time: \d{4}-\d{2}-\d{2}, at Venue \d+ in City1\.$/);
    expect(last.items.length).toBeGreaterThan(0);
    const first = await ask("when did I first go to city1");
    expect(first.items[0].when).toBeLessThanOrEqual(last.items[0].when);
    expect((await ask("How many times have I been to City1?")).text).toMatch(/^\d+ days? in City1 \(\d+ check-ins\), from /);
    const day = new Date(last.items[0].when * 1000).toISOString().slice(0, 10);
    // days are local to each check-in, so the UTC date can be a day either side
    const near = [-1, 0, 1].map((d) => new Date((last.items[0].when + d * 86400) * 1000).toISOString().slice(0, 10));
    const labels = (await Promise.all(near.map((d) => ask(`Where was I on ${d}?`)))).flatMap((r: any) => r.items.map((i: any) => i.label));
    expect(labels).toContain(last.items[0].label);
    const year = Number(day.slice(0, 4));
    expect((await ask(`Which countries did I visit in ${year}?`)).items.length).toBeGreaterThan(0);
    expect((await ask("How many cities have I been to?")).text).toBe("5 cities.");
    const bars = await ask("Every cocktail bar in City2");
    expect(bars.items.length).toBeGreaterThan(0);
    expect(bars.items.every((i: any) => i.detail.includes("City2"))).toBe(true);
    expect((await ask("When was I last in Atlantis?")).text).toBe("No check-ins in or at Atlantis yet.");
    expect(await ask("What is the meaning of life?")).toMatchObject({ intent: "unknown", items: [] });
  });
});
