/**
 * The product's KPIs for the administrator: archive, editorial, audience and quality, each with its value, where it
 * comes from, and whether it can be measured yet.
 *
 * Member data stays under each member's own row security: archive and quality figures are read member by member (as
 * the backups do) and only totals leave; reader figures come from the anonymous daily counts. The whole report is
 * kept for an hour, so opening the page costs nothing after the first time.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { flush } from "./analytics.js";
import { cityAt } from "./checkin.js";
import * as library from "./library.js";
import * as trips from "./trips.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 = 400) => new HTTPException(s, { message: m });
const ratio = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null);
const since = (days: number) => new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
const MEMBERS_CAP = 300;

type Kpi = { group: "Archive" | "Editorial" | "Audience" | "Quality"; name: string; value: number | null; unit: string;
  detail?: string; source: string; measurable: "yes" | "partly" | "no"; target?: string };

let cache: { at: number; v: any } | null = null;

/** Archive and quality figures, member by member, totals only. */
async function members() {
  const ids = await queryRows<{ id: string }>(db(), sql`select id from "user" where role in ('member', 'admin') and banned is not true
    order by last_seen desc nulls last limit ${MEMBERS_CAP}`);
  const t = { profile: 0, stored: 0, checkins: 0, verified: 0, trips: 0, reshaped: 0, photos: 0, classified: 0, provenance: 0,
    edits: 0, sampled: 0, inside: 0, active: 0 };
  for (const { id } of ids) {
    await withMember(id, async (tx) => {
      const r = await queryOne<any>(tx, sql`select (select count(*) from checkins) stored,
          (select count(*) from checkins k join venues v on v.id = k.venue_id where v.id not like 'ia:%') verified,
          (select count(*) from venue_edits) edits`);
      const profile = Number((await kvGet<number>(tx, "profile_checkins")) ?? 0), stored = Number(r?.stored ?? 0);
      if (profile) { t.profile += profile; t.stored += Math.min(stored, profile); }
      t.checkins += stored; t.verified += Number(r?.verified ?? 0); t.edits += Number(r?.edits ?? 0);
      if (stored) t.active++;
      const ts = (await trips.cached(tx)).trips;
      t.trips += ts.length;
      t.reshaped += ts.filter((x: any) => x.hidden || x.merged || (x.edited && !x.renamed)).length;
      // geography: a sample of the member's places, checked against the nearest city in the place reference
      const sample = t.sampled >= 400 ? [] : await queryRows<any>(tx, sql`select lat, lng, cc from venues where lat is not null and cc is not null order by random() limit 25`);
      for (const v of sample) {
        const c = await cityAt(v.lat, v.lng);
        if (!c?.cc) continue;
        t.sampled++; if (c.cc.toUpperCase() === String(v.cc).toUpperCase()) t.inside++;
      }
    });
    const lib = await library.coverage(id).catch(() => null);
    if (lib) { t.photos += lib.total; t.classified += lib.classified; t.provenance += lib.provenance; }
  }
  return { ...t, counted: ids.length };
}

async function audit(kind: "duplicates" | "trips") {
  const r = await queryOne<any>(db(), sql`select count(*) filter (where correct)::int ok, count(*)::int n from kpi_audits
    where kind = ${kind} and at > ${now() - 90 * 86400}`);
  return { ok: Number(r?.ok ?? 0), n: Number(r?.n ?? 0) };
}

