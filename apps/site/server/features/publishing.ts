/**
 * Publishing: a member turns one of their trips into a public journey, with their own story, and an editor approves it
 * before anyone else can see it.
 *
 * Like a magazine that prints readers' travel diaries: the reader sends in the pages they choose (a frozen snapshot,
 * made when they submit), an editor reads them and says yes, asks for changes or says no, and a printed page can be
 * corrected (with a dated note) or withdrawn by its author at any time.
 *
 * What a public journey can hold is decided here, never by the page: the places the member ticks, at day or month
 * precision; never times, companions, homes, or anything inside a privacy zone. Photos only when ticked, and only the
 * member's own (their provenance is kept with each). Tables are server-owned: every call checks the owner or an editor.
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { listZones, hide } from "./points.js";
import * as ai from "./ai.js";
import * as trips from "./trips.js";

const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(9).toString("base64url");
const bad = (m: string, s: 400 | 403 | 404 | 409 | 410 | 429 = 400) => new HTTPException(s, { message: m });
const str = (v: unknown, max: number) => { const s = v == null ? "" : String(v).trim(); return s ? s.slice(0, max) : null; };

export type Options = { route: boolean; places: boolean; photos: boolean; notes: boolean; precision: "day" | "month" };
const DEFAULT_OPTIONS: Options = { route: true, places: true, photos: false, notes: false, precision: "day" };
const EDITABLE = new Set(["draft", "changes", "declined", "unpublished"]);
const STATES = { draft: "Draft", submitted: "Waiting for review", changes: "Changes requested", approved: "Published",
  declined: "Declined", unpublished: "Unpublished" } as const;

function options(o: any): Options {
  const b = (k: keyof Options) => (typeof o?.[k] === "boolean" ? o[k] : DEFAULT_OPTIONS[k]);
  return { route: b("route") as boolean, places: b("places") as boolean, photos: b("photos") as boolean, notes: b("notes") as boolean,
    precision: o?.precision === "month" ? "month" : "day" };
}

// --------------------------------------------------------------------------------------------------- editors
/** The administrator, and members the administrator named. */
export async function isEditor(uid: string): Promise<boolean> {
  const r = await queryOne<{ ok: boolean }>(db(), sql`select (u.role = 'admin' or exists(select 1 from editors e where e.user_id = u.id)) ok
    from "user" u where u.id = ${uid}`);
  return Boolean(r?.ok);
}
async function requireEditor(uid: string) { if (!(await isEditor(uid))) throw bad("Only editors can do that.", 403); }
async function requireAdmin(uid: string) {
  const r = await queryOne<{ role: string }>(db(), sql`select role from "user" where id = ${uid}`);
  if (r?.role !== "admin") throw bad("Only the administrator can name editors.", 403);
}

export async function addEditor(uid: string, who: string) {
  await requireAdmin(uid);
  const h = String(who ?? "").trim().replace(/^@/, "");
  const u = await queryOne<{ id: string; name: string }>(db(), sql`select id, name from "user" where (id = ${h} or lower(handle) = lower(${h}))
    and role in ('member', 'admin') and banned is not true limit 1`);
  if (!u) throw bad("No approved member by that name.", 404);
  await db().execute(sql`insert into editors(user_id, added_at, added_by) values (${u.id}, ${now()}, ${uid}) on conflict do nothing`);
  return editorList();
}
export async function removeEditor(uid: string, id: string) {
  await requireAdmin(uid);
  await db().execute(sql`delete from editors where user_id = ${id}`);
  return editorList();
}
const editorList = () => queryRows(db(), sql`select u.id, u.name, u.handle, u.image photo, e.added_at from editors e join "user" u on u.id = e.user_id order by u.name`);

// ---------------------------------------------------------------------------------------------- the snapshot
type Snapshot = {
  start: string; end: string; precision: "day" | "month"; km: number; countries: string[]; cities: { city: string; cc: string | null }[];
  days: { label: string; date: string | null; cities: string[]; places?: { name: string; category: string | null; city: string | null; cc: string | null; note?: string }[];
    photos?: { id: string; width?: number; height?: number }[] }[];
  route?: [number, number][]; hidden: number;
  photos: number; provenance?: { source: "foursquare"; owner: "author" };
  private?: { photos: Record<string, { src: string; thumb: string }> };
};

