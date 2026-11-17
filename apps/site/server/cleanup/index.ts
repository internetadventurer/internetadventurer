/**
 * Ops clean-up: find and remove stale resources, wherever the app runs.
 *
 * Like a building's monthly clear-out with one checklist per floor: the app's own data and the object store are the
 * same on every cloud (always run), and each platform the app happens to use adds its own floor (Vercel or
 * Kubernetes deployments, Neon branches, GitHub Actions). Providers only find and remove their own clutter; this
 * runner picks the policy, keeps the time budget, writes the log and sends the report. Moving clouds means a provider
 * stops applying and another starts, with nothing here changing.
 *
 * Policy: normal keeps comfortable history (settings under Admin › Settings › Clean-up). In low-cost or minimal mode
 * it is aggressive: one live deployment and one to roll back to, one daily, one weekly, one monthly and the newest
 * yearly backup, no previews, short caches. The newest data backup and the live deployment are never removed.
 *
 * Runs: Admin › Operations › Clean-up (dry run or run), `ia cleanup [run]`, and on the scheduler once a month. A run
 * that doesn't finish in one scheduler tick carries on at the next; when it's done, administrators get an email.
 */
import { setting } from "../config.js";
import { env } from "../env.js";
import { mode as costMode } from "../features/costs.js";
import { opsReport } from "../features/mailer.js";
import { stateGet, stateSet } from "../features/settings.js";
import { app } from "./providers/app.js";
import { githubActions } from "./providers/github.js";
import { kubernetes } from "./providers/kubernetes.js";
import { neonBranches } from "./providers/neon.js";
import { objectStore } from "./providers/storage.js";
import { vercel } from "./providers/vercel.js";
import { nowS, type Finding, type Policy, type Provider } from "./types.js";

/** Every provider, cloud-independent first. Each decides for itself whether it applies here. */
export const PROVIDERS: Provider[] = [app, objectStore, vercel, kubernetes, neonBranches, githubActions];

export function policy(mode: string): Policy {
  const aggressive = mode === "low" || mode === "minimal";
  if (aggressive) return { aggressive, mode, deployments: { keep: 2, previewDays: 0, failedDays: 0 },
    backups: { keep: { daily: 1, weekly: 1, monthly: 1, yearly: 1 }, manualMaxAgeDays: 30 }, cacheDays: 7, rollupDays: 7, multipartDays: 1,
    ci: { runDays: 7, keepRunsPerWorkflow: 1, artifactDays: 1, cacheDays: 1 }, branchDays: 0 };
  return { aggressive, mode, deployments: { keep: setting<number>("cleanup.keep_deployments"), previewDays: setting<number>("cleanup.preview_days"), failedDays: 1 },
    backups: { keep: null, manualMaxAgeDays: null }, cacheDays: setting<number>("cleanup.cache_days"), rollupDays: 30, multipartDays: 2,
    ci: { runDays: setting<number>("cleanup.ci_days"), keepRunsPerWorkflow: 5, artifactDays: 7, cacheDays: 7 }, branchDays: setting<number>("cleanup.branch_days") };
}

type Result = { provider: string; kind: string; label: string; planned: number; done: number; failed: number; errors: string[] };
export type Run = { id: string; by: string; mode: string; aggressive: boolean; started: number; finished: number | null; results: Result[]; error?: string };
type State = { current: Run | null; runs: Run[]; monthly_at: number };
const KEY = "cleanup";
const load = () => stateGet<State>(KEY, { current: null, runs: [], monthly_at: 0 });

export async function status() {
  const s = await load();
  const m = await costMode().catch(() => ({ mode: "normal" }) as any);
  return { policy: policy(m.mode), providers: await Promise.all(PROVIDERS.map((p) => p.status().catch((e) => ({ id: p.id, label: p.label, scope: p.scope, ready: false, why: String(e?.message ?? e) })))),
    current: s.current, runs: s.runs, monthly: setting<boolean>("cleanup.monthly"), monthly_at: s.monthly_at || null };
}

/** What a run would remove right now, by provider. Changes nothing. */
export async function plan(only?: string[]) {
  const m = await costMode().catch(() => ({ mode: "normal" }) as any);
  const p = policy(m.mode);
  const findings: Finding[] = [], errors: { provider: string; error: string }[] = [];
  for (const prov of PROVIDERS) {
    if (only?.length && !only.includes(prov.id)) continue;
    if (!(await prov.status()).ready) continue;
    try { findings.push(...(await prov.plan(p))); } catch (e: any) { errors.push({ provider: prov.id, error: String(e?.message ?? e).slice(0, 200) }); }
  }
  return { policy: p, findings: findings.map((f) => ({ ...f, targets: f.targets.slice(0, 50) })), errors,
    total: { count: findings.reduce((a, f) => a + f.count, 0), bytes: findings.reduce((a, f) => a + f.bytes, 0) } };
}