async function reader(days = 30) {
  await flush();
  const from = since(days);
  const rows = await queryRows<any>(db(), sql`select kind, a, b, sum(n)::bigint n from ui_daily where day >= ${from}
    and (kind = 'reader' or (kind = 'view' and (a like '/journey/%' or a like '/place/%' or a in ('/', '/places/world', '/explore')))
      or (kind = 'step' and b like '/place/%')) group by kind, a, b`);
  const sum = (f: (r: any) => boolean) => rows.filter(f).reduce((n, r) => n + Number(r.n), 0);
  const referrers = rows.filter((r) => r.kind === "reader" && r.a === "referral").sort((a, b) => Number(b.n) - Number(a.n)).slice(0, 5);
  return {
    returningYes: sum((r) => r.kind === "reader" && r.a === "returning" && r.b === "yes"),
    returningAll: sum((r) => r.kind === "reader" && r.a === "returning"),
    storyEnds: sum((r) => r.kind === "reader" && r.a === "story_end"),
    storyViews: sum((r) => r.kind === "view" && r.a === "/journey/:slug"),
    mapEvents: sum((r) => r.kind === "reader" && ["map_open", "map_pan", "pin_click"].includes(r.a)),
    mapViews: sum((r) => r.kind === "view"),
    discovery: sum((r) => r.kind === "step" && String(r.b).startsWith("/place/")),
    referrals: sum((r) => r.kind === "reader" && r.a === "referral"),
    referrers: referrers.map((r) => `${r.b} (${r.n})`).join(", "),
  };
}

async function editorial() {
  const r = await queryOne<any>(db(), sql`select
    (select count(*) from publications where state = 'approved')::int published,
    (select count(*) from (select distinct c ->> 'city', c ->> 'cc' from publications p, jsonb_array_elements(p.snapshot -> 'cities') c
      where p.state = 'approved') x)::int cities,
    (select count(*) from (select distinct jsonb_array_elements_text(snapshot -> 'countries') from publications where state = 'approved') x)::int countries,
    (select count(*) from publication_events where action = 'ai_draft')::int drafts,
    (select count(distinct publication_id) from publication_events e where action = 'ai_draft'
      and exists (select 1 from publications p where p.id = e.publication_id and p.published_at is not null))::int drafted_published,
    (select count(distinct publication_id) from publication_events where action = 'ai_draft')::int drafted,
    (select count(*) from publication_events where action = 'correct')::int corrections,
    (select count(*) from publications where published_at is not null)::int ever_published,
    (select percentile_cont(0.5) within group (order by (p.published_at - p.created_at)) from publications p where p.published_at is not null) median_s`);
  return r ?? {};
}