/** The public content of a trip under these options: what readers (and the editor) will see, nothing more. */
async function snapshot(uid: string, tripId: string, o: Options): Promise<Snapshot> {
  const zones = await listZones(uid);
  return withMember(uid, async (tx) => {
    const t = (await trips.cached(tx)).trips.find((x) => x.id === tripId);
    if (!t) throw bad("That trip isn't there any more (it may have changed after an edit). Pick it again from Trips.", 404);
    const rows = (await tx.execute(sql`select k.id, k.created_at ts, k.shout, k.raw, v.name, v.category, coalesce(v.city, v.state) city, v.cc, v.lat, v.lng,
        to_char(to_timestamp(k.created_at + coalesce(k.tz_offset, 0) * 60) at time zone 'UTC', 'YYYY-MM-DD') d
      from checkins k join venues v on v.id = k.venue_id
      where k.created_at between ${t.start_ts} and ${t.end_ts} and v.lat is not null order by k.created_at, k.id`)).rows as any[];
    const kept = hide(rows, zones);                              // nothing inside a privacy zone, ever
    const byDay = new Map<string, any[]>();
    for (const r of kept) byDay.set(r.d, [...(byDay.get(r.d) ?? []), r]);
    const priv: Record<string, { src: string; thumb: string }> = {};
    let nPhotos = 0;
    const days = [...byDay.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, rs], i) => {
      const cities = [...new Set(rs.map((r) => r.city).filter(Boolean))] as string[];
      const day: Snapshot["days"][number] = { label: `Day ${i + 1}`, date: o.precision === "day" ? d : null, cities };
      if (o.places) day.places = rs.map((r) => ({ name: r.name, category: r.category ?? null, city: r.city ?? null, cc: r.cc ?? null,
        ...(o.notes && r.shout ? { note: String(r.shout).slice(0, 500) } : {}) }));
      if (o.photos) {
        day.photos = rs.flatMap((r) => trips.photoRefs(JSON.parse(r.raw || "{}"), r.id, r.ts)).map((p) => {
          priv[p.id] = { src: p.src, thumb: p.thumb }; nPhotos++;
          return { id: p.id, width: p.width, height: p.height };
        });
      }
      return day;
    });
    const month = (d: string) => d.slice(0, 7);
    const first = kept[0]?.d ?? t.start, last = kept.at(-1)?.d ?? t.end;
    const cityKeys = new Map<string, { city: string; cc: string | null }>();
    for (const r of kept) if (r.city) cityKeys.set(`${r.city}|${r.cc}`, { city: r.city, cc: r.cc ?? null });
    return {
      start: o.precision === "day" ? first : month(first), end: o.precision === "day" ? last : month(last), precision: o.precision,
      km: Math.round(t.km ?? 0), countries: [...new Set(kept.map((r) => r.cc).filter(Boolean))] as string[], cities: [...cityKeys.values()],
      days, hidden: rows.length - kept.length,
      ...(o.route ? { route: kept.map((r) => [Math.round(r.lat * 1000) / 1000, Math.round(r.lng * 1000) / 1000] as [number, number]) } : {}),
      photos: nPhotos, ...(o.photos ? { provenance: { source: "foursquare" as const, owner: "author" as const }, private: { photos: priv } } : {}),
    };
  });
}
const publicSnapshot = (s: Snapshot | null) => { if (!s) return null; const { private: _p, ...rest } = s; return rest; };

// ------------------------------------------------------------------------------------------ the member's own
const row = (uid: string, id: string) => queryOne<any>(db(), sql`select * from publications where id = ${id} and owner_id = ${uid}`);
async function own(uid: string, id: string) { const p = await row(uid, id); if (!p) throw bad("That isn't one of your journeys.", 404); return p; }
async function log(id: string, actor: string | null, action: string, note: string | null = null) {
  await db().execute(sql`insert into publication_events(publication_id, at, actor_id, action, note) values (${id}, ${now()}, ${actor}, ${action}, ${note})`);
}
function slugOf(title: string) {
  const base = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "journey";
  return `${base}-${randomBytes(3).toString("hex")}`;
}
const view = (p: any) => ({ id: p.id, trip_id: p.trip_id, slug: p.slug, title: p.title, summary: p.summary, body: p.body,
  options: options(p.options), state: p.state, state_label: STATES[p.state as keyof typeof STATES] ?? p.state, note: p.note,
  created_at: p.created_at, updated_at: p.updated_at, submitted_at: p.submitted_at, published_at: p.published_at,
  corrected_at: p.corrected_at, correction: p.correction, editable: EDITABLE.has(p.state), has_ai: Boolean(p.ai) });

