/**
 * The planner's ideas for a trip, and its optional AI first draft.
 *
 * Ideas: the destination's Wikivoyage listings (name, kind and coordinates as facts, linking to the guide and credited
 * CC BY-SA; descriptions are never copied, and nothing is stored but a few hours in this server's memory) and
 * community picks nearby (places at least two explorers chose as favourites, aggregated: who saved what is never shown).
 *
 * The AI draft: a first agenda drafted from the trip's own stops and dates, only when ANTHROPIC_API_KEY is set, the cost
 * mode allows paid extras, and the month's metered AI spend stays under the cap (Settings › AI). The model sees the
 * stops' names and coordinates and the dates, nothing else: no notes, no names of people, no history. Each call reserves
 * its worst case against the cap first (service_quota "ai_cents", atomically across servers) and gives back what it
 * didn't use; the draft is shown for the travellers to apply, never written on its own.
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { setting } from "../config.js";
import { db, queryOne, queryRows } from "../db/client.js";
import { USER_AGENT, key } from "../env.js";
import { effectsNow } from "./costs.js";
import { boxAround, votesIn } from "./discover.js";
import { access } from "./planner.js";

const bad = (message: string, status: 400 | 404 | 409 | 502 | 503 = 400) => new HTTPException(status, { message });
const now = () => Math.floor(Date.now() / 1000);
const month = () => new Date().toISOString().slice(0, 7);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

// ----------------------------------------------------------------------------------------------- Wikivoyage
const KINDS = ["see", "do", "eat", "drink", "sleep", "buy", "go", "listing"];
type Listing = { name: string; kind: string; lat: number | null; lng: number | null };
const memo = new Map<string, { at: number; v: Listing[] | null }>();

/** The listings in a Wikivoyage article's wikitext: each listing template's name, kind and coordinates, nothing more. */
function parseListings(text: string): Listing[] {
  const out: Listing[] = [];
  const re = /\{\{\s*(see|do|eat|drink|sleep|buy|go|listing)\s*\|([^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*)\}\}/gi;
  for (const m of text.matchAll(re)) {
    const params: Record<string, string> = {};
    for (const part of m[2].replace(/\{\{[^{}]*\}\}/g, "").split("|")) {
      const i = part.indexOf("=");
      if (i > 0) params[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
    }
    const name = (params.name ?? "").replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1").replace(/'{2,}/g, "").replace(/<[^>]*>/g, "").trim().slice(0, 120);
    if (!name) continue;
    const lat = Number(params.lat), lng = Number(params.long ?? params.lng);
    const kind = m[1].toLowerCase() === "listing" ? (KINDS.includes((params.type ?? "").toLowerCase()) ? params.type.toLowerCase() : "see") : m[1].toLowerCase();
    out.push({ name, kind, lat: params.lat && Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null, lng: params.lat && Number.isFinite(lng) && Math.abs(lng) <= 180 ? lng : null });
    if (out.length >= 80) break;
  }
  return out;
}

async function listings(page: string): Promise<Listing[] | null> {
  const hit = memo.get(page);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.v;
  let v: Listing[] | null = null;
  try {
    const u = new URL(setting("services.wikivoyage"));
    for (const [k, x] of Object.entries({ action: "parse", page, prop: "wikitext", format: "json", formatversion: "2", redirects: "1" })) u.searchParams.set(k, x);
    const r = await fetch(u, { signal: AbortSignal.timeout(8_000), headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    if (r.ok) { const j: any = await r.json(); const text = j?.parse?.wikitext; v = typeof text === "string" ? parseListings(text) : null; }
  } catch { v = null; }
  memo.set(page, { at: Date.now(), v });
  if (memo.size > 300) memo.delete(memo.keys().next().value!);
  return v;
}

export async function ideas(uid: string, id: string) {
  const t = await access(uid, id);
  const place = t.place_id ? await queryOne<any>(db(), sql`select id, name, lat, lng from places where id = ${t.place_id}`) : null;
  const items = await queryRows<any>(db(), sql`select name, lat, lng, ref from trip_items where trip_id = ${id}`);
  const voy = place ? await queryOne<{ value: string }>(db(), sql`select value from place_ids where place_id = ${place.id} and scheme = 'enwikivoyage' limit 1`) : null;
  const page = voy?.value ?? place?.name ?? t.destination ?? null;
  const onTrip = new Set(items.map((i) => i.name.toLowerCase()));
  let wikivoyage = null;
  if (page) {
    const ls = await listings(page);
    const url = `https://en.wikivoyage.org/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`;
    wikivoyage = { page, url, attribution: "Listings from Wikivoyage (CC BY-SA 4.0): names and places only; read the guide for the rest.",
      license: "https://creativecommons.org/licenses/by-sa/4.0/", found: ls != null,
      listings: (ls ?? []).filter((l) => !onTrip.has(l.name.toLowerCase())).slice(0, 40).map((l) => ({ ...l, url })) };
  }
  const c = place?.lat != null ? place : items.find((i) => i.lat != null);
  const community = c ? (await votesIn(boxAround(c.lat, c.lng, 40))).filter((v) => v.members >= 2 && !onTrip.has(v.name.toLowerCase()))
    .sort((a, b) => b.members - a.members || a.name.localeCompare(b.name)).slice(0, 12)
    .map((v) => ({ name: v.name, category: v.category, lat: v.lat, lng: v.lng, ref: `fsq:${v.id}`, explorers: v.members })) : [];
  return { wikivoyage, community, ai: await aiStatus() };
}

// --------------------------------------------------------------------------------------------- the AI guard
const KEY = () => key("ANTHROPIC_API_KEY");
const MAX_OUT = 2_000;
/** Why the AI draft can't run now (null: it can). Without a reason the button shows; with one it's hidden. */
async function aiBlocked(): Promise<string | null> {
  if (!KEY()) return "no ANTHROPIC_API_KEY";
  const cap = Number(setting("ai.monthly_usd")) || 0;
  if (cap <= 0) return "the AI monthly cap is 0";
  if (!effectsNow().paidExtras) return "cost mode is low-cost or minimal";
  if ((await spentCents()) >= Math.round(cap * 100)) return "this month's AI cap is reached";
  return null;
}
async function spentCents() {
  const r = await queryOne<any>(db(), sql`select used from service_quota where name = 'ai_cents' and period = ${month()}`);
  return Number(r?.used ?? 0);
}
async function aiStatus() {
  const why = await aiBlocked();
  return { available: !why };
}
/** Take `cents` out of this month's AI budget, atomically across servers; false when it would pass the cap. */
async function reserve(cents: number): Promise<boolean> {
  const cap = Math.round((Number(setting("ai.monthly_usd")) || 0) * 100), m = month();
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values ('ai_cents', ${m}, ${cents})
    on conflict (name, period) do update set used = service_quota.used + ${cents} where service_quota.used + ${cents} <= ${cap}
    returning used`)).rows[0] as any;
  if (!r) return false;
  if (Number(r.used) > cap) { await refund(cents); return false; }
  return true;
}
const refund = (cents: number) => db().execute(sql`update service_quota set used = greatest(0, used - ${cents}) where name = 'ai_cents' and period = ${month()}`);
const priceCents = (inTok: number, outTok: number) =>
  Math.max(1, Math.ceil(((inTok * Number(setting("ai.input_usd_per_mtok"))) + (outTok * Number(setting("ai.output_usd_per_mtok")))) / 1e6 * 100));

/** A first agenda from the trip's stops and dates, for the travellers to look at and apply. */
export async function draft(uid: string, id: string) {
  const t = await access(uid, id);
  const why = await aiBlocked();
  if (why) throw bad(`The AI draft isn't available: ${why}.`, 409);
  const stops = await queryRows<any>(db(), sql`select id, name, lat, lng from trip_items where trip_id = ${id} and kind = 'stop' and lat is not null
    order by day, position limit 80`);
  if (stops.length < 2) throw bad("Add at least two stops with a place first; the draft arranges them into days.", 409);
  const days = Array.from({ length: t.days }, (_, i) => ({ day: i + 1, date: t.start_date ? addDays(t.start_date, i) : null }));
  // only the trip's own stops (name and coordinates) and dates: never notes, people or anyone's history
  const input = { destination: t.destination ?? null, days, stops: stops.map((s, i) => ({ ref: `s${i + 1}`, name: s.name, lat: Math.round(s.lat * 1e4) / 1e4, lng: Math.round(s.lng * 1e4) / 1e4 })) };
  const prompt = `You plan trip agendas. Arrange these stops into the trip's days so each day is a sensible walking or driving route,
not too full, with a start time for each stop (HH:MM, 24-hour) and one short reason (under 15 words) for where it sits.
Use every stop at most once; leave out stops that don't fit. Answer with JSON only, exactly:
{"days":[{"day":1,"items":[{"ref":"s1","time":"09:30","why":"..."}]}]}
Trip: ${JSON.stringify(input)}`;
  const reserved = priceCents(Math.ceil(prompt.length / 3) + 50, MAX_OUT);
  if (!(await reserve(reserved))) throw bad("The AI draft isn't available: this month's AI cap is reached.", 409);
  let used = reserved, body: any;
  try {
    const r = await fetch(`${setting("services.anthropic")}/v1/messages`, { method: "POST", signal: AbortSignal.timeout(60_000),
      headers: { "x-api-key": KEY()!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: setting("ai.model"), max_tokens: MAX_OUT, messages: [{ role: "user", content: prompt }] }) });
    body = await r.json().catch(() => null);
    if (!r.ok) throw bad(`The AI service answered ${r.status}; try again later.`, 502);
    const u = body?.usage;
    if (u) used = priceCents(Number(u.input_tokens) || 0, Number(u.output_tokens) || 0);
  } catch (e) {
    await refund(reserved);   // a failed call isn't billed: the whole reservation goes back
    if (e instanceof HTTPException) throw e;
    throw bad("The AI service didn't answer; nothing was counted against the cap.", 502);
  }
  if (used < reserved) await refund(reserved - used);
  else if (used > reserved) await db().execute(sql`update service_quota set used = used + ${used - reserved} where name = 'ai_cents' and period = ${month()}`);   // metered as billed
  const text = (body?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
  let parsed: any;
  try { parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { throw bad("The AI's draft couldn't be read; try again.", 502); }
  const byRef = new Map(stops.map((s, i) => [`s${i + 1}`, s]));
  const placed = new Set<string>();
  const out = (Array.isArray(parsed?.days) ? parsed.days : []).map((d: any) => ({
    day: Math.round(Number(d?.day)),
    items: (Array.isArray(d?.items) ? d.items : []).map((x: any) => {
      const s = byRef.get(String(x?.ref));
      if (!s || placed.has(s.id)) return null;
      placed.add(s.id);
      const time = typeof x?.time === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.time) ? x.time : null;
      return { id: s.id, name: s.name, time, why: typeof x?.why === "string" ? x.why.slice(0, 160) : null };
    }).filter(Boolean),
  })).filter((d: any) => d.day >= 1 && d.day <= t.days && d.items.length);
  if (!out.length) throw bad("The AI's draft had no usable days; try again.", 502);
  return { draft: out, unplaced: stops.filter((s) => !placed.has(s.id)).map((s) => s.name), model: setting("ai.model"), cost_usd: used / 100,
    note: "A draft: nothing changes until you apply it. Each reason is the AI's, from the stops' names and places only." };
}

/** Apply a draft (or any arrangement): each listed item moves to its day and position, with its time and reason. */
export async function applyDraft(uid: string, id: string, b: { days?: { day: number; items: { id: string; time?: string | null; why?: string | null }[] }[] }) {
  const t = await access(uid, id);
  if (!Array.isArray(b.days)) throw bad("Send the days to apply.");
  const ids = new Set((await queryRows<{ id: string }>(db(), sql`select id from trip_items where trip_id = ${id}`)).map((r) => r.id));
  let n = 0;
  await db().transaction(async (tx) => {
    for (const d of b.days!) {
      const day = Math.round(Number(d?.day));
      if (!(day >= 1 && day <= t.days)) throw bad(`Day is 1 to ${t.days}.`);
      for (const [pos, x] of (d.items ?? []).entries()) {
        if (!ids.has(x?.id)) continue;
        const time = typeof x.time === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.time) ? x.time : null;
        const why = typeof x.why === "string" && x.why.trim() ? `Draft: ${x.why.trim().slice(0, 160)}` : null;
        await tx.execute(sql`update trip_items set day = ${day}, position = ${pos}, time = coalesce(${time}, time),
          note = coalesce(note, ${why}), updated_by = ${uid}, updated_at = ${now()} where id = ${x.id} and trip_id = ${id}`);
        n++;
      }
    }
    await tx.execute(sql`update planned_trips set updated_at = ${now()} where id = ${id}`);
  });
  return { applied: n };
}
