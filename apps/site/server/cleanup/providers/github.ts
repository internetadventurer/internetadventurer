/**
 * GitHub Actions (CI): old workflow runs (with their logs), build artifacts and dependency caches, in the app's
 * repository and the operations repository. Needs GITHUB_TOKEN with Actions: write on both. The newest runs of each
 * workflow stay so the history of what's deployed is still there.
 */
import { setting } from "../../config.js";
import { BRAND, env, USER_AGENT } from "../../env.js";
import { DAY, each, finding, nowS, type Finding, type Provider } from "../types.js";

const API = "https://api.github.com";
async function gh(path: string, method = "GET") {
  const r = await fetch(`${API}${path}`, { method, signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${env("GITHUB_TOKEN")}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": USER_AGENT } });
  if (!r.ok && !(method === "DELETE" && r.status === 404)) throw new Error(`GitHub ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}
const repos = () => [...new Set([BRAND.repo, setting("ops.repository")].filter(Boolean))];
const at = (s: string) => Math.floor(Date.parse(s) / 1000);

/** Runs to delete: older than the cut-off, beyond the newest `keep` of each workflow, and finished (pure; tested). */
export function oldRuns(runs: { id: number; workflow: number; at: number; done: boolean }[], keep: number, cut: number) {
  const by = new Map<number, typeof runs>();
  for (const r of [...runs].sort((a, b) => b.at - a.at)) by.set(r.workflow, [...(by.get(r.workflow) ?? []), r]);
  return [...by.values()].flatMap((rs) => rs.slice(keep)).filter((r) => r.done && r.at < cut);
}

export const githubActions: Provider = {
  id: "github", label: "GitHub Actions runs, artifacts and caches", scope: "ci",
  async status() {
    const ready = Boolean(env("GITHUB_TOKEN"));
    return { id: "github", label: this.label, scope: "ci", ready, why: ready ? repos().join(", ") : "set GITHUB_TOKEN (Actions: write on both repositories)" };
  },
  async plan(p) {
    if (!env("GITHUB_TOKEN")) return [];
    const out: Finding[] = [];
    for (const repo of repos()) {
      const runs: any[] = [];
      for (let page = 1; page <= 10; page++) {
        const r = await gh(`/repos/${repo}/actions/runs?per_page=100&page=${page}`);
        runs.push(...(r?.workflow_runs ?? []));
        if ((r?.workflow_runs ?? []).length < 100) break;
      }
      const old = oldRuns(runs.map((r) => ({ id: r.id, workflow: r.workflow_id, at: at(r.created_at), done: r.status === "completed" })), p.ci.keepRunsPerWorkflow, nowS() - p.ci.runDays * DAY);
      const name = new Map(runs.map((r) => [r.id, `${r.name} #${r.run_number}`]));
      if (old.length) out.push(finding("github", `runs:${repo}`, `Old workflow runs (${repo})`, `Finished runs older than ${p.ci.runDays} days; the newest ${p.ci.keepRunsPerWorkflow} of each workflow stay.`,
        old.map((r) => ({ ref: `${repo}|${r.id}`, label: name.get(r.id) ?? String(r.id), at: r.at }))));
      const arts = ((await gh(`/repos/${repo}/actions/artifacts?per_page=100`))?.artifacts ?? []).filter((a: any) => !a.expired && at(a.created_at) < nowS() - p.ci.artifactDays * DAY);
      if (arts.length) out.push(finding("github", `artifacts:${repo}`, `Build artifacts (${repo})`, `Artifacts older than ${p.ci.artifactDays} days.`,
        arts.map((a: any) => ({ ref: `${repo}|${a.id}`, label: a.name, at: at(a.created_at), bytes: a.size_in_bytes }))));
      const caches = ((await gh(`/repos/${repo}/actions/caches?per_page=100`))?.actions_caches ?? []).filter((c: any) => at(c.last_accessed_at) < nowS() - p.ci.cacheDays * DAY);
      if (caches.length) out.push(finding("github", `caches:${repo}`, `Dependency caches (${repo})`, `Caches not used for ${p.ci.cacheDays} days.`,
        caches.map((c: any) => ({ ref: `${repo}|${c.id}`, label: c.key, at: at(c.last_accessed_at), bytes: c.size_in_bytes }))));
    }
    return out;
  },
  async apply(f, _p, deadline) {
    const kind = f.kind.split(":")[0], path = { runs: "runs", artifacts: "artifacts", caches: "caches" }[kind];
    return each(f.targets, deadline, (t) => { const [repo, id] = t.ref.split("|"); return gh(`/repos/${repo}/actions/${path}/${id}`, "DELETE"); });
  },
};
