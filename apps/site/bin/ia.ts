#!/usr/bin/env -S npx --no-install tsx
/**
 * ia: the Internet Adventurer operations command line.
 *
 * Like a TV remote for the admin pages: every command calls the same admin API the Admin screens use, as you (an
 * administrator), with a personal ops token. `--direct` runs the very same routes inside this process against
 * DATABASE_URL instead, for when the app itself is down (it needs the production environment: `vercel env pull`).
 *
 *   ia login                         save an ops token (Admin › Operations › Ops tokens) in the macOS keychain
 *   ia status                        health, cost mode, spend, offline mode, data that needs attention
 *   ia costs                         spend by provider, the month-end and 12-month forecast
 *   ia costs mode <auto|normal|low|minimal>
 *   ia costs set budget=50 threshold=35 spike=5 fixed.neon=19
 *   ia data                          freshness of everything we depend on
 *   ia data refresh <id> [source]    e.g. ia data refresh tiles · ia data refresh wikidata unesco
 *   ia offline                       the durable offline cache
 *   ia members [pending|approved|all] · ia approve <uid> · ia sync <uid>
 *   ia backup [start]                backups, or start one now
 *   ia storage                       the bucket's folders (media, backups, cache, tiles): bucket, class, size, the move
 *   ia storage set backups.bucket=archive backups.class=STANDARD_IA media.class=STANDARD
 *   ia storage move [start|step]
 *   ia cleanup [--only a,b]         what the clean-up would remove (dry run), by provider
 *   ia cleanup run --yes            remove it (the monthly job does the same); ia cleanup cancel
 *   ia tokens [create <name> | revoke <id>]
 *   ia content                       every editable page, file, template, image and data file: default or overridden
 *   ia content get <key>             what the site serves now
 *   ia content set <key> <file> <reason>   save a new version of a text item (pages, emails, llms.txt, data files)
 *   ia content revert <key> <version> <reason> · ia content reset <key> <reason>
 *   ia api <GET|POST> <path> [json]  anything else in the admin API
 *   ia check                         every check (types, unused code, build, unit and end-to-end tests)
 *   ia deploy                        `ia check`, then push main (Vercel deploys it); nothing ships unless all pass
 *
 * Options: --url (default $IA_URL or https://internetadventurer.com; dev: https://internetadventurer-com.vercel.app),
 * --json (raw output), --direct. The token comes from $IA_TOKEN, the keychain, or ~/.config/internetadventurer/ia.json.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";

const PROD = "https://internetadventurer.com", DEV = "https://internetadventurer-com.vercel.app";
const SERVICE = "internetadventurer", ACCOUNT = "ia-ops-token";
const CONFIG = join(homedir(), ".config", "internetadventurer", "ia.json");

const argv = process.argv.slice(2);
const flag = (name: string) => { const i = argv.indexOf(name); if (i < 0) return false; argv.splice(i, 1); return true; };
const opt = (name: string) => { const i = argv.indexOf(name); if (i < 0) return undefined; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const asJson = flag("--json"), direct = flag("--direct");
const url = (opt("--url") ?? process.env.IA_URL ?? PROD).replace(/\/$/, "");
const [cmd = "help", ...args] = argv;

// ------------------------------------------------------------------------------------------- the token ---
function readToken(): string | null {
  if (process.env.IA_TOKEN) return process.env.IA_TOKEN;
  if (platform() === "darwin") {
    try { return execFileSync("security", ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* not saved */ }
  }
  try { return JSON.parse(readFileSync(CONFIG, "utf8")).token ?? null; } catch { return null; }
}
function saveToken(token: string) {
  if (platform() === "darwin") {
    execFileSync("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", ACCOUNT, "-w", token]);
    return "the macOS keychain";
  }
  mkdirSync(join(homedir(), ".config", "internetadventurer"), { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG, JSON.stringify({ token }), { mode: 0o600 });
  return CONFIG;
}
function forgetToken() {
  if (platform() === "darwin") { try { execFileSync("security", ["delete-generic-password", "-s", SERVICE, "-a", ACCOUNT], { stdio: "ignore" }); } catch { /* none */ } }
  if (existsSync(CONFIG)) writeFileSync(CONFIG, "{}", { mode: 0o600 });
}

