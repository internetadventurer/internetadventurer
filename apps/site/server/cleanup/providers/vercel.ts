/**
 * Vercel (hosting platform): deployments nobody will roll back to. Old production deployments beyond the keep count,
 * preview deployments past their age, and failed or cancelled builds. The live production deployment and the one
 * running this code are never touched. Needs VERCEL_CLEANUP_TOKEN (full access, scoped to the team); the read-only
 * VERCEL_API_TOKEN that Admin › Operations uses can't delete. Deleting a deployment also ends any background work
 * still routed to it (Vercel Queues delivers each message to the deployment that sent it).
 */
import { BRAND, env } from "../../env.js";
import { teamId } from "../../features/vercel.js";
import { DAY, each, finding, nowS, type Finding, type Provider } from "../types.js";

const API = "https://api.vercel.com";
type Dep = { uid: string; url: string; state: string; target: string | null; created: number; meta?: Record<string, string> };

async function call(path: string, init: RequestInit = {}) {
  const team = await teamId(env("VERCEL_PROJECT_ID") ?? BRAND.vercelProject, env("VERCEL_CLEANUP_TOKEN"));
  const url = `${API}${path}${path.includes("?") ? "&" : "?"}${team ? `teamId=${encodeURIComponent(team)}` : ""}`;
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${env("VERCEL_CLEANUP_TOKEN")}`, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok && !(init.method === "DELETE" && r.status === 404)) throw new Error(`Vercel ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

/** Every deployment of the project, newest first (the API pages by creation time). */
async function deployments(project: string): Promise<Dep[]> {
  const out: Dep[] = [];
  let until: number | undefined;
  for (let page = 0; page < 50; page++) {
    const r = await call(`/v6/deployments?projectId=${encodeURIComponent(project)}&limit=100${until ? `&until=${until}` : ""}`);
    out.push(...((r?.deployments ?? []) as any[]).map((d) => ({ uid: d.uid, url: d.url, state: d.state ?? d.readyState, target: d.target ?? null, created: d.created, meta: d.meta })));
    until = r?.pagination?.next ?? undefined;
    if (!until) break;
  }
  return out;
}

/** What to delete under the policy: pure, so the rules are tested without the API. */
export function choose(all: Dep[], live: string | null, running: string | null, p: { keep: number; previewDays: number; failedDays: number }, now = nowS()) {
  const safe = new Set([live, running].filter(Boolean) as string[]);
  const prod = all.filter((d) => d.target === "production" && d.state === "READY").sort((a, b) => b.created - a.created);
  // keep the live one, then the newest others until the count is reached (live + rollbacks)
  // the live one first, then the newest others until `keep` production deployments stay (live + rollbacks)
  const kept = new Set<string>(safe);
  let n = prod.some((d) => d.uid === live) ? 1 : 0;
  for (const d of prod) { if (n >= p.keep) break; if (!kept.has(d.uid)) { kept.add(d.uid); n++; } }
  const age = (d: Dep) => now - Math.floor(d.created / 1000);
  const old = prod.filter((d) => !kept.has(d.uid));
  const previews = all.filter((d) => d.target !== "production" && d.state === "READY" && !safe.has(d.uid) && age(d) >= p.previewDays * DAY);
  const failed = all.filter((d) => (d.state === "ERROR" || d.state === "CANCELED") && !safe.has(d.uid) && age(d) >= p.failedDays * DAY);
  return { old, previews, failed, kept: [...kept] };
}

const label = (d: Dep) => `${d.meta?.githubCommitSha?.slice(0, 7) ?? d.uid.slice(4, 11)} ${(d.meta?.githubCommitMessage ?? d.url).split("\n")[0].slice(0, 70)}`;

export const vercel: Provider = {
  id: "vercel", label: "Vercel deployments", scope: "platform",
  async status() {
    const here = Boolean(env("VERCEL")) || Boolean(env("VERCEL_CLEANUP_TOKEN"));
    const ready = Boolean(env("VERCEL_CLEANUP_TOKEN"));
    return { id: "vercel", label: this.label, scope: "platform", ready,
      why: ready ? "VERCEL_CLEANUP_TOKEN" : here ? "set VERCEL_CLEANUP_TOKEN (a full-access token for this team) to remove old deployments" : "not hosted on Vercel" };
  },
  async plan(p) {
    if (!env("VERCEL_CLEANUP_TOKEN")) return [];
    const project = env("VERCEL_PROJECT_ID") ?? BRAND.vercelProject;
    const [proj, all] = await Promise.all([call(`/v9/projects/${encodeURIComponent(project)}`), deployments(project)]);
    const live: string | null = proj?.targets?.production?.id ?? null;
    if (!live) throw new Error("Vercel didn't say which deployment is live, so nothing is removed.");
    const c = choose(all, live, env("VERCEL_DEPLOYMENT_ID") ?? null, p.deployments);
    const out: Finding[] = [];
    const t = (ds: Dep[]) => ds.map((d) => ({ ref: d.uid, label: label(d), at: Math.floor(d.created / 1000) }));
    if (c.old.length) out.push(finding("vercel", "production", "Old production deployments",
      p.aggressive ? "Low-cost mode: only the live deployment and one to roll back to stay." : `The live deployment and the ${p.deployments.keep - 1} before it stay for rollbacks.`, t(c.old)));
    if (c.previews.length) out.push(finding("vercel", "previews", "Preview deployments", p.aggressive ? "Low-cost mode: every preview goes." : `Previews older than ${p.deployments.previewDays} days.`, t(c.previews)));
    if (c.failed.length) out.push(finding("vercel", "failed", "Failed and cancelled builds", "Builds that never went live.", t(c.failed)));
    return out;
  },
  async apply(f, _p, deadline) {
    return each(f.targets, deadline, (t) => call(`/v13/deployments/${encodeURIComponent(t.ref)}`, { method: "DELETE" }));
  },
};
