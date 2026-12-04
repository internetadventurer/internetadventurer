/**
 * Deep discovery: an editor asks for one place to be researched now. The model searches the web for the facts this
 * place is still missing (the research queue for it) and for who handles its licences and permits, following the same
 * rules as the data repository's research prompt. Nothing it finds goes live: each value is a pending claim an editor
 * reviews (Admin › Places › Review), and accepted ones export as a run file for the data repository.
 *
 * Like a research assistant who brings back photocopies with the page numbers circled, every value must come with the
 * page it was read on. Values without a source, from a link-only publisher, in the wrong unit or for a criterion that
 * doesn't apply are dropped, and the editor sees why.
 */
import { sql } from "drizzle-orm";
import { db, queryOne } from "../db/client.js";
import * as ai from "./ai.js";
import * as od from "./opendata.js";
import { LICENCES, topicLabel } from "./authorities.js";
import { readNumber } from "./rankings.js";
import { stateGet, stateSet } from "./settings.js";

const nowS = () => Math.floor(Date.now() / 1000);
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const linkOnly = () => new Set((od.release().sources ?? []).filter((s: any) => s.mode === "link").flatMap((s: any) => s.hosts as string[]));

/** What Discover would look for at a place: its missing or weak criteria, and the licence topics with no authority yet. */
export async function gaps(placeId: string) {
  const p = await queryOne<any>(db(), sql`select id, kind, name, cc, code from places where id = ${placeId}`);
  if (!p) return null;
  const level = p.kind === "venue" ? "place" : p.kind;
  const applicable = od.release().criteria.filter((c) => od.appliesAt(c, level, p.cc));
  const have = new Set(Object.keys((await od.valuesFor([p.id], applicable, level)).get(p.id) ?? {}));
  const criteria = applicable.filter((c) => !od.fromClaims(c, level) && !have.has(c.id));
  const { forPlace } = await import("./authorities.js");
  const known = new Set((forPlace(p) ?? { licences: [] }).licences.map((l: any) => l.topic));
  const topics = level === "country" || level === "region" ? LICENCES.filter((t) => !known.has(t)) : [];
  return { place: p, level, criteria, topics };
}

function prompt(g: NonNullable<Awaited<ReturnType<typeof gaps>>>) {
  const crit = g.criteria.slice(0, 15).map((c) => `- ${c.id}: ${c.label}. ${c.description} Unit: ${c.unit}. ${c.read === "number" ? "A number." : c.read === "count" ? "A JSON list of names." : c.read === "presence" ? "A short text naming it, or starting with \"None\" if the official page says there is none." : "A short text."}${c.suggested_sources?.length ? ` Try first: ${c.suggested_sources.join("; ")}.` : ""}`).join("\n");
  const topics = g.topics.slice(0, 10).map((t) => `- ${t}: ${topicLabel(t)}`).join("\n");
  return `You are researching facts about ${g.place.name} (${g.level}${g.place.cc ? `, ${g.place.cc}` : ""}) for an open, sourced place reference.

Rules: use web search. Prefer the official body that sets or measures the value (government, statistics office, regulator). An aggregator is a fallback; say so in "note". Only give a value you read on a page, with that page's URL. If you can't find one, leave it out. Never guess. Never use numbeo.com, walkscore.com, nomads.com or google.com as a source.

Facts to find:
${crit || "(none)"}

Who handles these here (the authority's official name and website, and one sentence on what it does for this topic):
${topics || "(none)"}

Answer with only one JSON object, no prose:
{"values": {"<criterion id>": {"value": <value>, "as_of": "<date or year the value describes>", "note": "<optional>", "source": {"url": "https://...", "publisher": "<who publishes the page>"}}},
 "authorities": {"<topic>": {"name": "<authority>", "website": "https://...", "what": "<one sentence>", "source": {"url": "https://...", "title": "<page title>"}}}}`;
}