// ----------------------------------------------------------------------------------------- the transport ---
type Call = (method: string, path: string, body?: unknown) => Promise<any>;
async function transport(): Promise<Call> {
  if (direct) {
    if (!process.env.DATABASE_URL) die("--direct needs DATABASE_URL (vercel env pull .env.production, then: set -a; . ./.env.production; set +a)");
    const { createApp } = await import("../server/app.js");
    const { db } = await import("../server/db/client.js");
    const { allowDirect } = await import("../server/features/opstokens.js");
    const { sql } = await import("drizzle-orm");
    const admin = ((await db().execute(sql`select id from "user" where role = 'admin' and coalesce(banned, false) = false order by created_at limit 1`)).rows[0] as any)?.id;
    if (!admin) die("No administrator in this database.");
    const secret = allowDirect(admin), app = createApp();
    return async (method, path, body) => parse(await app.request(path, { method, headers: { Authorization: `Bearer direct_${secret}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined }));
  }
  const token = readToken();
  if (!token) die(`Not signed in. Create an ops token in Admin › Operations (${url}/administration/operations), then run: ia login`);
  return async (method, path, body) => parse(await fetch(url + path, { method, headers: { Authorization: `Bearer ${token}`, "User-Agent": "ia (internetadventurer.com ops CLI)",
    ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) }));
}
async function parse(r: Response) {
  const text = await r.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!r.ok) die(`${r.status}: ${data?.detail ?? data?.message ?? text.slice(0, 300)}`);
  return data;
}
function die(msg: string): never { console.error(`ia: ${msg}`); process.exit(1); }

// ---------------------------------------------------------------------------------------------- output ---
const usd = (x: number | null | undefined) => `$${(x ?? 0).toFixed(2)}`;
const ago = (t: number | null | undefined) => {
  if (!t) return "never";
  const d = Math.floor((Date.now() / 1000 - t) / 86400);
  return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
function table(rows: (string | number)[][]) {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? "").length)));
  for (const r of rows) console.log(r.map((c, i) => (typeof c === "number" ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join("  ").trimEnd());
}
const show = (data: unknown, pretty: () => void) => (asJson ? console.log(JSON.stringify(data, null, 2)) : pretty());
const MARK: Record<string, string> = { fresh: "✓", live: "●", due: "!", stale: "✗", unknown: "?", off: "–" };

function costsOut(c: any) {
  show(c, () => {
    console.log(`Mode: ${c.mode} (${c.why})   setting: ${c.settings.mode}`);
    console.log(`Budget ${usd(c.settings.budget)} · threshold ${usd(c.settings.threshold)} · spike guard ${c.settings.spike}× · burst ${c.burst_per_minute}/min per server`);
    console.log(`This month ${c.spend.month}: ${usd(c.spend.total)} so far · ${usd(c.spend.projected)} by month end\n`);
    table([["provider", "fixed", "metered", "so far", "month end", "run rate/mo"],
      ...c.spend.providers.map((p: any) => [p.name, usd(p.fixed), usd(p.metered), usd(p.mtd), usd(p.month_end), usd(p.monthly_run_rate)])]);
    const f = c.spend.forecast;
    console.log(`\nForecast: next month ${usd(f.next_month)} · next 12 months ${usd(f.next_12_months)} · if traffic doubled ${usd(f.doubled_traffic_month)}/mo (${f.basis})`);
  });
}

// -------------------------------------------------------------------------------------------- commands ---
async function main() {
  switch (cmd) {
    case "help": case "--help": case "-h": {
      const src = readFileSync(new URL(import.meta.url), "utf8");
      console.log(src.slice(src.indexOf(" * ia: "), src.indexOf(" */")).replace(/^ \* ?/gm, ""));
      return;
    }
    case "login": {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const token = (await rl.question(`Paste an ops token from ${url}/administration/operations: `)).trim();
      rl.close();
      if (!/^ia_[A-Za-z0-9_-]{20,}$/.test(token)) die("That doesn't look like an ops token (they start with ia_).");
      const ok = await fetch(`${url}/api/v1/admin/costs`, { headers: { Authorization: `Bearer ${token}` } });
      if (!ok.ok) die(`${url} didn't accept it (${ok.status}).`);
      console.log(`Saved to ${saveToken(token)}.`);
      return;
    }
    case "logout": forgetToken(); console.log("Forgotten."); return;
    case "check": return check();
    case "deploy": {
      check();
      const r = spawnSync("git", ["-c", "push.negotiate=true", "push", process.env.IA_REMOTE ?? "origin", "HEAD:main"], { stdio: "inherit" });
      if (r.status) die("push failed");
      console.log(`Pushed. Vercel deploys ${PROD} from main (previews: ${DEV}).`);
      return;
    }
  }
  const call = await transport();
  switch (cmd) {
    case "status": {
      const [costs, data, health] = await Promise.all([call("GET", "/api/v1/admin/costs"), call("GET", "/api/v1/admin/data"),
        direct ? Promise.resolve(null) : fetch(`${url}/api/v1/health`).then((r) => r.json()).catch(() => ({ ok: false }))]);
      const attention = data.items.filter((i: any) => ["due", "stale"].includes(i.status));
      show({ health, mode: costs.mode, why: costs.why, spend: costs.spend.total, projected: costs.spend.projected, offline: data.offline, attention }, () => {
        console.log(`Internet Adventurer · ${direct ? "direct (DATABASE_URL)" : url}`);
        if (health) console.log(`Health: ${health.ok ? "ok" : "DOWN"}${health.offline ? " · OFFLINE MODE (read-only)" : ""}`);
        console.log(`Cost mode: ${costs.mode} (${costs.why})`);
        console.log(`Spend: ${usd(costs.spend.total)} this month · ${usd(costs.spend.projected)} projected · budget ${usd(costs.settings.budget)}`);
        console.log(`Offline cache: ${data.offline.objects.toLocaleString()} saved reads in ${data.offline.store}`);
        console.log(attention.length ? `Needs attention: ${attention.map((i: any) => `${i.id} (${i.status})`).join(", ")}` : "Data: all fresh");
      });
      return;
    }
    case "costs": {
      if (args[0] === "mode") {
        if (!["auto", "normal", "low", "minimal"].includes(args[1])) die("ia costs mode <auto|normal|low|minimal>");
        return costsOut(await call("POST", "/api/v1/admin/costs", { mode: args[1] }));
      }
      if (args[0] === "set") {
        const b: any = { fixed: {} };
        for (const kv of args.slice(1)) {
          const [k, v] = kv.split("=");
          if (k.startsWith("fixed.")) b.fixed[k.slice(6)] = Number(v); else if (["budget", "threshold", "spike"].includes(k)) b[k] = Number(v); else die(`unknown setting ${k}`);
        }
        return costsOut(await call("POST", "/api/v1/admin/costs", b));
      }
      if (args[0] === "clear-spike") return costsOut(await call("POST", "/api/v1/admin/costs", { clear_spike: true }));
      return costsOut(await call("GET", "/api/v1/admin/costs"));
    }
    case "data": {
      if (args[0] === "refresh") {
        if (!args[1]) die("ia data refresh <id> [source]");
        const r = await call("POST", "/api/v1/admin/data/refresh", { id: args[1], source: args[2] });
        return show(r, () => console.log(r.message));
      }
      const d = await call("GET", "/api/v1/admin/data");
      return show(d, () => table([["", "id", "data", "updated", "keeps", "detail"],
        ...d.items.map((i: any) => [MARK[i.status] ?? "?", i.id, i.name, i.group === "live" ? "live" : ago(i.updated), i.cadence_days ? `${i.cadence_days}d` : "", i.detail ?? (i.upstream_version ? `upstream ${i.upstream_version}` : "")])]));
    }
    case "offline": { const o = await call("GET", "/api/v1/admin/offline"); return show(o, () => console.log(`${o.offline ? "OFFLINE NOW (read-only)" : "Online"} · ${o.objects.toLocaleString()} saved reads, ${(o.bytes / 1e6).toFixed(1)} MB in ${o.store}`)); }
    case "members": {
      const want = args[0] ?? "pending";
      const { users } = await call("GET", "/api/v1/admin/users");
      const rows = users.filter((u: any) => want === "all" || u.status === want);
      return show(rows, () => table([["id", "name", "handle", "status", "home"], ...rows.map((u: any) => [u.id, u.name ?? "", u.handle ? `@${u.handle}` : "", u.status, u.home_city ?? ""])]));
    }
    case "approve": case "deny": {
      if (!args[0]) die(`ia ${cmd} <uid> [reason]`);
      const r = await call("POST", `/api/v1/admin/users/${args[0]}/status`, { status: cmd === "approve" ? "approved" : "rejected", reason: args.slice(1).join(" ") || undefined });
      return show(r, () => console.log(`${r.user.name ?? args[0]}: ${r.user.status}${r.email?.sent ? " · email sent" : ""}`));
    }
    case "sync": { if (!args[0]) die("ia sync <uid>"); const r = await call("POST", `/api/v1/admin/users/${args[0]}/sync`, {}); return show(r, () => console.log("Sync queued.")); }
    case "backup": {
      if (args[0] === "pause") { if (!args[1]) die("ia backup pause <ISO time, e.g. 2026-11-23T03:00:00Z>"); const r = await call("POST", "/api/v1/admin/archive/settings", { paused_until: args[1] }); return show(r, () => console.log(`Backups paused until ${new Date(r.settings.paused_until * 1000).toISOString()}.`)); }
      if (args[0] === "resume") { const r = await call("POST", "/api/v1/admin/archive/settings", { paused_until: null }); return show(r, () => console.log("Backups resumed.")); }
      if (args[0] === "purge-old") { if (args[1] !== "--yes") die("ia backup purge-old --yes   (deletes backups older than a day for good, then starts a full backup)"); const r = await call("POST", "/api/v1/admin/archive/purge-old", { confirm: "PURGE" }); return show(r, () => console.log(`Purged ${r.purged.length} backups; fresh backup ${r.started ? "started" : "not started"}.`)); }
      if (args[0] === "delete-all") { if (args[1] !== "--yes") die("ia backup delete-all --yes   (deletes every backup for good)"); const r = await call("POST", "/api/v1/admin/archive/delete-all", { confirm: "DELETE ALL BACKUPS" }); return show(r, () => console.log(`Deleted ${r.deleted} objects.`)); }
      if (args[0] === "start") { const r = await call("POST", "/api/v1/admin/archive/backup", { scope: args[1] === "app" ? "app" : "data+app" }); return show(r, () => console.log("Backup started; ia backup shows progress.")); }
      const a = await call("GET", "/api/v1/admin/archive");
      return show(a, () => { if (a.job) console.log(`Job: ${a.job.kind} ${a.job.done ? "done" : "running"}`); table([["id", "when", "scope", "size"], ...(a.backups ?? []).slice(0, 15).map((b: any) => [b.id, new Date(b.at * 1000).toISOString().slice(0, 16), b.scope, `${((b.bytes ?? 0) / 1e6).toFixed(1)} MB`])]); });
    }
    case "storage": {
      const show_ = (d: any) => show(d, () => {
        const b = d.buckets, at = (x: any) => `${x.bucket} (${x.provider === "r2" ? `R2 ${x.account ?? "account?"}` : x.endpoint ?? "endpoint?"}, ${x.region}) keys ${x.keys ? "set" : `missing: ${x.key_names.join(", ")}`}`;
        console.log(`Primary ${at(b.primary)}`);
        console.log(`Backup  ${at(b.backup)} · ${b.backup.active ? "taking backups" : !b.backup.enabled ? "turned off" : b.backup.check?.ok === false ? `check failed: ${b.backup.check.error}` : "not checked yet"}`);
        table([["folder", "bucket", "class", "objects", "size", "per month", "to move"], ...d.folders.map((f: any) =>
          [f.folder, f.bucket, f.class, f.objects, `${(f.bytes / 1e6).toFixed(1)} MB`, usd(f.monthly_usd), f.to_move || ""])]);
        console.log(`Move: ${d.migration.status}${d.migration.moved ? `, ${d.migration.moved} moved` : ""}${d.migration.error ? ` (last error: ${d.migration.error})` : ""}`);
      });
      if (args[0] === "set") {   // ia storage set backup.bucket=internetadventurer-backup backup.provider=s3 backup.endpoint=https://… backups.class=STANDARD_IA
        const b: any = {};
        for (const kv of args.slice(1)) {
          const i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1), [area, field] = k.split(".");
          if ((area === "backups" || area === "media") && field === "class") (b.layout ??= {})[area] = { class: v };
          else if ((area === "primary" || area === "backup") && ["provider", "account", "endpoint", "region", "bucket", "enabled"].includes(field))
            ((b.buckets ??= {})[area] ??= {})[field] = field === "enabled" ? v === "true" : v;
          else die(`unknown setting ${k}`);
        }
        return show_(await call("POST", "/api/v1/admin/storage/layout", b));
      }
      if (args[0] === "check") return show_(await call("POST", "/api/v1/admin/storage/check", { bucket: args[1] ?? "backup" }));
      if (args[0] === "move") return show_(await call("POST", "/api/v1/admin/storage/move", { action: args[1] ?? "step" }));
      return show_(await call("GET", "/api/v1/admin/storage/layout"));
    }
    case "cleanup": {   // ia cleanup [plan] [--only vercel,storage] · ia cleanup run --yes · ia cleanup cancel
      const oi = args.indexOf("--only"), only = oi >= 0 ? args[oi + 1]?.split(",") : undefined;
      const mb = (b: number) => (b ? `${(b / 1e6).toFixed(1)} MB` : "");
      if (args[0] === "run") {
        if (!args.includes("--yes")) die("ia cleanup run --yes   (deletes everything `ia cleanup` lists, for good)");
        const r = await call("POST", "/api/v1/admin/cleanup/run", { confirm: "CLEAN UP", ...(only ? { only } : {}) });
        return show(r, () => { table([["what", "planned", "removed", "failed"], ...r.run.results.map((x: any) => [x.label, x.planned, x.done, x.failed || ""])]);
          console.log(r.run.finished ? "Done." : "Not finished in one go; the scheduler carries on (ia cleanup shows progress)."); });
      }
      if (args[0] === "cancel") return show(await call("POST", "/api/v1/admin/cleanup/cancel", {}), () => console.log("Forgotten."));
      const s = await call("GET", "/api/v1/admin/cleanup");
      const p = await call("POST", "/api/v1/admin/cleanup/plan", only ? { only } : {});
      return show({ status: s, plan: p }, () => {
        console.log(`Policy: ${p.policy.aggressive ? `aggressive (${p.policy.mode} mode)` : "normal"} · monthly ${s.monthly ? "on" : "off"}${s.current ? " · a run is in progress" : ""}`);
        table([["provider", "ready", ""], ...s.providers.map((x: any) => [x.label, x.ready ? "yes" : "no", x.why])]);
        table([["would remove", "count", "size"], ...p.findings.map((f: any) => [f.label, f.count, mb(f.bytes)])]);
        for (const e of p.errors) console.log(`! ${e.provider}: ${e.error}`);
        console.log(p.findings.length ? "ia cleanup run --yes   removes these." : "Nothing is stale.");
      });
    }
    case "tokens": {
      if (args[0] === "create") { const t = await call("POST", "/api/v1/admin/tokens", { name: args.slice(1).join(" ") || "ia CLI" }); return show(t, () => console.log(`Token (shown once): ${t.token}`)); }
      if (args[0] === "revoke") { const r = await call("POST", `/api/v1/admin/tokens/${args[1]}/revoke`, {}); return show(r, () => console.log(r.revoked ? "Revoked." : "No such token.")); }
      const { tokens } = await call("GET", "/api/v1/admin/tokens");
      return show(tokens, () => table([["id", "name", "created", "last used"], ...tokens.map((t: any) => [t.id, t.name, ago(t.created), ago(t.last_used)])]));
    }
    case "content": {   // Admin › Content from the command line; images are uploaded in Admin
      const [sub, key, x, ...rest] = args;
      const why = (r: string[]) => r.join(" ").trim() || die("Say why (it goes in the change log).");
      if (!sub) {
        const o = await call("GET", "/api/v1/admin/content");
        return show(o, () => table([["key", "state", "version", "last change"], ...o.items.map((i: any) =>
          [i.key, i.overridden ? "overridden" : "default", i.version ?? "", i.last ? `${i.last.author ?? "?"}, ${ago(i.last.at)}: ${i.last.reason ?? ""}` : ""])]));
      }
      if (!key) die("ia content get|set|revert|reset <key> …");
      if (sub === "get") {
        const d = await call("GET", `/api/v1/admin/content/${encodeURIComponent(key)}`);
        if (d.text == null) die(`${d.item.label} is an image: download it from Admin › Content (${url}/administration/content).`);
        return process.stdout.write(d.text.endsWith("\n") ? d.text : `${d.text}\n`);
      }
      if (sub === "set") { if (!x) die("ia content set <key> <file> <reason>"); const r = await call("PUT", `/api/v1/admin/content/${encodeURIComponent(key)}`, { text: readFileSync(x, "utf8"), reason: why(rest) }); return show(r, () => console.log("Saved.")); }
      if (sub === "revert") { const r = await call("POST", `/api/v1/admin/content/${encodeURIComponent(key)}/revert`, { version: Number(x), reason: why(rest) }); return show(r, () => console.log(`Restored version ${x}.`)); }
      if (sub === "reset") { const r = await call("POST", `/api/v1/admin/content/${encodeURIComponent(key)}/reset`, { reason: why([x ?? "", ...rest].filter(Boolean)) }); return show(r, () => console.log("Back to the default.")); }
      return die("ia content get|set|revert|reset <key> …");
    }
    case "api": {
      const [method = "GET", path] = args;
      if (!path?.startsWith("/api/v1/admin/")) die("ia api <GET|POST> /api/v1/admin/… [json]");
      return console.log(JSON.stringify(await call(method.toUpperCase(), path, args[2] ? JSON.parse(args[2]) : undefined), null, 2));
    }
    default: die(`unknown command “${cmd}” (ia help)`);
  }
}

/** Every check that gates a deploy, in order; stops at the first failure. */
function check() {
  // The same steps as `mise run check`, from the repository root, through Turborepo.
  const root = new URL("../../..", import.meta.url).pathname;
  const steps: [string, string, string[], string?][] = [
    ["types, unused code and builds", "pnpm", ["turbo", "run", "typecheck", "unused", "build"], root],
    ["docs", "pnpm", ["exec", "tsx", "scripts/docs.ts", "--check"]],
    ["unit and end-to-end tests", "pnpm", ["turbo", "run", "test", "e2e"], root],
  ];
  for (const [name, bin, a, cwd] of steps) {
    console.log(`▸ ${name}`);
    const r = spawnSync(bin, a, { stdio: "inherit", cwd: cwd ?? process.cwd() });
    if (r.status) die(`${name} failed; nothing deployed.`);
  }
  console.log("All checks passed.");
}

await main();
