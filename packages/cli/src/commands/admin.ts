/**
 * @purpose The admin commands: status, costs, data freshness, offline cache, members, backups, storage, clean-up,
 *          ops tokens, editable content, and any other admin route.
 * @why A remote for the Admin screens: each calls the same admin API as an administrator with an ops token.
 */
import { readFileSync } from "node:fs";
import { defineCommand } from "citty";
import { MARK, ago, die, show, siteUrl, table, usd, type Shared } from "../context.js";
import { api, pos } from "../leaf.js";

function costsOut(a: Shared, c: any) {
  show(a, c, () => {
    console.log(`Mode: ${c.mode} (${c.why})   setting: ${c.settings.mode}`);
    console.log(`Budget ${usd(c.settings.budget)} · threshold ${usd(c.settings.threshold)} · spike guard ${c.settings.spike}× · burst ${c.burst_per_minute}/min per server`);
    console.log(`This month ${c.spend.month}: ${usd(c.spend.total)} so far · ${usd(c.spend.projected)} by month end\n`);
    table([["provider", "fixed", "metered", "so far", "month end", "run rate/mo"],
      ...c.spend.providers.map((p: any) => [p.name, usd(p.fixed), usd(p.metered), usd(p.mtd), usd(p.month_end), usd(p.monthly_run_rate)])]);
    const f = c.spend.forecast;
    console.log(`\nForecast: next month ${usd(f.next_month)} · next 12 months ${usd(f.next_12_months)} · if traffic doubled ${usd(f.doubled_traffic_month)}/mo (${f.basis})`);
  });
}

export const status = api("status", "health, cost mode, spend, offline mode, data that needs attention", {}, async (a, call) => {
  const [costs, data, health] = await Promise.all([call("GET", "/api/v1/admin/costs"), call("GET", "/api/v1/admin/data"),
    a.direct ? Promise.resolve(null) : fetch(`${siteUrl(a)}/api/v1/health`).then((r) => r.json()).catch(() => ({ ok: false }))]);
  const attention = data.items.filter((i: any) => ["due", "stale"].includes(i.status));
  show(a, { health, mode: costs.mode, why: costs.why, spend: costs.spend.total, projected: costs.spend.projected, offline: data.offline, attention }, () => {
    console.log(`Internet Adventurer · ${a.direct ? "direct (DATABASE_URL)" : siteUrl(a)}`);
    if (health) console.log(`Health: ${health.ok ? "ok" : "DOWN"}${health.offline ? " · OFFLINE MODE (read-only)" : ""}`);
    console.log(`Cost mode: ${costs.mode} (${costs.why})`);
    console.log(`Spend: ${usd(costs.spend.total)} this month · ${usd(costs.spend.projected)} projected · budget ${usd(costs.settings.budget)}`);
    console.log(`Offline cache: ${data.offline.objects.toLocaleString()} saved reads in ${data.offline.store}`);
    console.log(attention.length ? `Needs attention: ${attention.map((i: any) => `${i.id} (${i.status})`).join(", ")}` : "Data: all fresh");
  });
});

export const costs = defineCommand({
  meta: { name: "costs", description: "spend by provider, the month-end and 12-month forecast" },
  subCommands: {
    show: api("show", "the current costs", {}, async (a, call) => costsOut(a, await call("GET", "/api/v1/admin/costs"))),
    mode: api("mode", "set the cost mode", { mode: pos("auto | normal | low | minimal", true) }, async (a, call) => {
      if (!["auto", "normal", "low", "minimal"].includes(a.mode)) die("ia costs mode <auto|normal|low|minimal>");
      costsOut(a, await call("POST", "/api/v1/admin/costs", { mode: a.mode }));
    }),
    set: api("set", "budget=50 threshold=35 spike=5 fixed.neon=19", {}, async (a, call) => {
      const b: any = { fixed: {} };
      for (const kv of a._ as string[]) {
        const [k, v] = kv.split("=");
        if (k.startsWith("fixed.")) b.fixed[k.slice(6)] = Number(v); else if (["budget", "threshold", "spike"].includes(k)) b[k] = Number(v); else die(`unknown setting ${k}`);
      }
      costsOut(a, await call("POST", "/api/v1/admin/costs", b));
    }),
    "clear-spike": api("clear-spike", "clear the spike guard", {}, async (a, call) => costsOut(a, await call("POST", "/api/v1/admin/costs", { clear_spike: true }))),
  },
  default: "show",
});

