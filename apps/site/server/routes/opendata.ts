/**
 * Our open data over HTTP: what the release holds and covers (the open data page), the rankings explorer ("best places
 * to start fresh"), best places to move to from where you are, the licences and authorities guides, and the editors'
 * tools: the research queue, Discover for one place, the run-file export and a manual sync.
 */
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { sql } from "drizzle-orm";
import { db, queryOne } from "../db/client.js";
import { isAdmin } from "../auth.js";
import * as od from "../features/opendata.js";
import * as rk from "../features/rankings.js";
import * as moving from "../features/moving.js";
import * as auth from "../features/authorities.js";
import * as deep from "../features/discover-deep.js";
import { cdn } from "./helpers.js";
import type { Env } from "./types.js";

const LEVELS = new Set(["country", "region", "metro", "city"]);
/** `w.<group>=n` in the query string: the explorer's own weights, 0 to 5. */
const weightsOf = (q: Record<string, string>) => Object.fromEntries(Object.entries(q).filter(([k]) => k.startsWith("w.")).map(([k, v]) => [k.slice(2), Math.max(0, Math.min(5, Math.round(Number(v) || 0)))]));

export function opendataRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------------- public
  app.get("/api/v1/public/opendata", (c) => {
    cdn(c, 600);
    const r = od.release();
    return c.json({ version: r.version, licence: r.licence, about: r.about, totals: r.totals, coverage: r.coverage, groups: r.groups,
      criteria: r.criteria.map(({ suggested_sources, ...c }) => ({ ...c, suggested: suggested_sources ?? [] })), profiles: r.profiles, runs: r.runs,
      sources: r.sources, visa: r.relations.find((x: any) => x.id === "visa")?.source ?? null, repository: od.DATA_REPO, licences: auth.topics() });
  });
  app.get("/api/v1/public/opendata/download", (c) => {
    cdn(c, 3600);
    let body: string;
    try { body = gunzipSync(readFileSync(new URL("../data/opendata.json.gz", import.meta.url))).toString("utf8"); }
    catch { throw new HTTPException(404, { message: "No open data release is bundled with this deploy." }); }
    return c.body(body, 200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="ia-research-${od.release().version}.json"` });
  });

  app.get("/api/v1/public/rankings", async (c) => {
    cdn(c, 600);
    const q = c.req.query();
    const level = LEVELS.has(q.level) ? (q.level as od.Level) : undefined;
    try {
      const r = await rk.rank({ profile: q.profile, level, cc: q.cc || null, weights: weightsOf(q) });
      const shown = new Set(r.criteria.map((x) => x.id));
      return c.json({ ...r, places: r.places.slice(0, Number(q.limit) || 400).map((p) => ({ ...p,
        values: Object.fromEntries(Object.entries(p.values).filter(([k]) => shown.has(k)).map(([k, v]) => [k, { value: v.value, unit: v.unit, as_of: v.as_of, source: v.source, inherited: v.inherited ?? null,
          url: v.qualifiers?.url ?? null, status: v.qualifiers?.status ?? null }])) })),
        profiles: od.release().profiles.map((p) => ({ id: p.id, label: p.label, description: p.description, levels: p.levels, lens: p.lens })), groups: od.release().groups });
    } catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });

  app.get("/api/v1/public/moving", async (c) => {
    const q = c.req.query(), u = c.get("maybeUser");
    if (q.history !== "1") cdn(c, 600);
    const passports = String(q.passport ?? "").split(",").filter(Boolean);
    if (!passports.length || !/^[A-Za-z]{2}$/.test(q.home ?? "")) throw new HTTPException(400, { message: "Send passport (one or more country codes, comma separated) and home (a country code)." });
    const weights = Object.fromEntries(Object.keys(moving.FACTORS).filter((f) => q[`w.${f}`] != null).map((f) => [f, Math.max(0, Math.min(5, Number(q[`w.${f}`]) || 0))]));
    try { return c.json(await moving.suggest({ passports, home: q.home, profile: q.profile, weights, userId: q.history === "1" ? u?.id ?? null : null, includeClosed: q.closed === "1" })); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });

  app.get("/api/v1/public/licences", (c) => { cdn(c, 600); return c.json(auth.topics()); });
  app.get("/api/v1/public/licences/:topic", (c) => {
    cdn(c, 600);
    const t = auth.byTopic(c.req.param("topic"));
    if (!t.items.length && !t.laws.length) throw new HTTPException(404, { message: "We don't have that topic for any jurisdiction yet." });
    return c.json(t);
  });

  // the contributions page (/open/source): every repository, the work to pick up now, and who has helped
  app.get("/api/v1/public/contribute", async (c) => {
    cdn(c, 600);
    const r = od.release();
    const gaps = [...r.coverage].filter((x) => x.missing > 0).sort((a, b) => b.missing - a.missing).slice(0, 12)
      .map((x) => ({ ...x, label: od.criterion(x.criterion)?.label ?? x.criterion }));
    const found = r.coverage.reduce((s, x) => s + x.found, 0);
    const national = new Set((r.authorities ?? []).filter((f: any) => f.jurisdiction.level === "national").map((f: any) => f.jurisdiction.cc));
    const countries = r.places.filter((p) => p.level === "country");
    const withoutAuthorities = countries.filter((p) => !national.has(p.id));
    const pending = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where status = 'pending' and source_id in ('community', ${od.SOURCE})`);
    const byAuthor = new Map<string, { by: string; runs: number; values: number }>();
    for (const run of r.runs) { const a = byAuthor.get(run.by) ?? { by: run.by, runs: 0, values: 0 }; a.runs++; a.values += run.values; byAuthor.set(run.by, a); }
    const { impact } = await import("../features/contributors.js");
    return c.json({
      repositories: [
        { id: "app", name: "internetadventurer.com", what: "The site, the API, the client libraries (sdks/) and the phone app (mobile/).", start: "README.md, then docs/development.md", licence: "AGPL-3.0" },
        { id: "data", name: "internetadventurer-data", what: "The open place research: criteria, researched values, profiles, the visa relation and the authorities archive, with the ia-data checker.", start: "README.md, then CONTRIBUTING.md", licence: "CC0-1.0 (data), MIT (tools)" },
        { id: "ops", name: "internetadventurer-operations", what: "How it runs: deploying from zero, self-hosting, releasing the libraries and the phone app.", start: "ia/docs/README.md", licence: "MIT" },
      ],
      work: { gaps, found, missing: r.totals.missing ?? 0, countries_without_authorities: withoutAuthorities.length, countries: countries.length,
        sample_without_authorities: withoutAuthorities.slice(0, 12).map((p) => p.name), pending_suggestions: pending?.n ?? 0, release: r.version },
      impact: { ...(await impact()), research: [...byAuthor.values()].sort((a, b) => b.values - a.values) },
    });
  });

  // ------------------------------------------------------------------------------------------- editors
  const admin = (c: any) => { const u = c.get("user"); if (!isAdmin(u)) throw new HTTPException(403, { message: "Administrator only." }); return u; };
  app.get("/api/v1/admin/opendata", async (c) => {
    admin(c);
    const r = od.release();
    const pending = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where status = 'pending' and (source_id = ${od.SOURCE} or (source_id = 'community' and qualifiers ? 'criterion'))`);
    const claims = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where source_id = ${od.SOURCE} and superseded_at is null and status = 'live'`);
    const { stateGet } = await import("../features/settings.js");
    return c.json({ version: r.version, totals: r.totals, coverage: r.coverage, sync: await stateGet("opendata_sync", {}), pending: pending?.n ?? 0, claims: claims?.n ?? 0, repository: od.DATA_REPO });
  });
  app.post("/api/v1/admin/opendata/sync", async (c) => { admin(c); rk.clearCache(); return c.json(await od.sync(true)); });
  app.get("/api/v1/admin/opendata/queue", async (c) => {
    admin(c);
    const q = c.req.query();
    const items = await od.queue({ level: q.level, cc: q.cc, criterion: q.criterion, limit: Math.min(5000, Number(q.limit) || 500) });
    const crit = [...new Set(items.map((i) => i.criterion))].map((id) => od.criterion(id));
    if (q.download === "1") c.header("Content-Disposition", `attachment; filename="research-queue.json"`);
    return c.json({ criteria: crit, items, prompt: `${od.DATA_REPO}/blob/main/research/PROMPT.md` });
  });
  app.get("/api/v1/admin/opendata/export", async (c) => {
    admin(c);
    const run = await od.exportRun(Number(c.req.query("since")) || 0);
    c.header("Content-Disposition", `attachment; filename="${run.date}-${run.id}.json"`);
    return c.json(run);
  });
  app.get("/api/v1/admin/opendata/authority-leads", async (c) => { admin(c); return c.json({ leads: await deep.authorityLeads() }); });
  app.get("/api/v1/admin/opendata/discover/:id", async (c) => { admin(c); const g = await deep.gaps(c.req.param("id")); if (!g) throw new HTTPException(404, { message: "No such place." });
    return c.json({ place: g.place, criteria: g.criteria.map((x) => ({ id: x.id, label: x.label })), topics: g.topics }); });
  app.post("/api/v1/admin/opendata/discover/:id", async (c) => {
    const u = admin(c);
    try { return c.json(await deep.run(c.req.param("id"), u)); }
    catch (e: any) { if (e instanceof HTTPException) throw e; throw new HTTPException(409, { message: e.message }); }
  });
  return app;
}
