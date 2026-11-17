/**
 * Getting started: the checklist the administrator works through once (Admin › Setup), and that stays as a health
 * summary afterwards. Each step says whether it's done, exactly what's missing, and where to fix it. Keys are never
 * entered here: a step that needs one names the environment variable to set.
 */
import { env } from "../env.js";
import { ENVIRONMENT, overview as configOverview } from "../config.js";
import { stateGet, stateSet } from "./settings.js";
import * as storage from "./storage.js";

type Step = { id: string; title: string; status: "done" | "todo" | "optional"; detail: string; fix?: { tab: string; label: string } };
const has = (name: string) => { const e = ENVIRONMENT.find((x) => x.name === name); return [name, ...(e?.alias ?? [])].some((n) => env(n)); };
const missing = (...names: string[]) => names.filter((n) => !has(n));

async function steps(): Promise<Step[]> {
  const out: Step[] = [];
  const core = missing("BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "OWNER_EMAIL");
  out.push({ id: "site", title: "Site and sign-in sessions", status: core.length ? "todo" : "done",
    detail: core.length ? `Set ${core.join(", ")} in the environment.` : `Running at ${env("BETTER_AUTH_URL")}; ${env("OWNER_EMAIL")} is the administrator.` });
  const fsq = missing("FOURSQUARE_CLIENT_ID", "FOURSQUARE_CLIENT_SECRET");
  out.push({ id: "foursquare", title: "Foursquare sign-in", status: fsq.length ? "todo" : "done",
    detail: fsq.length ? `Set ${fsq.join(" and ")} from the Foursquare developer app.` : `Connected.${has("FOURSQUARE_WEBHOOK_SECRET") ? " Real-time pushes on." : " Set FOURSQUARE_WEBHOOK_SECRET for real-time check-ins (optional)."}` });
  out.push({ id: "scheduler", title: "Scheduler", status: has("CRON_SECRET") ? "done" : "todo",
    detail: has("CRON_SECRET") ? "The 30-minute job is protected." : "Set CRON_SECRET (any long random string); the scheduler sends it as a Bearer token." });
  out.push({ id: "email", title: "Email", status: has("RESEND_API_KEY") ? "done" : "todo", fix: { tab: "settings", label: "Email settings" },
    detail: has("RESEND_API_KEY") ? "Resend is connected; check the sender under Settings › Email." : "Set RESEND_API_KEY, then choose the sending domain under Settings › Email." });
  const b = await storage.buckets(), check = await storage.backupCheck(), active = await storage.backupActive();
  const primary = storage.configured();
  out.push({ id: "storage", title: "Storage (primary bucket)", status: primary ? "done" : "todo", fix: { tab: "backups", label: "Storage" },
    detail: primary ? `Bucket ${b.primary.bucket}.` : !storage.hasKeys("primary") ? "Set S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY (a token for the primary bucket)."
      : "Enter the primary bucket's account or endpoint under Backups › Storage." });
  out.push({ id: "backup", title: "Backup bucket", status: active ? "done" : "optional", fix: { tab: "backups", label: "Storage" },
    detail: active ? `Monthly and yearly backups go to ${b.backup.bucket}; everything else stays in ${b.primary.bucket}.` : !storage.hasKeys("backup") ? `Optional: create ${b.backup.bucket} and set BACKUP_S3_ACCESS_KEY_ID and BACKUP_S3_SECRET_ACCESS_KEY (a token for that bucket only). Until then long-term backups stay in the primary bucket.`
      : check?.ok === false ? `Its check failed: ${check.error}` : "Keys are set; the next scheduler run checks it." });
  const costs = await stateGet<any>("cost_settings", null);
  out.push({ id: "costs", title: "Budget", status: costs ? "done" : "todo", fix: { tab: "costs", label: "Costs" },
    detail: costs ? `Monthly budget $${costs.budget ?? 50}, low-cost mode from $${costs.threshold ?? 35}.` : "Confirm the monthly budget and the low-cost threshold (defaults: $50 and $35)." });
  const cfg = await configOverview();
  out.push({ id: "environment", title: "Environment clean-up", status: cfg.stale.length || cfg.renames.length ? "optional" : "done", fix: { tab: "settings", label: "Settings" },
    detail: cfg.stale.length || cfg.renames.length ? [cfg.stale.length ? `Safe to delete: ${cfg.stale.map((s) => s.name).join(", ")}.` : "",
      cfg.renames.length ? `Rename when you next rotate: ${cfg.renames.map((r) => `${r.from} → ${r.to}`).join(", ")}.` : ""].filter(Boolean).join(" ") : "Only current names are set." });
  return out;
}

export async function overview() {
  const s = await steps(), done = await stateGet<{ at: number } | null>("setup_done", null);
  return { steps: s, remaining: s.filter((x) => x.status === "todo").length, completed: done?.at ?? null };
}
export async function complete() {
  const o = await overview();
  if (o.remaining) throw Object.assign(new Error(`${o.remaining} required step${o.remaining === 1 ? " is" : "s are"} still open: ${o.steps.filter((x) => x.status === "todo").map((x) => x.title).join(", ")}.`), { status: 409 });
  await stateSet("setup_done", { at: Math.floor(Date.now() / 1000) });
  return overview();
}
