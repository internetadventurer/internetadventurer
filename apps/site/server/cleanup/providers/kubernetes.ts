/**
 * Kubernetes (hosting platform, the Hetzner and GKE designs): old ReplicaSets the app's Deployment no longer runs
 * (each is a revision you could roll back to) and finished scheduler Jobs. Talks to the API server from inside the
 * pod with its service account; the Helm chart grants exactly these verbs in the release's namespace (cleanup.rbac)
 * and points NODE_EXTRA_CA_CERTS at the cluster CA. The ReplicaSet behind the running pods is never touched.
 */
import { readFileSync } from "node:fs";
import { env } from "../../env.js";
import { DAY, each, finding, nowS, type Finding, type Provider } from "../types.js";

const SA = "/var/run/secrets/kubernetes.io/serviceaccount";
const read = (f: string) => { try { return readFileSync(`${SA}/${f}`, "utf8").trim(); } catch { return null; } };
const API = () => `https://${env("KUBERNETES_SERVICE_HOST")}:${env("KUBERNETES_SERVICE_PORT") ?? "443"}`;
const NAME = "app.kubernetes.io/name=internetadventurer";

async function k8s(path: string, method = "GET") {
  const r = await fetch(`${API()}${path}`, { method, headers: { Authorization: `Bearer ${read("token")}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok && !(method === "DELETE" && r.status === 404)) throw new Error(`Kubernetes ${r.status}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
  return r.json().catch(() => null);
}
const ts = (s?: string) => (s ? Math.floor(Date.parse(s) / 1000) : 0);

/** ReplicaSets to delete: scaled to zero, beyond the newest `keep` (pure; tested). */
export function oldReplicaSets(rs: { name: string; replicas: number; revision: number; at: number }[], keep: number) {
  const idle = rs.filter((r) => r.replicas === 0).sort((a, b) => b.revision - a.revision);
  const running = rs.filter((r) => r.replicas > 0).length;
  return idle.slice(Math.max(0, keep - running));   // live + rollbacks = keep
}

export const kubernetes: Provider = {
  id: "kubernetes", label: "Kubernetes revisions and jobs", scope: "platform",
  async status() {
    const here = Boolean(env("KUBERNETES_SERVICE_HOST")), ready = here && Boolean(read("token"));
    return { id: "kubernetes", label: this.label, scope: "platform", ready,
      why: ready ? `namespace ${read("namespace")}` : here ? "no service account token (set cleanup.rbac in the Helm chart)" : "not running on Kubernetes" };
  },
  async plan(p) {
    if (!(await this.status()).ready) return [];
    const ns = read("namespace");
    const out: Finding[] = [];
    const rs = ((await k8s(`/apis/apps/v1/namespaces/${ns}/replicasets?labelSelector=${encodeURIComponent(NAME)}`))?.items ?? []).map((r: any) => ({
      name: r.metadata.name, replicas: r.spec?.replicas ?? 0, revision: Number(r.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0), at: ts(r.metadata.creationTimestamp) }));
    const old = oldReplicaSets(rs, p.deployments.keep);
    if (old.length) out.push(finding("kubernetes", "replicasets", "Old revisions", p.aggressive ? "Low-cost mode: the running revision and one to roll back to stay." : `The running revision and ${p.deployments.keep - 1} before it stay.`,
      old.map((r) => ({ ref: r.name, label: `revision ${r.revision}`, at: r.at }))));
    const jobs = ((await k8s(`/apis/batch/v1/namespaces/${ns}/jobs`))?.items ?? [])
      .filter((j: any) => j.status?.completionTime || j.status?.failed)
      .filter((j: any) => ts(j.status?.completionTime ?? j.metadata.creationTimestamp) < nowS() - p.deployments.failedDays * DAY);
    if (jobs.length) out.push(finding("kubernetes", "jobs", "Finished jobs", "Scheduler runs that have finished.", jobs.map((j: any) => ({ ref: j.metadata.name, label: j.metadata.name, at: ts(j.metadata.creationTimestamp) }))));
    return out;
  },
  async apply(f, _p, deadline) {
    const ns = read("namespace");
    const path = f.kind === "replicasets" ? `/apis/apps/v1/namespaces/${ns}/replicasets/` : `/apis/batch/v1/namespaces/${ns}/jobs/`;
    return each(f.targets, deadline, (t) => k8s(`${path}${encodeURIComponent(t.ref)}${f.kind === "jobs" ? "?propagationPolicy=Background" : ""}`, "DELETE"));
  },
};