export async function mine(uid: string) {
  return (await queryRows<any>(db(), sql`select * from publications where owner_id = ${uid} order by updated_at desc`)).map(view);
}

/** Start a journey from a trip (or open the one already started from it). */
export async function create(uid: string, b: { trip_id?: string }) {
  const tripId = str(b.trip_id, 80);
  if (!tripId) throw bad("Pick a trip to publish.");
  const have = await queryOne<any>(db(), sql`select * from publications where owner_id = ${uid} and trip_id = ${tripId}`);
  if (have) return { ...view(have), existing: true };
  const t = await withMember(uid, async (tx) => (await trips.cached(tx)).trips.find((x) => x.id === tripId));
  if (!t) throw bad("That trip isn't there any more. Pick it again from Trips.", 404);
  const id = newId(), title = (t.name || `${t.countries?.join(", ") || "A trip"}, ${t.year ?? ""}`).trim().slice(0, 120);
  await db().execute(sql`insert into publications(id, owner_id, trip_id, slug, title, options, state, created_at, updated_at)
    values (${id}, ${uid}, ${tripId}, ${slugOf(title)}, ${title}, ${JSON.stringify(DEFAULT_OPTIONS)}::jsonb, 'draft', ${now()}, ${now()})`);
  return { ...view(await own(uid, id)), existing: false };
}

/** One of your journeys: its fields, the public preview (exactly what will be published), and its history. */
export async function get(uid: string, id: string) {
  const p = await own(uid, id);
  const frozen = p.state === "submitted" || p.state === "approved";
  const preview = frozen ? p.snapshot : await snapshot(uid, p.trip_id, options(p.options)).catch((e) => { if (e.status === 404) return null; throw e; });
  const events = await queryRows(db(), sql`select at, action, note from publication_events where publication_id = ${id} order by at desc, id desc limit 50`);
  return { ...view(p), preview: publicSnapshot(preview), trip_missing: !preview, ai: p.ai ?? null, events };
}

export async function edit(uid: string, id: string, b: any) {
  const p = await own(uid, id);
  if (!EDITABLE.has(p.state)) throw bad(p.state === "approved" ? "It's published: unpublish it first to change it, or ask an editor for a correction."
    : "It's waiting for review: you can change it once an editor has answered.", 409);
  const title = b.title === undefined ? p.title : str(b.title, 120);
  if (!title) throw bad("Give your journey a title.");
  const summary = b.summary === undefined ? p.summary : str(b.summary, 300);
  const body = b.body === undefined ? p.body : str(b.body, 20_000);
  const o = b.options === undefined ? options(p.options) : options({ ...options(p.options), ...b.options });
  await db().execute(sql`update publications set title = ${title}, summary = ${summary}, body = ${body}, options = ${JSON.stringify(o)}::jsonb,
    updated_at = ${now()} where id = ${id}`);
  return get(uid, id);
}

/** Send it to the editors: the public content is frozen now, exactly as previewed. */
export async function submit(uid: string, id: string) {
  const p = await own(uid, id);
  if (!EDITABLE.has(p.state)) throw bad(p.state === "approved" ? "It's already published." : "It's already waiting for review.", 409);
  const snap = await snapshot(uid, p.trip_id, options(p.options));
  if (!snap.days.length) throw bad("Nothing would be shown: every place on this trip is inside a privacy zone.", 409);
  await db().execute(sql`update publications set snapshot = ${JSON.stringify(snap)}::jsonb, state = 'submitted', submitted_at = ${now()},
    updated_at = ${now()}, note = null where id = ${id}`);
  await log(id, uid, "submit");
  return get(uid, id);
}