export const data = defineCommand({
  meta: { name: "data", description: "freshness of everything we depend on, and a refresh for each" },
  subCommands: {
    list: api("list", "every item and how fresh it is", {}, async (a, call) => {
      const d = await call("GET", "/api/v1/admin/data");
      show(a, d, () => table([["", "id", "data", "updated", "keeps", "detail"],
        ...d.items.map((i: any) => [MARK[i.status] ?? "?", i.id, i.name, i.group === "live" ? "live" : ago(i.updated), i.cadence_days ? `${i.cadence_days}d` : "", i.detail ?? (i.upstream_version ? `upstream ${i.upstream_version}` : "")])]));
    }),
    refresh: api("refresh", "refresh one item now, e.g. tiles · fsq_os · wikidata unesco", { id: pos("the item's id", true), source: pos("a source within it") }, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/data/refresh", { id: a.id, source: a.source });
      show(a, r, () => console.log(r.message));
    }),
  },
  default: "list",
});

export const offline = api("offline", "the durable offline cache", {}, async (a, call) => {
  const o = await call("GET", "/api/v1/admin/offline");
  show(a, o, () => console.log(`${o.offline ? "OFFLINE NOW (read-only)" : "Online"} · ${o.objects.toLocaleString()} saved reads, ${(o.bytes / 1e6).toFixed(1)} MB in ${o.store}`));
});

export const members = api("members", "members by status", { status: pos("pending | approved | all") }, async (a, call) => {
  const want = a.status ?? "pending";
  const { users } = await call("GET", "/api/v1/admin/users");
  const rows = users.filter((u: any) => want === "all" || u.status === want);
  show(a, rows, () => table([["id", "name", "handle", "status", "home"], ...rows.map((u: any) => [u.id, u.name ?? "", u.handle ? `@${u.handle}` : "", u.status, u.home_city ?? ""])]));
});
const decide = (name: "approve" | "deny") => api(name, `${name} a member`, { uid: pos("the member's id", true) }, async (a, call) => {
  const reason = (a._ as string[]).slice(1).join(" ") || undefined;
  const r = await call("POST", `/api/v1/admin/users/${a.uid}/status`, { status: name === "approve" ? "approved" : "rejected", reason });
  show(a, r, () => console.log(`${r.user.name ?? a.uid}: ${r.user.status}${r.email?.sent ? " · email sent" : ""}`));
});
export const approve = decide("approve"), deny = decide("deny");
export const sync = api("sync", "queue a member's sync", { uid: pos("the member's id", true) }, async (a, call) => {
  const r = await call("POST", `/api/v1/admin/users/${a.uid}/sync`, {});
  show(a, r, () => console.log("Sync queued."));
});

export const backup = defineCommand({
  meta: { name: "backup", description: "backups, or start, pause, resume or delete them" },
  subCommands: {
    list: api("list", "recent backups and the running job", {}, async (a, call) => {
      const r = await call("GET", "/api/v1/admin/archive");
      show(a, r, () => { if (r.job) console.log(`Job: ${r.job.kind} ${r.job.done ? "done" : "running"}`);
        table([["id", "when", "scope", "size"], ...(r.backups ?? []).slice(0, 15).map((b: any) => [b.id, new Date(b.at * 1000).toISOString().slice(0, 16), b.scope, `${((b.bytes ?? 0) / 1e6).toFixed(1)} MB`])]); });
    }),
    start: api("start", "start a backup now", { scope: pos("app | data+app") }, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/archive/backup", { scope: a.scope === "app" ? "app" : "data+app" });
      show(a, r, () => console.log("Backup started; ia backup shows progress."));
    }),
    pause: api("pause", "pause backups until an ISO time", { until: pos("e.g. 2026-11-23T03:00:00Z", true) }, async (a, call) => {
      const r = await call("POST", "/api/v1/admin/archive/settings", { paused_until: a.until });
      show(a, r, () => console.log(`Backups paused until ${new Date(r.settings.paused_until * 1000).toISOString()}.`));
    }),
    resume: api("resume", "resume backups", {}, async (a, call) => { const r = await call("POST", "/api/v1/admin/archive/settings", { paused_until: null }); show(a, r, () => console.log("Backups resumed.")); }),
    "purge-old": api("purge-old", "delete backups older than a day for good, then start a full one", { yes: { type: "boolean", description: "confirm" } }, async (a, call) => {
      if (!a.yes) die("ia backup purge-old --yes   (deletes backups older than a day for good, then starts a full backup)");
      const r = await call("POST", "/api/v1/admin/archive/purge-old", { confirm: "PURGE" });
      show(a, r, () => console.log(`Purged ${r.purged.length} backups; fresh backup ${r.started ? "started" : "not started"}.`));
    }),
    "delete-all": api("delete-all", "delete every backup for good", { yes: { type: "boolean", description: "confirm" } }, async (a, call) => {
      if (!a.yes) die("ia backup delete-all --yes   (deletes every backup for good)");
      const r = await call("POST", "/api/v1/admin/archive/delete-all", { confirm: "DELETE ALL BACKUPS" });
      show(a, r, () => console.log(`Deleted ${r.deleted} objects.`));
    }),
  },
  default: "list",
});

