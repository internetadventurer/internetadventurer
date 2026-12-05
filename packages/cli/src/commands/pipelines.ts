/**
 * @purpose The data pipelines and the build pipeline: Sandbox jobs, the world loader, the Wikidata queue, the data
 *          repository's ia-data, the ops checks, and every check that gates a deploy.
 * @why One command line for apps, ops and data, locally and in Vercel Sandbox, instead of scripts to keep in step.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { defineCommand } from "citty";
import { DEV, PROD, ago, die, forgetToken, saveToken, shared, show, siteUrl, table, usd } from "../context.js";
import { api, pos } from "../leaf.js";

/** The monorepo's root: $IA_ROOT, or up from here. */
export const root = () => resolve(process.env.IA_ROOT ?? new URL("../../../..", import.meta.url).pathname);
function sh(name: string, bin: string, args: string[], cwd = root()) {
  console.log(`▸ ${name}`);
  const r = spawnSync(bin, args, { stdio: "inherit", cwd });
  if (r.status) die(`${name} failed`);
}

// ------------------------------------------------------------------------------------------ the session ---
export const login = defineCommand({
  meta: { name: "login", description: "save an ops token (Admin › Operations › Ops tokens)" },
  args: { url: shared.url },
  run: async ({ args: a }) => {
    const url = siteUrl(a), rl = createInterface({ input: process.stdin, output: process.stdout });
    const token = (await rl.question(`Paste an ops token from ${url}/administration/operations: `)).trim();
    rl.close();
    if (!/^ia_[A-Za-z0-9_-]{20,}$/.test(token)) die("That doesn't look like an ops token (they start with ia_).");
    const ok = await fetch(`${url}/api/v1/admin/costs`, { headers: { Authorization: `Bearer ${token}` } });
    if (!ok.ok) die(`${url} didn't accept it (${ok.status}).`);
    console.log(`Saved to ${saveToken(token)}.`);
  },
});
export const logout = defineCommand({ meta: { name: "logout", description: "forget the saved token" }, run: () => { forgetToken(); console.log("Forgotten."); } });

// ------------------------------------------------------------------------------------------ the build ---
const CHECKS: [string, string, string[]][] = [
  ["types, unused code and builds", "pnpm", ["turbo", "run", "typecheck", "unused", "build"]],
  ["docs", "pnpm", ["--filter", "@internetadventurer/site", "exec", "tsx", "scripts/docs.ts", "--check"]],
  ["skills", "node", ["plugins/ia/scripts/check.mjs"]],
  ["unit and end-to-end tests", "pnpm", ["turbo", "run", "test", "e2e"]],
  ["ops", "mise", ["run", "ops:check"]],
  ["record the checked tree", "node", [".claude/hooks/checked-tree.mjs", "write"]],
];
export const check = defineCommand({
  meta: { name: "check", description: "every check that gates a deploy, in order (the same as mise run check)" },
  args: { only: { type: "string", description: "run one step: types, docs, skills, tests, ops" } },
  run: ({ args: a }) => {
    const steps = a.only ? CHECKS.filter(([n]) => n.startsWith(a.only!) || (a.only === "tests" && n.includes("tests"))) : CHECKS;
    if (!steps.length) die(`no check named ${a.only}`);
    for (const [n, bin, args] of steps) sh(n, bin, args);
    console.log("All checks passed.");
  },
});
export const deploy = defineCommand({
  meta: { name: "deploy", description: "ia check, then push main (Vercel deploys it); nothing ships unless all pass" },
  run: async () => {
    for (const [n, bin, args] of CHECKS) sh(n, bin, args);
    sh("push", "git", ["-c", "push.negotiate=true", "push", process.env.IA_REMOTE ?? "origin", "HEAD:main"]);
    console.log(`Pushed. Vercel deploys ${PROD} from main (previews: ${DEV}).`);
  },
});
export const ops = defineCommand({
  meta: { name: "ops", description: "operations: their checks, and a data job run here instead of in Sandbox" },
  subCommands: {
    check: defineCommand({ meta: { name: "check", description: "ruff, shellcheck and the hosting model" }, run: () => sh("ops", "mise", ["run", "ops:check"]) }),
    job: defineCommand({
      meta: { name: "job", description: "run a data job on this machine: places (enrich.py) or fsq_os (fsq_os_to_r2.py); extra flags pass through" },
      args: { name: pos("places | fsq_os", true) },
      run: ({ args: a }) => {
        const file = { places: "ops/jobs/places/enrich.py", fsq_os: "ops/jobs/places/fsq_os_to_r2.py" }[a.name as string];
        if (!file) die("ia ops job <places|fsq_os> [flags]");
        sh(String(a.name), "uv", ["run", file, ...(a._ as string[]).slice(1)]);
      },
    }),
  },
});

