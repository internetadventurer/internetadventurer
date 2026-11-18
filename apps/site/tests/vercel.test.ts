/** Admin › Operations finds the project's team from the token when VERCEL_TEAM_ID isn't set, and never asks for values. */
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); delete process.env.VERCEL_API_TOKEN; delete process.env.VERCEL_TEAM_ID; vi.resetModules(); });

describe("vercel operations", () => {
  it("discovers the team, then reads builds, domains and env names (no values) with it", async () => {
    process.env.VERCEL_API_TOKEN = "t";
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      const u = new URL(url), team = u.searchParams.get("teamId");
      const ok = (b: any) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
      if (u.pathname === "/v2/teams") return ok({ teams: [{ id: "team_other" }, { id: "team_ours" }] });
      if (u.pathname.startsWith("/v9/projects/") && !u.pathname.endsWith("/domains")) return team === "team_ours" ? ok({ id: "prj" }) : new Response("{}", { status: 404 });
      if (team !== "team_ours") return new Response("{}", { status: 403 });
      if (u.pathname === "/v6/deployments") return ok({ deployments: [{ uid: "d1", state: "READY", target: "production", created: 1, buildingAt: 1000, ready: 31000, meta: { githubCommitMessage: "Ship it", githubCommitSha: "abcdef123" } }] });
      if (u.pathname.endsWith("/domains")) return ok({ domains: [{ name: "internetadventurer.com", verified: true }] });
      if (u.pathname.includes("/domains/")) return ok({ misconfigured: false });
      if (u.pathname.endsWith("/env")) return ok({ envs: [{ key: "DATABASE_URL", target: ["production"] }, { key: "RESEND_API_KEY", target: ["production", "preview"] }] });
      return new Response("{}", { status: 404 });
    });
    const v = await import("../server/features/vercel.js");
    expect(await v.teamId()).toBe("team_ours");
    const o: any = await v.overview(true);
    expect(o.configured).toBe(true);
    expect(o.deployments[0]).toMatchObject({ state: "READY", commit: "Ship it", sha: "abcdef1", build_s: 30 });
    expect(o.domains[0]).toMatchObject({ name: "internetadventurer.com", verified: true, configured: true });
    expect(o.env.names.production).toEqual(["DATABASE_URL", "RESEND_API_KEY"]);
    expect(o.env.missing.map((m: any) => m.name)).toContain("CRON_SECRET");
    expect(seen.some((u) => /decrypt/i.test(u))).toBe(false);                     // values are never requested
  });
  it("uses VERCEL_TEAM_ID as given, without a lookup", async () => {
    process.env.VERCEL_API_TOKEN = "t"; process.env.VERCEL_TEAM_ID = "team_set";
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { seen.push(url); return new Response("{}", { status: 200 }); });
    const v = await import("../server/features/vercel.js");
    expect(await v.teamId()).toBe("team_set");
    expect(seen).toEqual([]);
  });
});