/** Start a run (or carry on with the one in progress) and work until the budget runs out. */
export async function run(by: string, budgetMs = 45_000, only?: string[]): Promise<Run> {
  const s = await load();
  const m = await costMode().catch(() => ({ mode: "normal" }) as any);
  const p = policy(m.mode);
  const r: Run = s.current ?? { id: new Date().toISOString().replace(/[:.]/g, "-"), by, mode: p.mode, aggressive: p.aggressive, started: nowS(), finished: null, results: [] };
  s.current = r; await stateSet(KEY, s);
  const deadline = Date.now() + budgetMs;
  let complete = true;
  for (const prov of PROVIDERS) {
    if (only?.length && !only.includes(prov.id)) continue;
    if (Date.now() > deadline) { complete = false; break; }
    if (!(await prov.status().catch(() => ({ ready: false }))).ready) continue;
    let found: Finding[];
    try { found = await prov.plan(p); } catch (e: any) { add(r, { provider: prov.id, kind: "plan", label: prov.label, planned: 0, done: 0, failed: 1, errors: [String(e?.message ?? e).slice(0, 200)] }); continue; }
    for (const f of found) {
      if (Date.now() > deadline) { complete = false; break; }
      const o = await prov.apply(f, p, deadline).catch((e: any) => ({ done: 0, failed: f.count, errors: [String(e?.message ?? e).slice(0, 200)] }));
      add(r, { provider: prov.id, kind: f.kind, label: f.label, planned: f.count, done: o.done, failed: o.failed, errors: o.errors });
      if (o.done + o.failed < f.targets.length && Date.now() > deadline) complete = false;
    }
  }
  const fresh = await load();
  if (complete) {
    r.finished = nowS();
    fresh.current = null;
    fresh.runs = [r, ...fresh.runs].slice(0, 12);
    await stateSet(KEY, fresh);
    await report(r).catch(() => null);
  } else { fresh.current = r; await stateSet(KEY, fresh); }
  return r;
}
/** Results add up across scheduler ticks (one line per provider and kind). */
function add(r: Run, x: Result) {
  const prev = r.results.find((y) => y.provider === x.provider && y.kind === x.kind);
  if (!prev) { r.results.push(x); return; }
  prev.done += x.done; prev.failed += x.failed; prev.planned = Math.max(prev.planned, x.planned); prev.errors = [...prev.errors, ...x.errors].slice(0, 5);
}

/** Forget a run that is stuck (it can be started again). */
export async function cancel() { const s = await load(); s.current = null; await stateSet(KEY, s); return status(); }

/** The scheduler's part: carry on with an unfinished run, or start the monthly one (on the 1st, or the first tick after). */
export async function tick(budgetMs: number) {
  const s = await load();
  if (s.current) return run(s.current.by, budgetMs);
  if (!setting<boolean>("cleanup.monthly")) return null;
  const first = new Date(); first.setUTCDate(1); first.setUTCHours(0, 0, 0, 0);
  if (s.monthly_at >= Math.floor(first.getTime() / 1000)) return null;
  // never on the first tick after it ships: the first real run waits for next month, so the dry run can be reviewed
  if (!s.monthly_at) { s.monthly_at = nowS(); await stateSet(KEY, s); return null; }
  s.monthly_at = nowS(); await stateSet(KEY, s);
  return run("schedule", budgetMs);
}

async function report(r: Run) {
  const to = env("OWNER_EMAIL");
  if (!to) return;
  const removed = r.results.reduce((a, x) => a + x.done, 0), failed = r.results.reduce((a, x) => a + x.failed, 0);
  const lines = r.results.filter((x) => x.done || x.failed).map((x) => `- ${x.label}: removed ${x.done}${x.failed ? `, ${x.failed} failed (${x.errors[0] ?? ""})` : ""}`);
  await opsReport(to, `Clean-up ${failed ? "finished with errors" : "finished"}: ${removed} removed`,
    `The ${r.by === "schedule" ? "monthly" : "requested"} clean-up ran in ${r.aggressive ? "aggressive (low-cost) " : ""}${r.mode} mode.\n\n${lines.join("\n") || "Nothing was stale."}\n\nThe log is in Admin › Operations › Clean-up.`);
}
