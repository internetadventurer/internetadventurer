/**
 * The place reference over HTTP: the world index and every place page (public, CDN-cached), members' suggestions
 * (community claims, reviewed before they show), and the administrator's source levels, purge and review queue.
 */
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { isAdmin } from "../auth.js";
import * as bestHere from "../features/best-here.js";
import * as ref from "../features/reference.js";
import * as sources from "../features/sources.js";
import * as sup from "../features/superlatives.js";
import * as discover from "../features/discover.js";
import { cdn, PUBLIC_MEMBER } from "./helpers.js";
import { user, userCountries } from "../db/schema.js";
import * as od from "../features/opendata.js";
import * as rankings from "../features/rankings.js";
import * as authoritiesFor from "../features/authorities.js";
import * as canonical from "../features/canonical.js";
import * as guide from "../features/guide.js";
import * as contribute from "../features/contribute.js";
import * as street from "../features/street.js";
import type { Env } from "./types.js";

const SUGGESTABLE = new Set(["nickname", "known_for", "best_time_to_visit", "local_tip", "pronunciation", "fun_fact"]);

/** The researched criteria for a place's level, grouped, each with its value and every note a reader needs to trust it
 * (source, read or found, the date it describes, when it was checked and when it's next due), or marked as a gap. */
async function researchBlock(place: { id: string; kind: string; cc: string | null }) {
  const level = place.kind === "venue" ? "place" : place.kind;
  const r = od.release();
  const crits = r.criteria.filter((c) => od.appliesAt(c, level, place.cc) && !od.fromClaims(c, level));
  if (!crits.length) return null;
  const vals = (await od.valuesFor([place.id], crits, level)).get(place.id) ?? {};
  const today = new Date().toISOString().slice(0, 10);
  const groups = r.groups.map((g) => ({ ...g, items: crits.filter((c) => c.group === g.id).map((c) => {
    const v = vals[c.id], q = v?.qualifiers ?? {};
    return { id: c.id, label: c.label, description: c.description, unit: c.unit, better: c.better ?? null, read: c.read ?? null, set_by: c.set_by ?? null,
      value: v?.value ?? null, as_of: v?.as_of ?? null, note: q.note ?? null, source_url: q.url ?? null, publisher: q.publisher ?? null, status: q.status ?? null,
      checked: q.checked ?? null, next_check: q.next_check ?? null, overdue: Boolean(q.next_check && q.next_check < today), run: q.run ?? null, by: q.by ?? null, inherited: v?.inherited ?? null };
  }) })).filter((g) => g.items.length);
  const filled = groups.flatMap((g) => g.items).filter((i) => i.value != null);
  return { release: r.version, repository: od.DATA_REPO, groups, filled: filled.length, total: crits.length,
    read: filled.filter((i) => i.status === "read").length, found: filled.filter((i) => i.status === "found").length };
}