// ------------------------------------------------------------------------------------------ the data ---
export const jobs = defineCommand({
  meta: { name: "jobs", description: "the data jobs in Vercel Sandbox: switch, cap, spend, each job's last run; start one" },
  subCommands: {
    status: api("status", "each job's last run and this month's spend", {}, async (a, call) => {
      const j = await call("GET", "/api/v1/admin/jobs");
      show(a, j, () => {
        console.log(`Sandbox ${j.on ? "on" : "off"} · spent ${usd(j.spent)} of ${usd(j.cap)} this month`);
        table([["job", "started", "finished", "exit", "cost", "error"], ...j.jobs.map((x: any) => [x.id, x.last?.started ? new Date(x.last.started).toISOString().slice(0, 16) : "never",
          x.last?.finished ? new Date(x.last.finished).toISOString().slice(0, 16) : x.last?.started ? "running" : "", x.last?.code ?? "", usd(x.last?.cost), x.last?.error ?? ""])]);
      });
    }),
    run: api("run", "start a job now: places · fsq_os · tiles", { id: pos("the job", true) }, async (a, call) => {
      const id = a.id === "places" ? "open" : a.id;   // Admin › Data calls the places enrichment "open"
      const r = await call("POST", "/api/v1/admin/data/refresh", { id });
      show(a, r, () => console.log(r.message));
    }),
  },
  default: "status",
});

export const world = defineCommand({
  meta: { name: "world", description: "the world loader (UNESCO, parks, trails): status and a refresh now" },
  subCommands: {
    status: api("status", "each step's last run, what's waiting and why", {}, async (a, call) => {
      const s = await call("GET", "/api/v1/admin/world/status");
      show(a, s, () => {
        table([["step", "last run", "waiting"], ...Object.entries(s.steps).filter(([k]) => !k.includes(":")).map(([k, t]) => [k, ago(t as number), s.errors[k] ?? ""])]);
        console.log(`Parks: ${s.parks_done} countries done, ${s.parks_waiting} waiting`);
      });
    }),
    refresh: api("refresh", "run the reference and world loaders now (failed steps retry)", {}, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/reference/refresh", {});
      show(a, r, () => console.log((r.ran ?? r.world?.ran ?? []).join("\n") || JSON.stringify(r, null, 2)));
    }),
    former: api("former", "the archive of designations that ended", { kind: pos("unesco | danger | tentative | biosphere | geopark") }, async (a) => {
      const r = await fetch(`${siteUrl(a)}/api/v1/public/world/former${a.kind ? `?kind=${a.kind}` : ""}`).then((x) => x.json());
      show(a, r, () => table([["ended", "kind", "site", "country", "why", "again"], ...r.sites.map((s: any) => [s.ended, s.kind, s.name, s.cc ?? "", s.cause ?? "", s.again ? "yes" : ""])]));
    }),
  },
  default: "status",
});

export const wikidata = defineCommand({
  meta: { name: "wikidata", description: "our contributions to Wikidata: the audit's drafts, review, and the bot" },
  subCommands: {
    queue: api("queue", "edits by state (draft by default)", { state: pos("draft | approved | done | rejected | failed") }, async (a, call) => {
      const q = await call("GET", `/api/v1/admin/contributions?state=${a.state ?? "draft"}`);
      show(a, q, () => {
        console.log(`Bot ${q.bot ? "ready" : "not set up (WIKIDATA_BOT_USER, WIKIDATA_BOT_PASSWORD)"} · ${Object.entries(q.counts).map(([k, v]) => `${k} ${v}`).join(" · ") || "empty"}`);
        if (q.audit?.gaps) console.log(Object.entries(q.audit.gaps).map(([k, g]: [string, any]) => `${k}: ${g.found} of ${g.total} on Wikidata (${g.missing} missing)`).join(" · "));
        table([["id", "target", "what"], ...q.items.map((i: any) => [i.id, i.target ?? "new", i.title])]);
      });
    }),
    audit: api("audit", "run the audit now (drafts fixes)", {}, async (a, call) => { const r = await call("POST", "/api/v1/admin/contributions/audit", {}); show(a, r, () => console.log(`Drafted ${r.drafted} (${r.new} new); missing: ${JSON.stringify(r.missing)}`)); }),
    approve: api("approve", "approve edits by id", { ids: pos("ids, space-separated", true) }, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/contributions/decide", { ids: a._, state: "approved" }); show(a, r, () => console.log(`Approved ${r.changed}.`));
    }),
    reject: api("reject", "reject edits by id", { ids: pos("ids, space-separated", true) }, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/contributions/decide", { ids: a._, state: "rejected" }); show(a, r, () => console.log(`Rejected ${r.changed}.`));
    }),
    run: api("run", "make up to 20 approved edits with the bot", {}, async (a, call) => { const r = await call("POST", "/api/v1/admin/contributions/run", {}); show(a, r, () => console.log(`Done ${r.done}, failed ${r.failed}.`)); }),
  },
  default: "queue",
});

/** The data repository's own command, run where that repository is checked out ($IA_DATA or ../data beside this one). */
export const datarepo = defineCommand({
  meta: { name: "datarepo", description: "the open data repository's ia-data (check, build, queue research); flags pass through" },
  run: ({ rawArgs }) => {
    const dir = resolve(process.env.IA_DATA ?? [join(root(), "..", "data"), join(root(), "..", "internetadventurer-data")].find(existsSync) ?? join(root(), "..", "data"));
    if (!existsSync(dir)) die(`no data repository at ${dir}: clone internetadventurer/data there, or set IA_DATA`);
    sh(`ia-data ${rawArgs.join(" ")}`, "uv", ["run", "ia-data", ...rawArgs], dir);
  },
});