function storageOut(a: Shared, d: any) {
  show(a, d, () => {
    const b = d.buckets, at = (x: any) => `${x.bucket} (${x.provider === "r2" ? `R2 ${x.account ?? "account?"}` : x.endpoint ?? "endpoint?"}, ${x.region}) keys ${x.keys ? "set" : `missing: ${x.key_names.join(", ")}`}`;
    console.log(`Primary ${at(b.primary)}`);
    console.log(`Backup  ${at(b.backup)} · ${b.backup.active ? "taking backups" : !b.backup.enabled ? "turned off" : b.backup.check?.ok === false ? `check failed: ${b.backup.check.error}` : "not checked yet"}`);
    table([["folder", "bucket", "class", "objects", "size", "per month", "to move"], ...d.folders.map((f: any) =>
      [f.folder, f.bucket, f.class, f.objects, `${(f.bytes / 1e6).toFixed(1)} MB`, usd(f.monthly_usd), f.to_move || ""])]);
    console.log(`Move: ${d.migration.status}${d.migration.moved ? `, ${d.migration.moved} moved` : ""}${d.migration.error ? ` (last error: ${d.migration.error})` : ""}`);
  });
}
export const storage = defineCommand({
  meta: { name: "storage", description: "the buckets' folders: bucket, class, size, and the move between them" },
  subCommands: {
    show: api("show", "the layout", {}, async (a, call) => storageOut(a, await call("GET", "/api/v1/admin/storage/layout"))),
    set: api("set", "backups.class=STANDARD_IA backup.bucket=… primary.endpoint=…", {}, async (a, call) => {
      const b: any = {};
      for (const kv of a._ as string[]) {
        const i = kv.indexOf("="), k = kv.slice(0, i), v = kv.slice(i + 1), [area, field] = k.split(".");
        if ((area === "backups" || area === "media") && field === "class") (b.layout ??= {})[area] = { class: v };
        else if ((area === "primary" || area === "backup") && ["provider", "account", "endpoint", "region", "bucket", "enabled"].includes(field))
          ((b.buckets ??= {})[area] ??= {})[field] = field === "enabled" ? v === "true" : v;
        else die(`unknown setting ${k}`);
      }
      storageOut(a, await call("POST", "/api/v1/admin/storage/layout", b));
    }),
    check: api("check", "check a bucket's keys", { bucket: pos("primary | backup") }, async (a, call) => storageOut(a, await call("POST", "/api/v1/admin/storage/check", { bucket: a.bucket ?? "backup" }))),
    move: api("move", "start or step the move", { action: pos("start | step") }, async (a, call) => storageOut(a, await call("POST", "/api/v1/admin/storage/move", { action: a.action ?? "step" }))),
  },
  default: "show",
});

export const cleanup = defineCommand({
  meta: { name: "cleanup", description: "what the clean-up would remove (dry run), then run or cancel it" },
  subCommands: {
    plan: api("plan", "what would be removed", { only: { type: "string", description: "providers, comma-separated" } }, async (a, call) => {
      const only = a.only?.split(","), mb = (b: number) => (b ? `${(b / 1e6).toFixed(1)} MB` : "");
      const s = await call("GET", "/api/v1/admin/cleanup"), p = await call("POST", "/api/v1/admin/cleanup/plan", only ? { only } : {});
      show(a, { status: s, plan: p }, () => {
        console.log(`Policy: ${p.policy.aggressive ? `aggressive (${p.policy.mode} mode)` : "normal"} · monthly ${s.monthly ? "on" : "off"}${s.current ? " · a run is in progress" : ""}`);
        table([["provider", "ready", ""], ...s.providers.map((x: any) => [x.label, x.ready ? "yes" : "no", x.why])]);
        table([["would remove", "count", "size"], ...p.findings.map((f: any) => [f.label, f.count, mb(f.bytes)])]);
        for (const e of p.errors) console.log(`! ${e.provider}: ${e.error}`);
        console.log(p.findings.length ? "ia cleanup run --yes   removes these." : "Nothing is stale.");
      });
    }),
    run: api("run", "remove everything the plan lists, for good", { yes: { type: "boolean", description: "confirm" }, only: { type: "string", description: "providers, comma-separated" } }, async (a, call) => {
      if (!a.yes) die("ia cleanup run --yes   (deletes everything `ia cleanup` lists, for good)");
      const r = await call("POST", "/api/v1/admin/cleanup/run", { confirm: "CLEAN UP", ...(a.only ? { only: a.only.split(",") } : {}) });
      show(a, r, () => { table([["what", "planned", "removed", "failed"], ...r.run.results.map((x: any) => [x.label, x.planned, x.done, x.failed || ""])]);
        console.log(r.run.finished ? "Done." : "Not finished in one go; the scheduler carries on (ia cleanup shows progress)."); });
    }),
    cancel: api("cancel", "forget the current run", {}, async (a, call) => show(a, await call("POST", "/api/v1/admin/cleanup/cancel", {}), () => console.log("Forgotten."))),
  },
  default: "plan",
});