export function referenceRoutes() {
  const app = new Hono<Env>();

  // ------------------------------------------------------------------------------------------------- public
  app.get("/api/v1/public/places/world", async (c) => {
    cdn(c, 600);
    const rows = await queryRows<any>(db(), sql`select p.id, p.name, p.slug, p.cc, p.population,
        (select coalesce(value->>0, value #>> '{}') from claims k where k.place_id = p.id and k.property = 'continent' and k.superseded_at is null and k.status = 'live' limit 1) continent,
        (select count(*)::int from places r where r.parent_id = p.id) regions
      from places p where p.kind = 'country' order by p.name`);
    const counts = await queryOne<any>(db(), sql`select count(*) filter (where kind = 'country')::int countries, count(*) filter (where kind = 'region')::int regions,
      count(*) filter (where kind = 'city')::int cities, (select count(*)::int from claims where superseded_at is null and status = 'live') claims from places`);
    return c.json({ countries: rows, counts });
  });

  app.get("/api/v1/public/place/:slug", async (c) => {
    cdn(c, 600);
    const pg = await ref.page(c.req.param("slug"));
    if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    const continent = pg.facts.continent?.value ?? null;
    const superlatives = await sup.forPlace(pg.place, continent);
    // the community: how many explorers who chose to be public have been here (countries for now)
    const community = pg.place.kind === "country" && pg.place.cc
      ? await queryOne<any>(db(), sql`select count(*)::int explorers, coalesce(sum(${userCountries.checkins}), 0)::int checkins from ${userCountries}
          join ${user} on ${user.id} = ${userCountries.userId} where ${userCountries.cc} = ${pg.place.cc} and ${PUBLIC_MEMBER}`)
      : null;
    // Discover: the outline, what's there by group, what's inside, the community's favourites and every list covering it
    const local = await discover.localView(pg.place, pg.chain, pg.children);
    // our own research: the researched criteria for this level (with their sources, or a gap to fill), its ranks under
    // each profile, and who does what here
    const research = await researchBlock(pg.place);
    const ranks = await rankings.forPlace(pg.place).catch(() => []);
    const authorities = authoritiesFor.forPlace(pg.place, pg.chain);
    const record = await canonical.forPlace(pg, { research, authorities, ranks });
    const best = await bestHere.bestOf(pg.place).catch(() => null);
    return c.json({ ...pg, superlatives, community, local, research, ranks, authorities, canonical: record, best });
  });

  // one of a page's best-of lists, deeper: up to 100 a page, to the top 2,000
  app.get("/api/v1/public/place/:slug/best/:list", async (c) => {
    const list = c.req.param("list") as bestHere.BestList;
    if (!bestHere.BEST_LISTS.includes(list)) throw new HTTPException(404, { message: `The lists are ${bestHere.BEST_LISTS.join(", ")}.` });
    const pg = await ref.page(c.req.param("slug"));
    if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    cdn(c, 600);
    return c.json(await bestHere.bestList(pg.place, list, Number(c.req.query("limit") ?? 100) || 100, Number(c.req.query("offset") ?? 0) || 0));
  });

  // the canonical record alone: one place, or every country (the downloadable atlas), each fact with its source and context
  app.get("/api/v1/public/place/:slug/canonical", async (c) => {
    cdn(c, 3600);
    const pg = await ref.page(c.req.param("slug"));
    if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    const research = await researchBlock(pg.place), authorities = authoritiesFor.forPlace(pg.place, pg.chain);
    return c.json(await canonical.forPlace(pg, { research, authorities, ranks: await rankings.forPlace(pg.place).catch(() => []) }));
  });
  // the street lookup: a US address to who serves it and what it's like. The address comes in the body and is never
  // stored or logged; the answer is never cached.
  app.post("/api/v1/public/street", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const address = String(body?.address ?? "").trim();
    if (address.length < 5 || address.length > 200) throw Object.assign(new Error("Type a US street address, like 1600 Pennsylvania Ave NW, Washington, DC."), { status: 400, hint: "Include the street, the city and the state." });
    c.header("Cache-Control", "no-store");
    const r = await street.lookup(address);
    if (!r) throw new HTTPException(404, { message: "We couldn't find that address. Check the spelling, and include the city and state." });
    return c.json(r);
  });

  // "Working with this place": the authorities in the order a newcomer needs them, with contacts, key facts and gaps
  app.get("/api/v1/public/place/:slug/guide", async (c) => {
    cdn(c, 3600);
    const pg = await ref.page(c.req.param("slug"));
    if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." });
    const research = await researchBlock(pg.place), authorities = authoritiesFor.forPlace(pg.place, pg.chain);
    const ranks = await rankings.forPlace(pg.place).catch(() => []);
    return c.json(guide.forPlace(pg, { canonical: await canonical.forPlace(pg, { research, authorities, ranks }), ranks }));
  });
  app.get("/api/v1/public/canonical/countries", async (c) => {
    cdn(c, 86_400);
    const ids = await queryRows<{ id: string }>(db(), sql`select id from places where kind = 'country' order by name`);
    const out: any[] = [];
    for (const { id } of ids) {
      const pg = await ref.page(id);
      if (pg) out.push(await canonical.forPlace(pg, { research: await researchBlock(pg.place), authorities: authoritiesFor.forPlace(pg.place, pg.chain) }));
    }
    c.header("Content-Disposition", `attachment; filename="internet-adventurer-atlas-countries.json"`);
    return c.json({ format: "ia-canonical/1", licence: "Each fact carries its source's licence; our research is CC0", generated: new Date().toISOString(), places: out });
  });

  app.get("/api/v1/public/impact", async (c) => { cdn(c, 300); return c.json(await (await import("../features/contributors.js")).impact()); });

  // ---------------------------------------------------------------------------------------- members suggest
  app.post("/api/v1/places/:id/suggest", async (c) => {
    const u = c.get("user"), id = c.req.param("id");
    const b = await c.req.json().catch(() => ({}));
    const property = String(b.property ?? ""), value = String(b.value ?? "").trim(), cite = String(b.source_url ?? "").trim();
    // a researched criterion: it needs a source, and it joins the open data (exported to the data repository once accepted)
    const crit = od.criterion(property);
    if (crit) {
      const place = await queryOne<{ kind: string; cc: string | null }>(db(), sql`select kind, cc from places where id = ${id}`);
      if (!place) throw new HTTPException(404, { message: "No such place." });
      if (!od.appliesAt(crit, place.kind, place.cc) || od.fromClaims(crit, place.kind)) throw new HTTPException(400, { message: `${crit.label} isn't researched for this place.` });
      if (!/^https:\/\/\S+$/.test(cite)) throw new HTTPException(400, { message: "A researched fact needs its source: the https:// page that shows it." });
      if (!value || value.length > 500) throw new HTTPException(400, { message: "Write the value (up to 500 characters)." });
      const parsed = crit.read === "number" ? Number(value.replace(/[, ]/g, "")) : crit.read === "count" ? value.split(/[;\n]/).map((s) => s.trim()).filter(Boolean) : value;
      if (crit.read === "number" && !Number.isFinite(parsed)) throw new HTTPException(400, { message: `${crit.label} is a number (in ${crit.unit}).` });
      await db().execute(sql`insert into claims(place_id, property, value, unit, as_of, source_id, source_ref, retrieved_at, license, status, contributor, qualifiers)
        values (${id}, ${property}, ${JSON.stringify(parsed)}::jsonb, ${crit.unit}, ${String(b.as_of ?? "").slice(0, 20) || null}, 'community', ${u.id}, ${Math.floor(Date.now() / 1000)}, 'CC0-1.0', 'pending', ${u.id},
          ${JSON.stringify({ criterion: property, url: cite, reference_url: cite, status: "found", checked: new Date().toISOString().slice(0, 10) })}::jsonb)`);
      return c.json({ pending: true, note: "Thanks! An editor checks the source, then it shows on the page and joins the open data (CC0)." }, 201);
    }
    if (!SUGGESTABLE.has(property)) throw new HTTPException(400, { message: `Suggest one of: ${[...SUGGESTABLE].join(", ")}, or a researched fact.` });
    if (value.length < 2 || value.length > 500) throw new HTTPException(400, { message: "Write between 2 and 500 characters." });
    if (cite && !/^https:\/\/\S+$/.test(cite)) throw new HTTPException(400, { message: "A source must be an https:// link." });
    if (!(await queryOne(db(), sql`select 1 from places where id = ${id}`))) throw new HTTPException(404, { message: "No such place." });
    await db().execute(sql`insert into claims(place_id, property, value, source_id, source_ref, retrieved_at, license, status, contributor, qualifiers)
      values (${id}, ${property}, ${JSON.stringify(value)}::jsonb, 'community', ${u.id}, ${Math.floor(Date.now() / 1000)}, 'CC0-1.0', 'pending', ${u.id},
        ${JSON.stringify(cite ? { reference_url: cite } : {})}::jsonb)
      on conflict do nothing`);
    return c.json({ pending: true, note: "Thanks! It shows on the page once it's reviewed. Contributions are shared as open data (CC0)." }, 201);
  });

  // ---------------------------------------------------------------------------------------- contributing (experts and locals)
  app.get("/api/v1/public/contributors/roles", async (c) => { cdn(c, 300); return c.json(await contribute.summary()); });
  app.get("/api/v1/me/expertise", async (c) => c.json({ expertise: await contribute.get(c.get("user").id) }));
  app.put("/api/v1/me/expertise", async (c) => c.json({ expertise: await contribute.set(c.get("user").id, await c.req.json().catch(() => ({}))) }));
  app.post("/api/v1/places/:id/guide-suggest", async (c) =>
    c.json(await contribute.suggest(c.get("user").id, c.req.param("id"), await c.req.json().catch(() => ({}))), 201));

  // -------------------------------------------------------------------------------------------- administrator
  const admin = (c: any) => { if (!isAdmin(c.get("user"))) throw new HTTPException(403, { message: "Administrator only." }); return c.get("user"); };
  app.get("/api/v1/admin/opendata/guide-export", async (c) => {
    admin(c);
    const out = await contribute.exportGuide(Number(c.req.query("since")) || 0);
    c.header("Content-Disposition", `attachment; filename="${out.date}-guide-contributions.json"`);
    return c.json(out);
  });
  app.get("/api/v1/admin/sources", async (c) => {
    const lv = await sources.levels();
    const counts = new Map((await queryRows<any>(db(), sql`select source_id, count(*)::int n, max(retrieved_at) last from claims where superseded_at is null group by source_id`)).map((r) => [r.source_id, r]));
    return c.json({ sources: sources.SOURCES.map((s) => ({ id: s.id, name: s.name, url: s.url, kind: s.kind, license: s.license, attribution: s.attribution, levels: s.levels,
      level: lv[s.id], frozen: Boolean(s.frozen), verified: s.verified ?? null, claims: counts.get(s.id)?.n ?? 0, last: counts.get(s.id)?.last ?? null })),
      log: await sources.log(50), progress: await (await import("../features/settings.js")).stateGet("reference_progress", {}) });
  });
  app.post("/api/v1/admin/sources/:id/level", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    try { return c.json({ level: await sources.setLevel(c.req.param("id"), b.level, u.name ?? u.id, String(b.reason ?? "")) }); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });
  app.post("/api/v1/admin/sources/:id/purge", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    if (b.confirm !== "PURGE") throw new HTTPException(400, { message: "Type PURGE to confirm. This deletes everything stored from this source." });
    try { return c.json(await sources.purge(c.req.param("id"), u.name ?? u.id, String(b.reason ?? "purged"))); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
  });
  app.get("/api/v1/admin/mappings", async (c) => { admin(c); const m = await import("../features/mapping.js"); return c.json({ domains: await m.domains(), mappings: await m.list() }); });
  app.post("/api/v1/admin/mappings", async (c) => {
    const u = admin(c), b = await c.req.json().catch(() => ({}));
    const m = await import("../features/mapping.js");
    if (!b.domain || !b.source_id || !b.raw) throw new HTTPException(400, { message: "Send domain, source_id and raw (and canonical, or null to mark it as not mappable)." });
    try { await m.set(String(b.domain), String(b.source_id), String(b.raw), b.canonical ?? null, u.name ?? u.id, b.note ? String(b.note).slice(0, 300) : null); }
    catch (e: any) { throw new HTTPException(400, { message: e.message }); }
    return c.json({ saved: true });
  });
  // a slice of the reference, then the world's designated places (failed steps retried now), within one request
  app.post("/api/v1/admin/reference/refresh", async (c) => { admin(c); return c.json(await ref.longTick(45_000, { retry: true })); });
  // where the world's load stands (Admin › Sources)
  app.get("/api/v1/admin/world/status", async (c) => { admin(c); return c.json(await (await import("../features/world.js")).status()); });
  // contributions to Wikidata: the audit's drafts and administrators' additions, reviewed here and made by the bot
  const designationMap = async () => ((await (await import("../features/settings.js")).stateGet<any>("world_progress", {})).class_map?.designation ?? {}) as Record<string, string[]>;
  const wd = () => import("../features/wikidata.js");
  app.get("/api/v1/admin/contributions", async (c) => { admin(c); return c.json(await (await wd()).list(c.req.query("state") || undefined)); });
  app.post("/api/v1/admin/contributions/decide", async (c) => {
    const who = String(admin(c)?.email ?? admin(c)?.id), b = await c.req.json().catch(() => ({}));
    if (!Array.isArray(b.ids) || !["approved", "rejected", "draft"].includes(b.state)) return c.json({ detail: "Send ids and a state: approved, rejected or draft." }, 400);
    return c.json(await (await wd()).decide(b.ids.filter((i: unknown) => typeof i === "string"), b.state, who, typeof b.note === "string" ? b.note : undefined));
  });
  app.post("/api/v1/admin/contributions/propose", async (c) => {
    const who = String(admin(c)?.email ?? admin(c)?.id);
    try { return c.json(await (await wd()).propose(await c.req.json().catch(() => ({})), await designationMap(), who)); }
    catch (e: any) { return c.json({ detail: e.message }, e.status ?? 400); }
  });
  app.post("/api/v1/admin/contributions/audit", async (c) => { admin(c); return c.json(await (await wd()).audit(await designationMap())); });
  app.post("/api/v1/admin/contributions/run", async (c) => {
    admin(c);
    try { return c.json(await (await wd()).run(20)); } catch (e: any) { return c.json({ detail: e.message }, e.status ?? 502); }
  });
  app.get("/api/v1/admin/claims/pending", async (c) => {
    admin(c);
    return c.json({ claims: await queryRows(db(), sql`select c.id, c.place_id, p.name place, p.slug, c.property, c.value, c.qualifiers, c.retrieved_at, u.name member, u.handle
      from claims c join places p on p.id = c.place_id left join "user" u on u.id = c.contributor where c.status = 'pending' order by c.retrieved_at limit 200`) });
  });
  app.post("/api/v1/admin/claims/:id/review", async (c) => {
    admin(c);
    const b = await c.req.json().catch(() => ({}));
    const r = await db().execute(sql`update claims set status = ${b.approve ? "live" : "rejected"} where id = ${Number(c.req.param("id"))} and status = 'pending'`);
    if (!r.rowCount) throw new HTTPException(404, { message: "Nothing pending with that id." });
    return c.json({ status: b.approve ? "live" : "rejected" });
  });
  return app;
}
