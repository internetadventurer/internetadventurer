/**
 * Admin › Operations: the deployment side of the house, read from Vercel's REST API with a read-only token.
 * Recent builds (state, commit, branch, duration), domains (verified, DNS/SSL configured), and environments
 * (variable NAMES per environment, never values, and which required ones are missing). Cached for a minute so the
 * dashboard never hammers the API; without VERCEL_API_TOKEN it says what to set instead of failing.
 */
import { env } from "../env.js";

const API = "https://api.vercel.com";
/** Variables the app needs in Production (either naming family counts for storage). */
const REQUIRED: { name: string; any?: string[]; why: string }[] = [
  { name: "DATABASE_URL", why: "the database" },
  { name: "BETTER_AUTH_SECRET", why: "sign-in sessions" },
  { name: "FOURSQUARE_CLIENT_ID", why: "Foursquare sign-in" },
  { name: "FOURSQUARE_CLIENT_SECRET", why: "Foursquare sign-in" },
  { name: "CRON_SECRET", why: "the scheduler" },
  { name: "RESEND_API_KEY", why: "email" },
  { name: "R2_BUCKET", any: ["R2_BUCKET", "S3_BUCKET"], why: "backups and the media archive" },
  { name: "R2_ACCESS_KEY_ID", any: ["R2_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"], why: "backups and the media archive" },
  { name: "R2_SECRET_ACCESS_KEY", any: ["R2_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"], why: "backups and the media archive" },
  { name: "R2_ACCOUNT_ID", any: ["R2_ACCOUNT_ID", "S3_ENDPOINT"], why: "backups and the media archive" },
];

let memo: { at: number; value: any } | undefined;
let teamMemo: string | null | undefined;

/** The team that owns this project: VERCEL_TEAM_ID, or found from the token (the team whose projects include ours). */
export async function teamId(project = env("VERCEL_PROJECT_ID") ?? "internetadventurer-com"): Promise<string | null> {
  if (env("VERCEL_TEAM_ID")) return env("VERCEL_TEAM_ID")!;
  if (teamMemo !== undefined) return teamMemo;
  const get = async (path: string) => {
    const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${env("VERCEL_API_TOKEN")}` }, signal: AbortSignal.timeout(8000) });
    return r.ok ? r.json() : null;
  };
  teamMemo = null;
  for (const t of ((await get("/v2/teams?limit=20").catch(() => null))?.teams ?? []) as any[])
    if (await get(`/v9/projects/${encodeURIComponent(project)}?teamId=${t.id}`).catch(() => null)) { teamMemo = t.id; break; }
  return teamMemo ?? null;
}

async function call(path: string) {
  const team = await teamId();
  const url = `${API}${path}${path.includes("?") ? "&" : "?"}${team ? `teamId=${encodeURIComponent(team)}` : ""}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${env("VERCEL_API_TOKEN")}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text().catch(() => "")).slice(0, 120)}`);
  return r.json();
}
const safe = async <T>(f: () => Promise<T>): Promise<T | { error: string }> => { try { return await f(); } catch (e: any) { return { error: String(e?.message ?? e) }; } };

export async function overview(force = false) {
  const project = env("VERCEL_PROJECT_ID") ?? "internetadventurer-com";   // the API accepts the project id or its name
  if (!env("VERCEL_API_TOKEN"))
    return { configured: false, missing: ["VERCEL_API_TOKEN"],
      environment: env("VERCEL_ENV") ?? "development", commit: env("VERCEL_GIT_COMMIT_SHA")?.slice(0, 7) ?? null };
  if (!force && memo && Date.now() - memo.at < 60_000) return memo.value;
  const [deps, domains, envs] = await Promise.all([
    safe(async () => ((await call(`/v6/deployments?projectId=${project}&limit=10`)).deployments ?? []).map((d: any) => ({
      id: d.uid, url: d.url, state: d.state ?? d.readyState, target: d.target ?? "preview", created: d.created,
      build_s: d.ready && d.buildingAt ? Math.round((d.ready - d.buildingAt) / 1000) : null,
      commit: d.meta?.githubCommitMessage?.split("\n")[0]?.slice(0, 120) ?? null, sha: d.meta?.githubCommitSha?.slice(0, 7) ?? null,
      branch: d.meta?.githubCommitRef ?? null, inspector: d.inspectorUrl ?? null }))),
    safe(async () => Promise.all(((await call(`/v9/projects/${project}/domains`)).domains ?? []).slice(0, 20).map(async (d: any) => {
      const cfg = await call(`/v6/domains/${encodeURIComponent(d.name)}/config`).catch(() => null);
      return { name: d.name, verified: d.verified !== false, redirect: d.redirect ?? null, configured: cfg ? !cfg.misconfigured : null };
    }))),
    safe(async () => {
      const list = (await call(`/v10/projects/${project}/env`)).envs ?? [];
      const by: Record<string, string[]> = { production: [], preview: [], development: [] };
      for (const v of list) for (const t of [].concat(v.target ?? [])) (by[t] ??= []).push(v.key);   // names only; values never requested
      for (const k of Object.keys(by)) by[k] = [...new Set(by[k])].sort();
      const prod = new Set(by.production);
      const missing = REQUIRED.filter((r) => !(r.any ?? [r.name]).some((n) => prod.has(n))).map((r) => ({ name: r.name, why: r.why }));
      return { names: by, missing };
    }),
  ]);
  const value = { configured: true, environment: env("VERCEL_ENV") ?? "production", commit: env("VERCEL_GIT_COMMIT_SHA")?.slice(0, 7) ?? null,
    deployments: deps, domains, env: envs, at: Math.floor(Date.now() / 1000) };
  memo = { at: Date.now(), value };
  return value;
}