/** Take it down (any time); the page answers "gone" at once. */
export async function unpublish(uid: string, id: string) {
  const p = await own(uid, id);
  if (p.state !== "approved" && p.state !== "submitted") throw bad("It isn't published or waiting for review.", 409);
  await db().execute(sql`update publications set state = 'unpublished', unpublished_at = ${now()}, updated_at = ${now()} where id = ${id}`);
  await log(id, uid, "unpublish");
  return get(uid, id);
}

export async function remove(uid: string, id: string) {
  const p = await own(uid, id);
  if (p.published_at) throw bad("It has been published: unpublish it instead, so its address keeps saying it's gone.", 409);
  if (p.state === "submitted") throw bad("It's waiting for review: wait for the answer, or unpublish it.", 409);
  await db().execute(sql`delete from publications where id = ${id}`);
  return { ok: true };
}

// ------------------------------------------------------------------------------------------------ AI drafts
/**
 * A first draft of the story from the journey's public copy only (the same snapshot readers would see: no times,
 * companions, homes, privacy-zone places or raw points), plus the member's own words so far. The model is told to use
 * nothing else and to list what the member should check. It's a suggestion: nothing changes until they use it, and an
 * editor still reviews whatever is submitted.
 */
export async function suggest(uid: string, id: string) {
  const p = await own(uid, id);
  if (!EDITABLE.has(p.state)) throw bad("It's waiting for review or published: drafts are for journeys you're still writing.", 409);
  const o = options(p.options), snap = await snapshot(uid, p.trip_id, o);
  if (!snap.days.length) throw bad("Nothing to write about: every place on this trip is inside a privacy zone.", 409);
  const input = { title: p.title, dates: { start: snap.start, end: snap.end, precision: snap.precision }, km: snap.km, countries: snap.countries,
    days: snap.days.map((d) => ({ label: d.label, date: d.date, cities: d.cities,
      places: (d.places ?? []).map((x) => ({ name: x.name, category: x.category, city: x.city, ...(x.note ? { note: x.note } : {}) })) })),
    author_notes: [p.summary, p.body].filter(Boolean).join("\n\n").slice(0, 4000) || null };
  const prompt = `You help a traveller write a short travel story from their own journey. Write a warm, plain first draft, in their voice ("we", "I").
Use ONLY the facts in the journey below: its places, cities, dates, categories and the traveller's own notes. Do not add history, opening hours,
prices, distances, weather, people or any other fact that is not in it. Where a sentence would need a fact you don't have, leave it out.
Answer with JSON only, exactly: {"title":"...","summary":"one or two sentences","body":"Markdown: a short intro, then one paragraph per day under '### Day N' headings","check":["each thing the traveller should confirm or add"]}
Journey: ${JSON.stringify(input)}`;
  const r = await ai.complete(prompt, 2_500, "The story draft", { uid });
  let j: any;
  try { j = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1)); } catch { throw bad("The AI's draft couldn't be read; try again.", 409); }
  const draft = { title: str(j?.title, 120) ?? p.title, summary: str(j?.summary, 300), body: str(j?.body, 20_000),
    check: (Array.isArray(j?.check) ? j.check : []).map((x: unknown) => str(x, 200)).filter(Boolean).slice(0, 12),
    sources: ["Your journey's places, cities and dates", ...(o.notes ? ["Your notes on check-ins"] : []), ...(input.author_notes ? ["What you've written so far"] : [])],
    model: r.model, cost_usd: r.cents / 100, at: now() };
  if (!draft.body) throw bad("The AI's draft was empty; try again.", 409);
  await db().execute(sql`update publications set ai = ${JSON.stringify(draft)}::jsonb, updated_at = ${now()} where id = ${id}`);
  await log(id, uid, "ai_draft");
  return get(uid, id);
}

/** Copy the AI draft into the journey's title, summary and story (still the member's to edit before submitting). */
export async function useDraft(uid: string, id: string) {
  const p = await own(uid, id);
  if (!EDITABLE.has(p.state)) throw bad("It's waiting for review or published.", 409);
  if (!p.ai?.body) throw bad("There's no draft yet: ask for one first.", 404);
  await db().execute(sql`update publications set title = ${p.ai.title ?? p.title}, summary = ${p.ai.summary ?? p.summary}, body = ${p.ai.body},
    updated_at = ${now()} where id = ${id}`);
  await log(id, uid, "ai_used");
  return get(uid, id);
}

