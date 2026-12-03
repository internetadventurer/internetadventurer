/** The hosting designs in Admin › Costs: the same numbers as the operations repository's ops/docs/models/hosting.py. */
import { describe, expect, it } from "vitest";
import { designs, overview } from "../server/features/hosting.js";

describe("hosting designs", () => {
  it("prices each design the same as the ops model (November 2026 list prices)", () => {
    const t = Object.fromEntries(designs("today").map((d) => [d.id, d.total]));
    // ops/docs/models/hosting.md, "Today": 47.31, 0.09, 84.22, 35.50, 124.24
    expect(t).toEqual({ vercel: 47.31, "hetzner-cold": 0.09, "hetzner-cpx22": 84.22, "hetzner-cx23": 35.5, gke: 124.24 });
    const x = Object.fromEntries(designs("tenx").map((d) => [d.id, d.total]));
    expect(x).toEqual({ vercel: 346.78, "hetzner-cold": 0.09, "hetzner-cpx22": 85.03, "hetzner-cx23": 36.31, gke: 125.05 });
  });
  it("adds each design's lines up to its total, and says what runs", () => {
    for (const d of designs("today")) expect(Math.abs(d.lines.reduce((a, l) => a + l.usd, 0) - d.total)).toBeLessThan(0.02);
    expect(overview().running).toBe(47.4);
    expect(designs("today").find((d) => d.id === "hetzner-cold")!.lines[0]).toEqual({ label: "Servers (none while cold)", usd: 0 });
  });
});
