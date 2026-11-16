/** Foursquare's published Places API tiers, priced on the month's running total. */
import { describe, expect, it } from "vitest";
import { costOf } from "../server/features/paidplaces.js";

describe("paid Places pricing", () => {
  it("prices Pro calls by monthly tier, with the first 500 free", () => {
    expect(costOf(500)).toBe(0);
    expect(costOf(1500)).toBe(15);                       // 1,000 billable at $15 per 1,000
    expect(costOf(100_000)).toBeCloseTo(1492.5, 2);      // 99,500 at $15
    expect(costOf(1000, 100_000)).toBe(12);              // already past 100k this month: $12 tier
    expect(costOf(10, 499)).toBe(0.14);                  // straddles the free tier (9 billable, rounded to cents)
  });
  it("prices Premium calls with no free tier", () => {
    expect(costOf(1000, 0, "premium")).toBe(18.75);
    expect(costOf(1000, 600_000, "premium")).toBe(11.25);
  });
});
