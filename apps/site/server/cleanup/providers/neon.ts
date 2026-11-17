/**
 * Neon (database platform): branches other than the main one, left by restores, previews or experiments; each keeps
 * its own storage and can keep compute awake. Needs NEON_API_KEY and NEON_PROJECT_ID (the Neon integration sets the
 * project id). The default branch and protected branches are never touched. Plain Postgres elsewhere has no branches,
 * so on another database this provider simply doesn't apply.
 */
import { env } from "../../env.js";
import { DAY, each, finding, nowS, type Provider } from "../types.js";

const API = "https://console.neon.tech/api/v2";
async function neon(path: string, method = "GET") {
  const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${env("NEON_API_KEY")}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok && !(method === "DELETE" && r.status === 404)) throw new Error(`Neon ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  return r.json().catch(() => null);
}

export const neonBranches: Provider = {
  id: "neon", label: "Neon branches", scope: "database",
  async status() {
    const ready = Boolean(env("NEON_API_KEY") && env("NEON_PROJECT_ID"));
    return { id: "neon", label: this.label, scope: "database", ready,
      why: ready ? `project ${env("NEON_PROJECT_ID")}` : env("NEON_PROJECT_ID") ? "set NEON_API_KEY to remove old branches" : "not on Neon" };
  },
  async plan(p) {
    if (!(await this.status()).ready) return [];
    const branches = ((await neon(`/projects/${env("NEON_PROJECT_ID")}/branches`))?.branches ?? []) as any[];
    const cut = nowS() - p.branchDays * DAY;
    const stale = branches.filter((b) => !b.default && !b.protected && Math.floor(Date.parse(b.created_at) / 1000) < cut);
    return stale.length ? [finding("neon", "branches", "Old database branches", p.aggressive ? "Low-cost mode: every branch but the main one." : `Branches older than ${p.branchDays} days (the main branch stays).`,
      stale.map((b) => ({ ref: b.id, label: b.name, at: Math.floor(Date.parse(b.created_at) / 1000), bytes: Number(b.logical_size ?? 0) })))] : [];
  },
  async apply(f, _p, deadline) {
    return each(f.targets, deadline, (t) => neon(`/projects/${env("NEON_PROJECT_ID")}/branches/${encodeURIComponent(t.ref)}`, "DELETE"));
  },
};
