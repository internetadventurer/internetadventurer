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
import { USER_AGENT } from "../env.js";
import * as ai from "./ai.js";
import { boxAround, votesIn } from "./discover.js";
import { access } from "./planner.js";

const bad = (message: string, status: 400 | 404 | 409 | 502 | 503 = 400) => new HTTPException(status, { message });
const now = () => Math.floor(Date.now() / 1000);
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

// --------------------------------------------------------------------------------------------- the AI draft
const MAX_OUT = 2_000;
const aiStatus = ai.status;

/** A first agenda from the trip's stops and dates, for the travellers to look at and apply. */
/** The agenda prompt. Pure, so the evals (tests/ai-evals) grade exactly what members get. */
export function agendaPrompt(input: { destination: string | null; days: { day: number; date: string | null }[]; stops: { ref: string; name: string; lat: number; lng: number }[] }) {
  return `You plan trip agendas. Arrange these stops into the trip's days so each day is a sensible walking or driving route,
not too full, with a start time for each stop (HH:MM, 24-hour) and one short reason (under 15 words) for where it sits.
Use every stop at most once; leave out stops that don't fit. Answer with JSON only, exactly:
{"days":[{"day":1,"items":[{"ref":"s1","time":"09:30","why":"..."}]}]}
Trip: ${JSON.stringify(input)}`;
}

/** Read the model's agenda, trusting nothing: only known stops, each once, real days, real times, short reasons. Null
 * when it isn't JSON at all. Stops are referred to as s1, s2… in the order given. */
export function readAgenda(text: string, stops: { id: string; name: string }[], tripDays: number) {
  let parsed: any;
  try { parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { return null; }
  const byRef = new Map(stops.map((s, i) => [`s${i + 1}`, s]));
  const placed = new Set<string>();
  type Item = { id: string; name: string; time: string | null; why: string | null };
  const days: { day: number; items: Item[] }[] = (Array.isArray(parsed?.days) ? parsed.days : []).map((d: any) => ({
    day: Math.round(Number(d?.day)),
    items: (Array.isArray(d?.items) ? d.items : []).map((x: any) => {
      const s = byRef.get(String(x?.ref));
      if (!s || placed.has(s.id)) return null;
      placed.add(s.id);
      const time = typeof x?.time === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(x.time) ? x.time : null;
      return { id: s.id, name: s.name, time, why: typeof x?.why === "string" ? x.why.slice(0, 160) : null };
    }).filter(Boolean) as Item[],
  })).filter((d: any) => d.day >= 1 && d.day <= tripDays && d.items.length);
  return { days, placed };
}

export async function draft(uid: string, id: string) {
  const t = await access(uid, id);
  const why = await ai.blocked();
  if (why) throw bad(`The AI draft isn't available: ${why}.`, 409);
  const stops = await queryRows<any>(db(), sql`select id, name, lat, lng from trip_items where trip_id = ${id} and kind = 'stop' and lat is not null
    order by day, position limit 80`);
  if (stops.length < 2) throw bad("Add at least two stops with a place first; the draft arranges them into days.", 409);
  const days = Array.from({ length: t.days }, (_, i) => ({ day: i + 1, date: t.start_date ? addDays(t.start_date, i) : null }));
  // only the trip's own stops (name and coordinates) and dates: never notes, people or anyone's history
  const input = { destination: t.destination ?? null, days, stops: stops.map((s, i) => ({ ref: `s${i + 1}`, name: s.name, lat: Math.round(s.lat * 1e4) / 1e4, lng: Math.round(s.lng * 1e4) / 1e4 })) };
  const { text, cents: used, model } = await ai.complete(agendaPrompt(input), MAX_OUT, undefined, { uid });
  const read = readAgenda(text, stops, t.days);
  if (!read) throw bad("The AI's draft couldn't be read; try again.", 502);
  const { days: out, placed } = read;
  if (!out.length) throw bad("The AI's draft had no usable days; try again.", 502);
  return { draft: out, unplaced: stops.filter((s) => !placed.has(s.id)).map((s) => s.name), model, cost_usd: used / 100,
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
