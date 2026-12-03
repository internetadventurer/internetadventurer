/**
 * External link audit: every outside URL the app shows people (web/src, server copy and docs), checked for life.
 *
 *   pnpm exec tsx scripts/check-links.ts            # prints a report, exits 1 if any link is dead
 *   pnpm exec tsx scripts/check-links.ts --json     # machine-readable, for the weekly GitHub Action
 *
 * "Dead" means 404/410/5xx or no answer. 401/403/429 count as alive-but-guarded (many sites block bots), and
 * API or template URLs (with ${…}, {z}/{x}/{y}, query placeholders) are skipped.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = ["web/src", "server", "../../docs", "../../README.md", "../../ops/docs"];
const SKIP_HOST = /(^|\.)(localhost|127\.0\.0\.1|example\.(com|org)|ia\.test|internetadventurer\.com|api\.mapbox\.com|api\.github\.com|nominatim\.openstreetmap\.org|api\.foursquare\.com|places-api\.foursquare\.com|r2\.cloudflarestorage\.com|tiles\.openfreemap\.org|build\.protomaps\.com|protomaps\.github\.io|query\.wikidata\.org|api\.firecrawl\.dev|api\.resend\.com|overturemaps-us-west-2|fastly\.4sqi\.net|ss3\.4sqi\.net|w3\.org|schema\.org|sitemaps\.org|opengis\.net|topografix\.com)$/;
const URL_RE = /https?:\/\/[^\s"'`<>)\]}\\,]+/g;

function files(p: string): string[] {
  try {
    const st = statSync(p);
    if (st.isFile()) return /\.(tsx?|md|html|json)$/.test(p) ? [p] : [];
    return readdirSync(p).filter((f) => !["node_modules", "dist", ".git"].includes(f)).flatMap((f) => files(join(p, f)));
  } catch { return []; }
}

export function collect(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const f of ROOTS.flatMap(files)) {
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(URL_RE)) {
      let u = m[0].replace(/[.;:!?]+$/, "");
      if (/\$\{|\{[a-z]+\}|%7B/i.test(u)) continue;
      try { const host = new URL(u).hostname; if (SKIP_HOST.test(host)) continue; u = new URL(u).toString(); } catch { continue; }
      found.set(u, [...(found.get(u) ?? []), f]);
    }
  }
  return found;
}

export async function check(url: string): Promise<{ url: string; status: number | null; ok: boolean; note?: string }> {
  const headers = { "user-agent": "internetadventurer-linkcheck/1.0 (+https://internetadventurer.com/built-with; privacy@internetadventurer.com)", accept: "text/html,*/*" };
  for (const method of ["HEAD", "GET"] as const) {
    try {
      const r = await fetch(url, { method, headers, redirect: "follow", signal: AbortSignal.timeout(15_000) });
      if (method === "HEAD" && [403, 405, 501].includes(r.status)) continue;   // many servers dislike HEAD
      if ([401, 403, 429].includes(r.status)) return { url, status: r.status, ok: true, note: "guarded (bot check or sign-in)" };
      return { url, status: r.status, ok: r.status < 400 };
    } catch (e: any) { if (method === "GET") return { url, status: null, ok: false, note: String(e?.cause?.code ?? e?.message ?? e).slice(0, 80) }; }
  }
  return { url, status: null, ok: false };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const links = collect();
  const urls = [...links.keys()].sort();
  const results: Awaited<ReturnType<typeof check>>[] = [];
  for (let i = 0; i < urls.length; i += 8) results.push(...(await Promise.all(urls.slice(i, i + 8).map(check))));
  const dead = results.filter((r) => !r.ok);
  if (process.argv.includes("--json")) console.log(JSON.stringify({ checked: results.length, dead: dead.map((d) => ({ ...d, in: links.get(d.url) })) }, null, 1));
  else {
    for (const r of results) console.log(`${r.ok ? "ok  " : "DEAD"} ${r.status ?? "---"} ${r.url}${r.note ? `  (${r.note})` : ""}`);
    console.log(`\n${results.length} links, ${dead.length} dead`);
    for (const d of dead) console.log(`  ${d.url}\n    in ${links.get(d.url)!.join(", ")}`);
  }
  process.exit(dead.length ? 1 : 0);
}