export async function report(force = false) {
  if (!force && cache && Date.now() - cache.at < 3600_000) return cache.v;
  const [m, dup, tripAudit, rd, ed, subs, incidents, reports] = await Promise.all([members(), audit("duplicates"), audit("trips"), reader(), editorial(),
    queryOne<any>(db(), sql`select count(*) filter (where state = 'confirmed')::int confirmed from newsletter_subscribers`),
    queryOne<any>(db(), sql`select count(*) filter (where at > ${now() - 30 * 86400})::int recent, count(*) filter (where fixed_at is null)::int open, count(*)::int total from privacy_incidents`),
    queryOne<any>(db(), sql`select count(*)::int n from publication_reports`)]);
  const kpis: Kpi[] = [
    { group: "Archive", name: "Imported media classified", value: ratio(m.classified, m.photos), unit: "%", detail: `${m.classified} of ${m.photos} photos have a place, a date and a kind`, source: "photo library", measurable: "yes" },
    { group: "Archive", name: "Location verification rate", value: ratio(m.verified, m.checkins), unit: "%", detail: `${m.verified} of ${m.checkins} check-ins are at a place with a provider id`, source: "venues", measurable: "yes" },
    { group: "Archive", name: "Duplicate detection accuracy", value: ratio(dup.ok, dup.n), unit: "%", detail: dup.n ? `${dup.ok} of ${dup.n} merged duplicates checked correct (90 days)` : "Check a sample below", source: "administrator's audit of their own photos", measurable: dup.n ? "yes" : "partly" },
    { group: "Archive", name: "Journey reconstruction accuracy", value: ratio(m.trips - m.reshaped, m.trips), unit: "%", detail: `${m.trips - m.reshaped} of ${m.trips} found trips kept without merging, splitting or hiding${tripAudit.n ? `; audit: ${tripAudit.ok} of ${tripAudit.n} right` : ""}`, source: "trip edits", measurable: "yes" },
    { group: "Archive", name: "Archive completeness", value: ratio(m.stored, m.profile), unit: "%", detail: `${m.stored} of the ${m.profile} check-ins Foursquare reports are synced`, source: "sync totals", measurable: "yes" },
    { group: "Editorial", name: "Published journeys", value: ed.published ?? 0, unit: "", source: "publications", measurable: "yes" },
    { group: "Editorial", name: "Published destinations", value: (ed.cities ?? 0) + (ed.countries ?? 0), unit: "", detail: `${ed.countries ?? 0} countries and ${ed.cities ?? 0} cities with a journey`, source: "publications", measurable: "yes" },
    { group: "Editorial", name: "Stories generated and approved", value: ed.drafts ?? 0, unit: "drafts", detail: `${ed.drafted_published ?? 0} of ${ed.drafted ?? 0} journeys with an AI draft were published`, source: "review log", measurable: "yes" },
    { group: "Editorial", name: "Editorial correction rate", value: ed.ever_published ? Math.round((100 * (ed.corrections ?? 0)) / ed.ever_published) / 100 : null, unit: "per item", detail: `${ed.corrections ?? 0} corrections, ${reports?.n ?? 0} reader reports`, source: "review log", measurable: "yes" },
    { group: "Editorial", name: "Time to produce a travel story", value: ed.median_s != null ? Math.round(Number(ed.median_s) / 360) / 10 : null, unit: "hours", detail: "median, from starting a journey to published", source: "review log", measurable: "yes" },
    { group: "Audience", name: "Returning readers", value: ratio(rd.returningYes, rd.returningAll), unit: "%", detail: `${rd.returningYes} of ${rd.returningAll} visits by browsers seen in the last 30 days`, source: "reader counts (30 days)", measurable: "yes" },
    { group: "Audience", name: "Travel story completion", value: ratio(rd.storyEnds, rd.storyViews), unit: "%", detail: `${rd.storyEnds} read to the end of ${rd.storyViews} journey views`, source: "reader counts (30 days)", measurable: "yes" },
    { group: "Audience", name: "Map interactions", value: rd.mapViews ? Math.round((100 * rd.mapEvents) / rd.mapViews) / 100 : null, unit: "per visit", detail: `${rd.mapEvents} map opens, moves and pin clicks`, source: "reader counts (30 days)", measurable: "yes" },
    { group: "Audience", name: "Newsletter subscriptions", value: subs?.confirmed ?? 0, unit: "", source: "newsletter", measurable: "yes" },
    { group: "Audience", name: "Destination discovery", value: rd.discovery, unit: "visits", detail: "place pages reached from another page on the site", source: "page steps (30 days)", measurable: "yes" },
    { group: "Audience", name: "Referral traffic", value: rd.referrals, unit: "visits", detail: rd.referrers || "none yet", source: "reader counts (30 days)", measurable: "yes" },
    { group: "Quality", name: "Geographic accuracy", value: ratio(m.inside, m.sampled), unit: "%", detail: `${m.inside} of ${m.sampled} sampled places are in the country of their nearest reference city`, source: "place reference", measurable: "yes" },
    { group: "Quality", name: "Historical source quality", value: null, unit: "%", detail: "Stories don't cite sources yet; place facts all carry theirs", source: "place facts; story citations", measurable: "partly" },
    { group: "Quality", name: "Media provenance coverage", value: ratio(m.provenance, m.photos), unit: "%", detail: "every photo is the member's own, from a named source; only Foursquare photos can be published", source: "photo library", measurable: "yes" },
    { group: "Quality", name: "User corrections", value: m.active ? Math.round((100 * m.edits) / m.active) / 100 : null, unit: "per member", detail: `${m.edits} place corrections by ${m.active} members; ${reports?.n ?? 0} reports on published pages`, source: "venue_edits, reader reports", measurable: "yes" },
    { group: "Quality", name: "Public privacy incidents", value: incidents?.recent ?? 0, unit: "in 30 days", detail: `${incidents?.open ?? 0} open, ${incidents?.total ?? 0} ever`, source: "incident log", measurable: "yes", target: "0" },
  ];
  const v = { at: now(), members_counted: m.counted, kpis };
  cache = { at: Date.now(), v };
  return v;
}

