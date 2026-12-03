/**
 * Contributing: members say what they know (a lawyer, an accountant, a utility worker, a local), and suggest "who does
 * what" for a place's guide, always with the official page that shows it. An editor reviews each suggestion (claims,
 * status pending), and accepted ones export for the open data repository (internetadventurer/data) to add as authorities.
 * Expertise is self-declared, shown to reviewers only, and counted publicly with a floor of 5.
 * Served by server/routes/reference.ts; the pages are Contribute and Solutions in web/src/routes/Open.tsx.
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { SECTIONS } from "./guide.js";

/** The kinds of expert we ask for, and the guide sections each one knows best. */
const ROLES: { id: string; label: string; sections: string[]; asks: string }[] = [
  { id: "lawyer", label: "Lawyer or paralegal", sections: ["arrive", "property", "business", "safety"], asks: "Residency rules, tenant and landlord rules, courts and legal aid, licences and permits." },
  { id: "accountant", label: "Accountant or tax preparer", sections: ["money", "business"], asks: "Tax rates, who collects each tax, filing deadlines and business registration." },
  { id: "real_estate", label: "Real estate or property", sections: ["property", "home"], asks: "Land records, appraisal, property tax, permits, zoning and short-term rental rules." },
  { id: "utilities", label: "Utilities or telecom", sections: ["home"], asks: "Who supplies power, gas, water and internet, how to start service and what it costs." },
  { id: "public_service", label: "Public servant", sections: ["records", "safety", "arrive"], asks: "Which office handles what, how to reach it, and where its records and data are." },
  { id: "emergency", label: "Police, fire or emergency services", sections: ["safety"], asks: "Who responds where, alert systems and how to prepare." },
  { id: "education", label: "Teacher or school staff", sections: ["family"], asks: "School districts, enrollment and records." },
  { id: "health", label: "Health professional", sections: ["family"], asks: "Public health offices, insurance programs and records." },
  { id: "transport", label: "Transport or outdoors", sections: ["around", "outdoors"], asks: "Transit, roads, parking, boats, fishing, hunting and parks." },
  { id: "local", label: "Local who knows the place", sections: SECTIONS.map((s) => s.id), asks: "Trash days, who to call, and anything a newcomer should know." },
  { id: "translator", label: "Translator", sections: [], asks: "Translating the site and the guides into your language." },
];
const ROLE_IDS = new Set(ROLES.map((r) => r.id));
const TOPICS = new Set(SECTIONS.flatMap((s) => s.topics));
const bad = (message: string) => new HTTPException(400, { message });
const https = (v: unknown) => (typeof v === "string" && /^https:\/\/\S+$/.test(v.trim()) ? v.trim() : null);
const text = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** A member's expertise, or null. */
export async function get(uid: string) {
  const r = await queryOne<any>(db(), sql`select roles, regions, note, link, updated_at from expertise where user_id = ${uid}`);
  return r ? { roles: r.roles, regions: r.regions, note: r.note, link: r.link, updated_at: r.updated_at } : null;
}

/** Set (or, with no roles, clear) a member's expertise. */
export async function set(uid: string, b: any) {
  const roles = [...new Set((Array.isArray(b?.roles) ? b.roles : []).map(String))].filter((r) => ROLE_IDS.has(r as string)) as string[];
  if (!roles.length) { await db().execute(sql`delete from expertise where user_id = ${uid}`); return null; }
  const regions = (Array.isArray(b?.regions) ? b.regions : []).map((r: unknown) => text(r, 80)).filter(Boolean).slice(0, 10);
  const link = b?.link ? https(b.link) : null;
  if (b?.link && !link) throw bad("A profile link must be an https:// address.");
  const note = text(b?.note, 300) || null;
  await db().execute(sql`insert into expertise(user_id, roles, regions, note, link, updated_at)
    values (${uid}, ${sql.param(roles)}::text[], ${sql.param(regions)}::text[], ${note}, ${link}, ${Math.floor(Date.now() / 1000)})
    on conflict (user_id) do update set roles = excluded.roles, regions = excluded.regions, note = excluded.note, link = excluded.link, updated_at = excluded.updated_at`);
  return get(uid);
}