export const aiStatus = ai.status;

// ------------------------------------------------------------------------------------------------ editorial
const withOwner = sql`select p.*, u.name owner_name, u.handle owner_handle from publications p join "user" u on u.id = p.owner_id`;

export async function queue(uid: string) {
  await requireEditor(uid);
  const waiting = await queryRows<any>(db(), sql`${withOwner} where p.state = 'submitted' order by p.submitted_at`);
  const reports = await queryRows<any>(db(), sql`select r.id, r.at, r.text, p.id publication_id, p.title, p.slug from publication_reports r
    join publications p on p.id = r.publication_id where r.state = 'open' order by r.at`);
  const recent = await queryRows<any>(db(), sql`select e.at, e.action, e.note, p.id publication_id, p.title, p.slug, u.name actor
    from publication_events e join publications p on p.id = e.publication_id left join "user" u on u.id = e.actor_id
    where e.action in ('approve', 'changes', 'decline', 'correct', 'fixed') order by e.at desc, e.id desc limit 30`);
  const live = await queryRows<any>(db(), sql`${withOwner} where p.state = 'approved' order by p.published_at desc limit 50`);
  const admin = (await queryOne<{ role: string }>(db(), sql`select role from "user" where id = ${uid}`))?.role === "admin";
  return {
    waiting: waiting.map((p) => ({ ...view(p), author: { name: p.owner_name, handle: p.owner_handle }, preview: publicSnapshot(p.snapshot), ai: p.ai ?? null })),
    published: live.map((p) => ({ ...view(p), author: { name: p.owner_name, handle: p.owner_handle } })),
    reports, recent, editors: admin ? await editorList() : null,
  };
}

export async function decide(uid: string, id: string, b: { decision?: string; note?: string }) {
  await requireEditor(uid);
  const p = await queryOne<any>(db(), sql`select * from publications where id = ${id}`);
  if (!p) throw bad("No such journey.", 404);
  if (p.state !== "submitted") throw bad("It isn't waiting for review any more.", 409);
  const note = str(b.note, 1000);
  if (b.decision === "approve") {
    await db().execute(sql`update publications set state = 'approved', published_at = coalesce(published_at, ${now()}), unpublished_at = null,
      note = ${note}, updated_at = ${now()} where id = ${id}`);
  } else if (b.decision === "changes" || b.decision === "decline") {
    if (!note) throw bad(b.decision === "changes" ? "Say what to change." : "Say why, so the author knows.");
    await db().execute(sql`update publications set state = ${b.decision === "changes" ? "changes" : "declined"}, note = ${note}, updated_at = ${now()} where id = ${id}`);
  } else throw bad("Decide approve, changes or decline.");
  await log(id, uid, b.decision, note);
  return queue(uid);
}

/** Fix a published journey's words, with a dated note readers see. */
export async function correct(uid: string, id: string, b: { title?: string; summary?: string; body?: string; note?: string }) {
  await requireEditor(uid);
  const p = await queryOne<any>(db(), sql`select * from publications where id = ${id}`);
  if (!p) throw bad("No such journey.", 404);
  if (p.state !== "approved") throw bad("Only a published journey can be corrected.", 409);
  const note = str(b.note, 500);
  if (!note) throw bad("Say what was corrected: readers see the note.");
  const title = b.title === undefined ? p.title : str(b.title, 120);
  if (!title) throw bad("A journey needs a title.");
  const summary = b.summary === undefined ? p.summary : str(b.summary, 300), body = b.body === undefined ? p.body : str(b.body, 20_000);
  await db().execute(sql`update publications set title = ${title}, summary = ${summary}, body = ${body}, corrected_at = ${now()},
    correction = ${note}, updated_at = ${now()} where id = ${id}`);
  await log(id, uid, "correct", note);
  return queue(uid);
}

export async function closeReport(uid: string, reportId: string, b: { state?: string; note?: string }) {
  await requireEditor(uid);
  const state = b.state === "dismissed" ? "dismissed" : "fixed";
  const r = await queryOne<any>(db(), sql`update publication_reports set state = ${state}, closed_at = ${now()}, closed_by = ${uid}, note = ${str(b.note, 500)}
    where id = ${reportId} and state = 'open' returning publication_id`);
  if (!r) throw bad("That report is already closed.", 404);
  await log(r.publication_id, uid, state === "fixed" ? "fixed" : "dismissed", str(b.note, 500));
  return queue(uid);
}