// ------------------------------------------------------------------------------------------------ incidents
export const incidents = () => queryRows(db(), sql`select id, at, what, affected, cause, fixed_at from privacy_incidents order by at desc limit 100`);
export async function addIncident(uid: string, b: { what?: string; affected?: number; cause?: string; at?: number }) {
  const what = String(b.what ?? "").trim().slice(0, 1000);
  if (!what) throw bad("Say what was shown, and to whom.");
  await db().execute(sql`insert into privacy_incidents(id, at, what, affected, cause, created_by)
    values (${randomBytes(9).toString("base64url")}, ${Number.isInteger(b.at) ? b.at! : now()}, ${what}, ${Number.isInteger(b.affected) ? b.affected! : null},
      ${String(b.cause ?? "").trim().slice(0, 1000) || null}, ${uid})`);
  cache = null;
  return incidents();
}
export async function fixIncident(id: string, b: { cause?: string }) {
  const r = await queryOne(db(), sql`update privacy_incidents set fixed_at = coalesce(fixed_at, ${now()}), cause = coalesce(${String(b.cause ?? "").trim() || null}, cause)
    where id = ${id} returning id`);
  if (!r) throw bad("No such incident.", 404);
  cache = null;
  return incidents();
}

// ---------------------------------------------------------------------------------------------------- audits
/** A sample to check, from the administrator's own data only: duplicates their libraries merged, and trips found. */
export async function auditSample(uid: string, kind: string) {
  if (kind === "duplicates") {
    // the audit log is server-owned, so it is read apart from the member's photos
    const done = new Set((await queryRows<{ item: string }>(db(), sql`select item from kpi_audits where kind = 'duplicates'`)).map((r) => r.item));
    const rows = await withMember(uid, (tx) => queryRows<any>(tx, sql`select source_id || '/' || remote_id item, duplicate_of dup, taken_at,
        thumb_key is not null has_thumb, source_id, remote_id from photos where duplicate_of is not null order by random() limit 200`));
    const thumb = (key: string) => `/api/v1/photo-libraries/thumb/${key.split("/")[0]}/${encodeURIComponent(key.split("/").slice(1).join("/"))}`;
    return { kind, items: rows.filter((r) => !done.has(r.item)).slice(0, 12).map((r) => ({ item: r.item, of: r.dup,
      date: new Date(r.taken_at * 1000).toISOString().slice(0, 10), thumb: r.has_thumb ? thumb(r.item) : null, other: thumb(String(r.dup)) })) };
  }
  if (kind === "trips") {
    const done = new Set((await queryRows<{ item: string }>(db(), sql`select item from kpi_audits where kind = 'trips'`)).map((r) => r.item));
    const ts = await withMember(uid, async (tx) => (await trips.cached(tx)).trips);
    return { kind, items: ts.filter((t: any) => !done.has(t.id)).sort(() => Math.random() - 0.5).slice(0, 12)
      .map((t: any) => ({ item: t.id, name: t.name, start: t.start, end: t.end, days: t.days, countries: t.countries })) };
  }
  throw bad("Audit duplicates or trips.");
}
export async function auditAnswer(uid: string, b: { kind?: string; item?: string; correct?: boolean }) {
  if (b.kind !== "duplicates" && b.kind !== "trips") throw bad("Audit duplicates or trips.");
  if (!b.item || typeof b.correct !== "boolean") throw bad("Say which item, and whether it was right.");
  await db().execute(sql`insert into kpi_audits(kind, item, correct, at, by) values (${b.kind}, ${String(b.item).slice(0, 300)}, ${b.correct}, ${now()}, ${uid})
    on conflict (kind, item) do update set correct = excluded.correct, at = excluded.at, by = excluded.by`);
  cache = null;
  return audit(b.kind);
}
