/**
 * @purpose The long data jobs (open places enrichment, the worldwide Foursquare open places import, Protomaps tiles)
 *          run in Vercel Sandbox: a microVM started from this public repository, running the same scripts in ops/jobs/.
 * @why GitHub Actions is paused (billing), and a function stops at 300 s while these jobs need hours, tens of GB of disk
 *      and planet-sized downloads. Sandbox is paid compute, so it follows the paid-API rule: an Admin switch, off by
 *      default, and a monthly cap. Each run reserves its worst case against the cap before it starts, and settles to
 *      its real duration when the script reports back (ops/jobs/sandbox-run.sh), which also stops the sandbox.
 *
 * Talks to the Sandbox REST API with fetch (no SDK: its current release pulls a dependency pnpm flags as a possible
 * takeover). Auth: the function's Vercel OIDC token, or VERCEL_TOKEN when set (self-hosted or local).
 */
import { setting } from "../config.js";
import { env, siteUrl, USER_AGENT } from "../env.js";
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";

const API = "https://api.vercel.com";
// A sandbox command runs at most 5 h (the API's limit), so no job's hours may pass 5.
// Pro rates in iad1 (vercel.com/docs/sandbox/pricing, Sep 2026): $0.128 per active vCPU-hour, $0.0212 per GB-hour of
// memory (2 GB per vCPU, billed for the whole run). The worst case counts the CPU as busy the whole time.
const CPU_HOUR = 0.128, GB_HOUR = 0.0212;
export const costOf = (vcpus: number, hours: number) => Math.round((vcpus * CPU_HOUR + vcpus * 2 * GB_HOUR) * hours * 100) / 100;

type Job = { title: string; vcpus: number; hours: number; command: (opts: Opts) => string[]; env: (opts: Opts) => Promise<Record<string, string | null | undefined>>; skip?: () => string | null };
type Opts = { only?: string; release?: string; force?: boolean };

/** The primary bucket as Admin › Backups › Storage has it: its address, name and keys, for the scripts' S3 uploads. */
async function bucket() {
  const b = (await storage.buckets()).primary;
  return { S3_ENDPOINT: storage.endpointOf(b), S3_ACCESS_KEY_ID: env(storage.KEY_NAMES.primary.id), S3_SECRET_ACCESS_KEY: env(storage.KEY_NAMES.primary.secret), bucket: b.bucket };
}
const noKeys = () => (storage.hasKeys("primary") ? null : "the primary bucket's keys (S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY) are not set");
export const JOBS: Record<string, Job> = {
  places: {
    // a sandbox command is capped at 5 h, so the job, its Nominatim budget and the wrapper's own limit all sit under it
    title: "Open places enrichment (Foursquare OS Places, Overture, Nominatim)", vcpus: 2, hours: 4.75,
    command: (o) => ["uv", "run", "ops/jobs/places/enrich.py", "--minutes", "255", ...(o.only ? ["--only", o.only] : [])],
    // Mapbox is paid: its key goes in only when that source is asked for by name
    env: async (o) => ({ HF_TOKEN: env("HF_TOKEN"), NOMINATIM_EMAIL: env("NOMINATIM_EMAIL"), ...(o.only === "mapbox" ? { MAPBOX_SECRET_TOKEN: env("MAPBOX_SECRET_TOKEN") } : {}) }),
  },
  fsq_os: {
    title: "Foursquare Open Source Places, the whole world, to R2", vcpus: 8, hours: 5,
    command: (o) => ["uv", "run", "ops/jobs/places/fsq_os_to_r2.py", ...(o.release ? ["--release", o.release] : []), ...(o.force ? ["--force"] : [])],
    env: async () => { const { bucket: name, ...b } = await bucket(); return { WORK_DIR: "/tmp/fsq", DUCKDB_MEMORY: "12GB", HF_TOKEN: env("HF_TOKEN"), ...b, PLACES_BUCKET: name }; },
    skip: noKeys,
  },
  tiles: {
    title: "Protomaps planet to R2", vcpus: 2, hours: 4,
    command: () => ["bash", "ops/jobs/protomaps-to-r2.sh"],
    env: async () => { const { bucket: name, ...b } = await bucket(); return { ...b, TILES_BUCKET: name }; },
    // 120 GB a month is only worth copying when the site serves it
    skip: () => (!setting<string>("map.tiles_path") ? "Protomaps tiles are not in use (Admin › Settings › Map)" : noKeys()),
  },
};