/** How many members know each thing: under 5 shows as "fewer than 5", so nobody is identifiable. */
export async function summary() {
  const rows = await queryRows<{ role: string; n: number }>(db(), sql`select unnest(roles) role, count(*)::int n from expertise group by 1`);
  const n = new Map(rows.map((r) => [r.role, r.n]));
  const pending = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where property = 'guide' and status = 'pending'`);
  const accepted = await queryOne<{ n: number }>(db(), sql`select count(*)::int n from claims where property = 'guide' and status = 'live'`);
  return {
    roles: ROLES.map((r) => ({ ...r, sections: r.sections.map((id) => ({ id, title: SECTIONS.find((s) => s.id === id)?.title ?? id })),
      members: (n.get(r.id) ?? 0) >= 5 ? String(n.get(r.id)) : "fewer than 5" })),
    sections: SECTIONS.map((s) => ({ id: s.id, title: s.title, topics: s.topics })),
    suggestions: { pending: pending?.n ?? 0, accepted: accepted?.n ?? 0 },
  };
}

/** Suggest who handles a topic for a place, with the official page that shows it; an editor reviews it. */
export async function suggest(uid: string, placeId: string, b: any) {
  const topic = text(b?.topic, 40);
  if (!TOPICS.has(topic)) throw bad("Pick a topic from the guide.");
  const name = text(b?.authority, 160), what = text(b?.what, 500), source = https(b?.source_url);
  if (name.length < 2) throw bad("Name the office, company or agency.");
  if (!source) throw bad("Add the official https:// page that shows this. We can't accept it without a source.");
  const website = b?.website ? https(b.website) : null;
  if (b?.website && !website) throw bad("The website must be an https:// address.");
  const phone = text(b?.phone, 40) || null;
  if (!(await queryOne(db(), sql`select 1 from places where id = ${placeId}`))) throw new HTTPException(404, { message: "No such place." });
  const mine = await get(uid);
  const value = { topic, authority: { name, website, phone }, what: what || null };
  await db().execute(sql`insert into claims(place_id, property, value, source_id, source_ref, retrieved_at, license, status, contributor, qualifiers)
    values (${placeId}, 'guide', ${JSON.stringify(value)}::jsonb, 'community', ${uid}, ${Math.floor(Date.now() / 1000)}, 'CC0-1.0', 'pending', ${uid},
      ${JSON.stringify({ reference_url: source, url: source, status: "found", checked: new Date().toISOString().slice(0, 10), expertise: mine?.roles ?? [] })}::jsonb)`);
  return { pending: true, note: "Thanks! An editor opens the source, then it joins the guide and the open data (CC0)." };
}

/** Accepted guide suggestions, in a shape the data repository turns into authority entries (CONTRIBUTING.md, "From the site"). */
export async function exportGuide(since = 0) {
  const rows = await queryRows<any>(db(), sql`select c.place_id, p.name place, p.kind, p.cc, p.slug, c.value, c.qualifiers, c.retrieved_at, u.handle
    from claims c join places p on p.id = c.place_id left join "user" u on u.id = c.contributor
    where c.property = 'guide' and c.status = 'live' and c.superseded_at is null and c.retrieved_at >= ${since} order by p.name, c.id`);
  const date = new Date().toISOString().slice(0, 10);
  return { format: "ia-guide-contributions/1", date, notes: "Who-does-what suggestions an editor checked against their source. Add each as an authority and responsibility; the source becomes the value's source.",
    items: rows.map((r) => ({ place: { id: r.place_id, name: r.place, kind: r.kind, cc: r.cc, slug: r.slug }, ...r.value,
      source: { url: r.qualifiers?.url, status: r.qualifiers?.status === "read" ? "read" : "found", checked: r.qualifiers?.checked },
      contributed_by: r.handle ? `@${r.handle}` : null, expertise: r.qualifiers?.expertise ?? [] })) };
}