/** Run Discover for one place: an AI research pass with web search, its findings stored as pending claims for review. */
export async function run(placeId: string, by: { id: string; name?: string | null }) {
  const g = await gaps(placeId);
  if (!g) throw new Error("No such place.");
  if (!g.criteria.length && !g.topics.length) return { found: 0, dropped: [], note: "Nothing is missing for this place." };
  const last = await stateGet<Record<string, number>>("discover_runs", {});
  if (last[placeId] && nowS() - last[placeId] < 20 * 3600) throw new Error("Discover ran for this place in the last day; review what it found first.");
  const { text, cents, model } = await ai.complete(prompt(g), 4000, "Discover", { webSearches: 8 });
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  let out: any;
  try { out = JSON.parse(json); } catch { throw new Error("Discover's answer wasn't valid JSON; nothing was saved."); }
  // the model read web pages: keep only short, plain fields, whatever it sends back
  const cut = (v: unknown, n: number) => (v == null ? null : String(v).slice(0, n));
  const banned = linkOnly(), today = new Date().toISOString().slice(0, 10), dropped: string[] = [];
  let found = 0;
  for (const [cid, v] of Object.entries<any>(out.values ?? {})) {
    const c = od.criterion(cid);
    const url = String(v?.source?.url ?? "");
    const why = !c ? "not a criterion" : !g.criteria.some((x) => x.id === cid) ? "not missing here" : !/^https:\/\//.test(url) ? "no https source"
      : [...banned].some((b) => host(url) === b || host(url).endsWith(`.${b}`)) ? "a link-only source" : v?.value == null ? "no value"
      : c.read && c.read !== "presence" && readNumber(c.read, v.value) == null ? `not a ${c.read}` : null;
    if (why) { dropped.push(`${cid}: ${why}`); continue; }
    await db().execute(sql`insert into claims(place_id, property, value, unit, as_of, source_id, source_ref, retrieved_at, license, status, contributor, qualifiers)
      values (${g.place.id}, ${cid}, ${JSON.stringify(v.value)}::jsonb, ${c!.unit}, ${cut(v.as_of, 32)}, ${od.SOURCE}, ${null}, ${nowS()}, 'CC0-1.0', 'pending', ${by.id},
        ${JSON.stringify({ origin: "discover", url: url.slice(0, 500), publisher: cut(v.source.publisher, 120), status: "found", checked: today, by: `agent:discover (${model})`, note: cut(v.note, 300) })}::jsonb)`);
    found++;
  }
  for (const [topic, a] of Object.entries<any>(out.authorities ?? {})) {
    if (!g.topics.includes(topic) || !/^https:\/\//.test(String(a?.source?.url ?? "")) || !a?.name) { dropped.push(`${topic}: no official source`); continue; }
    await db().execute(sql`insert into claims(place_id, property, value, source_id, retrieved_at, license, status, contributor, qualifiers)
      values (${g.place.id}, ${`authority.${topic}`}, ${JSON.stringify({ name: cut(a.name, 120), website: /^https:\/\//.test(String(a.website ?? "")) ? cut(a.website, 300) : null, what: cut(a.what, 300) })}::jsonb, ${od.SOURCE}, ${nowS()}, 'CC0-1.0', 'pending', ${by.id},
        ${JSON.stringify({ origin: "discover", url: String(a.source.url).slice(0, 500), title: cut(a.source.title, 200), status: "found", checked: today, by: `agent:discover (${model})`, topic })}::jsonb)`);
    found++;
  }
  await stateSet("discover_runs", { ...last, [placeId]: nowS() });
  return { found, dropped, cents, model, asked: { criteria: g.criteria.length, topics: g.topics.length } };
}

/** Authority leads Discover found and an editor accepted, ready to add to the authorities archive (by hand, with the rules). */
export async function authorityLeads() {
  return (await db().execute(sql`select c.place_id, p.name place, c.property, c.value, c.qualifiers from claims c join places p on p.id = c.place_id
    where c.source_id = ${od.SOURCE} and c.property like 'authority.%' and c.status = 'live' and c.superseded_at is null order by p.name`)).rows;
}