type Run = { job: string; session: string | null; started: number; finished?: number; code?: number; tail?: string; progress_at?: number; reserved: number; cost?: number; error?: string };
type State = { month: string; spent: number; runs: Record<string, Run> };
const month = () => new Date().toISOString().slice(0, 7);
async function state(): Promise<State> {
  const s = await stateGet<State>("sandbox_jobs", { month: month(), spent: 0, runs: {} });
  return s.month === month() ? s : { month: month(), spent: 0, runs: s.runs ?? {} };
}

/** The Vercel token and scope: VERCEL_TOKEN with the configured team and project, or the function's OIDC token. */
function auth(oidc?: string | null) {
  const token = env("VERCEL_TOKEN") || oidc || env("VERCEL_OIDC_TOKEN");
  if (!token) return null;
  let claims: Record<string, string> = {};
  try { claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()); } catch { /* a plain token */ }
  return { token, team: env("VERCEL_TEAM_ID") || claims.owner_id || "", project: env("VERCEL_PROJECT_ID") || claims.project_id || "" };
}
async function call(a: NonNullable<ReturnType<typeof auth>>, method: string, path: string, body?: unknown) {
  const r = await fetch(`${API}${path}${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(a.team)}`, { method,
    headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json", "User-Agent": USER_AGENT },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Vercel Sandbox answered ${r.status}: ${String(j?.error?.message ?? j?.message ?? "").slice(0, 160)}`);
  return j;
}

/** Start one job, if the switch is on, it isn't already running and its worst case fits under the month's cap. */
export async function start(job: string, opts: Opts = {}, oidc?: string | null): Promise<{ ok: boolean; message: string }> {
  const d = JOBS[job];
  if (!d) return { ok: false, message: `No job called ${job}.` };
  if (!setting<boolean>("jobs.sandbox")) return { ok: false, message: "Data jobs are off. Turn on “Run data jobs in Vercel Sandbox” in Admin › Settings (paid compute, capped monthly)." };
  const why = d.skip?.(); if (why) return { ok: false, message: `Skipped ${d.title}: ${why}.` };
  const s = await settleStale(await state()), now = Date.now();
  const running = s.runs[job];
  if (running && !running.finished && now - running.started < d.hours * 3600_000) return { ok: false, message: `${d.title} is already running (started ${new Date(running.started).toISOString()}).` };
  const reserve = costOf(d.vcpus, d.hours), cap = (setting<number>("jobs.monthly_usd") || 0);
  if (s.spent + reserve > cap) return { ok: false, message: `This month's data jobs have reserved $${s.spent.toFixed(2)} of $${cap}; ${d.title} could cost up to $${reserve}. Raise the cap or wait for next month.` };
  const a = auth(oidc);
  if (!a?.team || !a.project) return { ok: false, message: "No Vercel credentials for Sandbox: the function's OIDC token, or VERCEL_TOKEN with VERCEL_TEAM_ID and VERCEL_PROJECT_ID." };
  const jobEnv = Object.fromEntries(Object.entries({ ...(await d.env(opts)), SITE_URL: siteUrl(), CRON_SECRET: env("CRON_SECRET"), JOB: job, JOB_SECONDS: String(Math.round(d.hours * 3600)) })
    .filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  // reserve first, so two starts at once can't both fit under the cap
  s.spent = Math.round((s.spent + reserve) * 100) / 100;
  s.runs[job] = { job, session: null, started: now, reserved: reserve };
  await stateSet("sandbox_jobs", s);
  try {
    const created = await call(a, "POST", "/v2/sandboxes", {
      name: `ia-${job.replace(/_/g, "-")}-${now}`, projectId: a.project, region: "iad1", runtime: "python3.13", persistent: false,
      resources: { vcpus: d.vcpus, memory: d.vcpus * 2048 }, timeout: Math.round((d.hours + 0.25) * 3600_000),
      source: { type: "git", url: `https://github.com/${setting<string>("ops.repository")}.git`, depth: 1, revision: env("VERCEL_GIT_COMMIT_SHA") || "main" },
      tags: { job } });
    const session = created?.sandbox?.currentSessionId ?? created?.session?.id;
    if (!session) throw new Error("Vercel Sandbox gave no session id");
    s.runs[job].session = session; await stateSet("sandbox_jobs", s);
    await call(a, "POST", `/v2/sandboxes/sessions/${encodeURIComponent(session)}/cmd`, {
      command: "bash", args: ["ops/jobs/sandbox-run.sh", ...d.command(opts)], env: jobEnv, timeout: Math.min(18_000_000, Math.round(d.hours * 3600_000)) });
    return { ok: true, message: `Started ${d.title} in Vercel Sandbox (up to ${d.hours} h, at most $${reserve}).` };
  } catch (e: any) {
    const s2 = await state();   // give the reservation back: nothing ran
    s2.spent = Math.max(0, Math.round((s2.spent - reserve) * 100) / 100);
    s2.runs[job] = { ...s2.runs[job], finished: Date.now(), error: String(e?.message ?? e).slice(0, 200), cost: 0 };
    await stateSet("sandbox_jobs", s2);
    return { ok: false, message: `Couldn't start ${d.title}: ${String(e?.message ?? e).slice(0, 200)}` };
  }
}

/** The script's report (cron secret). A progress update (final false) keeps the log's latest tail; the final one settles
 * the run's cost to its real length, keeps the tail and stops the sandbox. */
export async function done(job: string, code: number, tail: string, oidc?: string | null, final = true) {
  const d = JOBS[job], s = await state(), run = s.runs[job];
  if (!d || !run || run.finished) return { ok: false };
  if (!final) { s.runs[job] = { ...run, tail: tail.slice(-2000), progress_at: Date.now() }; await stateSet("sandbox_jobs", s); return { ok: true }; }
  const hours = Math.min(d.hours, (Date.now() - run.started) / 3600_000), cost = costOf(d.vcpus, Math.max(1 / 60, hours));
  s.spent = Math.max(0, Math.round((s.spent - run.reserved + cost) * 100) / 100);
  s.runs[job] = { ...run, finished: Date.now(), code, tail: tail.slice(-2000), cost };
  await stateSet("sandbox_jobs", s);
  const a = auth(oidc);
  if (a && run.session) await call(a, "POST", `/v2/sandboxes/sessions/${encodeURIComponent(run.session)}/stop`, {}).catch(() => null);
  return { ok: true, cost };
}

/** A run past its sandbox's limit that never reported back (the report failed, or the sandbox was stopped) is settled
 * at its full limit, the most it could have cost, and says so. */
async function settleStale(s: State) {
  let changed = false;
  for (const [job, run] of Object.entries(s.runs)) {
    const d = JOBS[job];
    if (!d || run.finished || Date.now() - run.started < (d.hours + 0.5) * 3600_000) continue;
    const cost = costOf(d.vcpus, d.hours + 0.25);
    s.spent = Math.max(0, Math.round((s.spent - run.reserved + cost) * 100) / 100);
    s.runs[job] = { ...run, finished: run.started + Math.round((d.hours + 0.25) * 3600_000), cost,
      error: "stopped at its time limit without reporting back; charged at its limit" };
    changed = true;
  }
  if (changed) await stateSet("sandbox_jobs", s);
  return s;
}

/** For Admin › Data: the switch, the cap, this month's spend and each job's last run. */
export async function status() {
  const s = await settleStale(await state());
  return { on: Boolean(setting<boolean>("jobs.sandbox")), cap: (setting<number>("jobs.monthly_usd") || 0), month: s.month, spent: s.spent,
    jobs: Object.entries(JOBS).map(([id, d]) => ({ id, title: d.title, max_usd: costOf(d.vcpus, d.hours), skip: d.skip?.() ?? null, last: s.runs[id] ?? null })) };
}