export const tokens = defineCommand({
  meta: { name: "tokens", description: "ops tokens: list, create, revoke" },
  subCommands: {
    list: api("list", "every ops token", {}, async (a, call) => {
      const { tokens: ts } = await call("GET", "/api/v1/admin/tokens");
      show(a, ts, () => table([["id", "name", "created", "last used"], ...ts.map((t: any) => [t.id, t.name, ago(t.created), ago(t.last_used)])]));
    }),
    create: api("create", "create one (shown once)", { name: pos("a name") }, async (a, call) => {
      const t = await call("POST", "/api/v1/admin/tokens", { name: a.name || "ia CLI" });
      show(a, t, () => console.log(`Token (shown once): ${t.token}`));
    }),
    revoke: api("revoke", "revoke one", { id: pos("the token's id", true) }, async (a, call) => {
      const r = await call("POST", `/api/v1/admin/tokens/${a.id}/revoke`, {});
      show(a, r, () => console.log(r.revoked ? "Revoked." : "No such token."));
    }),
  },
  default: "list",
});

const why = (r: string[]) => r.join(" ").trim() || die("Say why (it goes in the change log).");
export const content = defineCommand({
  meta: { name: "content", description: "every editable page, file, template, image and data file" },
  subCommands: {
    list: api("list", "default or overridden, and the last change", {}, async (a, call) => {
      const o = await call("GET", "/api/v1/admin/content");
      show(a, o, () => table([["key", "state", "version", "last change"], ...o.items.map((i: any) =>
        [i.key, i.overridden ? "overridden" : "default", i.version ?? "", i.last ? `${i.last.author ?? "?"}, ${ago(i.last.at)}: ${i.last.reason ?? ""}` : ""])]));
    }),
    get: api("get", "what the site serves now", { key: pos("the item's key", true) }, async (a, call) => {
      const d = await call("GET", `/api/v1/admin/content/${encodeURIComponent(a.key)}`);
      if (d.text == null) die(`${d.item.label} is an image: download it from Admin › Content.`);
      process.stdout.write(d.text.endsWith("\n") ? d.text : `${d.text}\n`);
    }),
    set: api("set", "save a new version of a text item", { key: pos("the item's key", true), file: pos("the file to upload", true) }, async (a, call) => {
      const r = await call("PUT", `/api/v1/admin/content/${encodeURIComponent(a.key)}`, { text: readFileSync(a.file, "utf8"), reason: why((a._ as string[]).slice(2)) });
      show(a, r, () => console.log("Saved."));
    }),
    revert: api("revert", "restore a version", { key: pos("the item's key", true), version: pos("the version", true) }, async (a, call) => {
      const r = await call("POST", `/api/v1/admin/content/${encodeURIComponent(a.key)}/revert`, { version: Number(a.version), reason: why((a._ as string[]).slice(2)) });
      show(a, r, () => console.log(`Restored version ${a.version}.`));
    }),
    reset: api("reset", "back to the default", { key: pos("the item's key", true) }, async (a, call) => {
      const r = await call("POST", `/api/v1/admin/content/${encodeURIComponent(a.key)}/reset`, { reason: why((a._ as string[]).slice(1)) });
      show(a, r, () => console.log("Back to the default."));
    }),
  },
  default: "list",
});

export const raw = api("api", "anything else in the admin API: ia api GET /api/v1/admin/… [json]", { method: pos("GET | POST | PUT", true), path: pos("/api/v1/admin/…", true), body: pos("JSON body") }, async (a, call) => {
  if (!String(a.path).startsWith("/api/v1/admin/")) die("ia api <GET|POST> /api/v1/admin/… [json]");
  console.log(JSON.stringify(await call(String(a.method).toUpperCase(), a.path, a.body ? JSON.parse(a.body) : undefined), null, 2));
});
