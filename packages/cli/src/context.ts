/**
 * @purpose What every ia command shares: the flags, the token, the transport to the admin API, and the output helpers.
 * @why One place decides how a command reaches the site (HTTP with an ops token, or --direct inside the site's own
 *      process when it is down), so each command is only its request and its table.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";

export const PROD = "https://internetadventurer.com", DEV = "https://internetadventurer.vercel.app";
const SERVICE = "internetadventurer", ACCOUNT = "ia-ops-token";
const CONFIG = join(homedir(), ".config", "internetadventurer", "ia.json");

/** Flags every command accepts. */
export const shared = {
  json: { type: "boolean", description: "raw JSON output" },
  url: { type: "string", description: "site URL (default $IA_URL or the production site)" },
  direct: { type: "boolean", description: "run the routes inside this process against DATABASE_URL (from apps/site)" },
} as const;
export type Shared = { json?: boolean; url?: string; direct?: boolean };

export type Call = (method: string, path: string, body?: unknown) => Promise<any>;
let directFactory: (() => Promise<Call>) | null = null;
let override: Call | null = null;
/** The site registers how to run routes in-process (--direct); the CLI never imports the site. */
export const useDirect = (f: () => Promise<Call>) => { directFactory = f; };
/** Tests swap the transport. */
export const useTransport = (c: Call | null) => { override = c; };

/** Say what went wrong and stop (exit 1). */
export function die(msg: string): never { console.error(`ia: ${msg}`); process.exit(1); }

export const siteUrl = (a: Shared) => (a.url ?? process.env.IA_URL ?? PROD).replace(/\/$/, "");

export function readToken(): string | null {
  if (process.env.IA_TOKEN) return process.env.IA_TOKEN;
  if (platform() === "darwin") {
    try { return execFileSync("security", ["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* not saved */ }
  }
  try { return JSON.parse(readFileSync(CONFIG, "utf8")).token ?? null; } catch { return null; }
}
export function saveToken(token: string) {
  if (platform() === "darwin") { execFileSync("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", ACCOUNT, "-w", token]); return "the macOS keychain"; }
  mkdirSync(join(homedir(), ".config", "internetadventurer"), { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG, JSON.stringify({ token }), { mode: 0o600 });
  return CONFIG;
}
export function forgetToken() {
  if (platform() === "darwin") { try { execFileSync("security", ["delete-generic-password", "-s", SERVICE, "-a", ACCOUNT], { stdio: "ignore" }); } catch { /* none */ } }
  if (existsSync(CONFIG)) writeFileSync(CONFIG, "{}", { mode: 0o600 });
}

export async function parse(r: Response) {
  const text = await r.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!r.ok) die(`${r.status}: ${data?.detail ?? data?.message ?? text.slice(0, 300)}`);
  return data;
}

/** How this command reaches the admin API. */
export async function transport(a: Shared): Promise<Call> {
  if (override) return override;
  if (a.direct) {
    if (!directFactory) die("--direct runs from the site package: pnpm --filter @internetadventurer/site exec ia --direct …");
    return directFactory();
  }
  const token = readToken(), url = siteUrl(a);
  if (!token) die(`Not signed in. Create an ops token in Admin › Operations (${url}/administration/operations), then run: ia login`);
  return async (method, path, body) => parse(await fetch(url + path, { method, headers: { Authorization: `Bearer ${token}`, "User-Agent": "ia (internetadventurer.com ops CLI)",
    ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) }));
}

// ---------------------------------------------------------------------------------------------- output ---
export const usd = (x: number | null | undefined) => `$${(x ?? 0).toFixed(2)}`;
export const ago = (t: number | null | undefined) => {
  if (!t) return "never";
  const d = Math.floor((Date.now() / 1000 - t) / 86400);
  return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
export function table(rows: (string | number)[][]) {
  if (!rows.length) return;
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i] ?? "").length)));
  for (const r of rows) console.log(r.map((c, i) => (typeof c === "number" ? String(c).padStart(w[i]) : String(c).padEnd(w[i]))).join("  ").trimEnd());
}
export const show = (a: Shared, data: unknown, pretty: () => void) => (a.json ? console.log(JSON.stringify(data, null, 2)) : pretty());
export const MARK: Record<string, string> = { fresh: "✓", live: "●", due: "!", stale: "✗", unknown: "?", off: "–" };