// --------------------------------------------------------------------------------------------------- public
export async function publicList(limit = 20, filter: { cc?: string; city?: string } = {}) {
  const cc = filter.cc ? filter.cc.toUpperCase() : null, city = filter.city ?? null;
  const rows = await queryRows<any>(db(), sql`select p.slug, p.title, p.summary, p.published_at, p.snapshot, u.name, u.handle, u.is_public
    from publications p join "user" u on u.id = p.owner_id
    where p.state = 'approved' and u.role in ('member', 'admin') and u.banned is not true
      ${cc ? sql`and p.snapshot -> 'countries' ? ${cc}` : sql``}
      ${city ? sql`and exists (select 1 from jsonb_array_elements(p.snapshot -> 'cities') c where lower(c ->> 'city') = lower(${city})
        ${cc ? sql`and c ->> 'cc' = ${cc}` : sql``})` : sql``}
    order by p.published_at desc limit ${Math.min(Math.max(limit, 1), 50)}`);
  return rows.map((r) => ({ slug: r.slug, title: r.title, summary: r.summary, published_at: r.published_at,
    author: { name: String(r.name ?? "").split(" ")[0], handle: r.is_public ? r.handle : null },
    start: r.snapshot?.start, end: r.snapshot?.end, countries: r.snapshot?.countries ?? [], days: r.snapshot?.days?.length ?? 0 }));
}

export async function publicGet(slug: string) {
  const p = await queryOne<any>(db(), sql`select p.*, u.name, u.handle, u.is_public, u.image from publications p join "user" u on u.id = p.owner_id
    where p.slug = ${slug}`);
  if (!p || p.state === "unpublished" || p.state === "declined") {
    if (p?.published_at) throw bad("This journey was taken down by its author.", 410);
    throw bad("No such journey.", 404);
  }
  if (p.state !== "approved") throw bad("No such journey.", 404);
  return { slug: p.slug, title: p.title, summary: p.summary, body: p.body, published_at: p.published_at, corrected_at: p.corrected_at,
    correction: p.correction, author: { name: String(p.name ?? "").split(" ")[0], handle: p.is_public ? p.handle : null, photo: p.is_public ? p.image : null },
    journey: publicSnapshot(p.snapshot) };
}

/** A photo in a published journey, by its id (only photos frozen into the snapshot). */
export async function publicPhoto(slug: string, photo: string) {
  const p = await queryOne<any>(db(), sql`select snapshot from publications where slug = ${slug} and state = 'approved'`);
  return (p?.snapshot?.private?.photos?.[photo] as { src: string; thumb: string } | undefined) ?? null;
}

/** A reader reports an error on a published page; a few per address an hour. */
export async function report(slug: string, text: unknown, who: string) {
  const t = str(text, 2000);
  if (!t || t.length < 5) throw bad("Say what's wrong, in a few words.");
  const p = await queryOne<{ id: string }>(db(), sql`select id from publications where slug = ${slug} and state = 'approved'`);
  if (!p) throw bad("No such journey.", 404);
  const hour = new Date().toISOString().slice(0, 13);
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values (${`journey_report:${who}`}, ${hour}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(r.used) > 5) throw bad("Thanks, that's enough reports from here for now. Try again later.", 429);
  await db().execute(sql`insert into publication_reports(id, publication_id, at, text) values (${newId()}, ${p.id}, ${now()}, ${t})`);
  await log(p.id, null, "report");
  return { ok: true };
}

/** A random day from published journeys only (never anyone's private history), for the homepage. */
export async function randomPublishedDay() {
  const p = await queryOne<any>(db(), sql`select slug, title, snapshot from publications where state = 'approved'
    and jsonb_array_length(snapshot -> 'days') > 0 order by random() limit 1`);
  if (!p) return null;
  const days = p.snapshot.days as any[], i = Math.floor(Math.random() * days.length);
  const { photos: _ph, ...day } = days[i];
  return { slug: p.slug, title: p.title, day: i + 1, of: days.length, ...day };
}
