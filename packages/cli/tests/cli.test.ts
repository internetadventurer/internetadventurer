/**
 * @purpose ia parses each command into the right admin API call, with a fake transport.
 * @why The port to citty must keep every command's request the same; a test per kind of command guards it.
 */
import { runCommand } from "citty";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cli, hoist, useTransport } from "../src/index.js";

let calls: [string, string, unknown][] = [];
const reply: Record<string, unknown> = {
  "POST /api/v1/admin/data/refresh": { message: "Started." },
  "POST /api/v1/admin/contributions/decide": { changed: 2 },
  "GET /api/v1/admin/jobs": { on: true, cap: 10, spent: 1.9, jobs: [{ id: "fsq_os", last: { started: 0, code: 1, cost: 0.08, error: "disk" } }] },
  "POST /api/v1/admin/costs": { mode: "low", why: "set", settings: { mode: "low", budget: 50, threshold: 35, spike: 5 }, burst_per_minute: 60,
    spend: { month: "2026-12", total: 1, projected: 2, providers: [], forecast: { next_month: 1, next_12_months: 12, doubled_traffic_month: 2, basis: "x" } } },
};
const out: string[] = [];
beforeEach(() => {
  calls = []; out.length = 0;
  useTransport(async (m, p, b) => { calls.push([m, p.replace(/\?.*$/, ""), b]); return reply[`${m} ${p}`] ?? {}; });
  vi.spyOn(console, "log").mockImplementation((...x) => { out.push(x.join(" ")); });
});
afterEach(() => { useTransport(null); vi.restoreAllMocks(); });
const ia = (...rawArgs: string[]) => runCommand(cli, { rawArgs });

describe("ia", () => {
  it("refreshes a data item, with its source", async () => {
    await ia("data", "refresh", "wikidata", "unesco");
    expect(calls).toEqual([["POST", "/api/v1/admin/data/refresh", { id: "wikidata", source: "unesco" }]]);
  });
  it("starts the places job by its Admin name", async () => {
    await ia("jobs", "run", "places");
    expect(calls[0][2]).toEqual({ id: "open" });
  });
  it("lists the jobs as a table, or raw with --json", async () => {
    await ia("jobs");
    expect(out.join("\n")).toMatch(/Sandbox on · spent \$1\.90 of \$10\.00[\s\S]*fsq_os.*disk/);
    out.length = 0;
    await ia("jobs", "status", "--json");
    expect(JSON.parse(out.join("\n")).spent).toBe(1.9);
  });
  it("sets costs from key=value pairs", async () => {
    await ia("costs", "set", "budget=50", "fixed.neon=19");
    expect(calls[0]).toEqual(["POST", "/api/v1/admin/costs", { fixed: { neon: 19 }, budget: 50 }]);
  });
  it("approves several Wikidata edits at once", async () => {
    await ia("wikidata", "approve", "a1", "b2");
    expect(calls[0]).toEqual(["POST", "/api/v1/admin/contributions/decide", { ids: ["a1", "b2"], state: "approved" }]);
    expect(out).toContain("Approved 2.");
  });
  it("takes the shared flags before the command too, as it always has", () => {
    expect(hoist(["--direct", "content", "get", "x", "--url", "https://a.test"])).toEqual(["content", "get", "x", "--direct", "--url", "https://a.test"]);
  });
  it("keeps the member's reason when approving", async () => {
    reply["POST /api/v1/admin/users/u1/status"] = { user: { name: "Ann", status: "approved" } };
    await ia("approve", "u1", "met", "at", "the", "meetup");
    expect(calls[0][2]).toEqual({ status: "approved", reason: "met at the meetup" });
  });
});
