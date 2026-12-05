/**
 * @purpose US National Park Service data, live from its API: for every NPS unit we list as a park, its entrance fees,
 *   passes, opening hours and current alerts (closures, dangers, cautions), each a claim with the NPS as its source.
 * @why NPS publishes these and keeps them current; they are US government works (public domain), so we store them,
 *   refresh fees and hours weekly and alerts daily, and link every value to the park's own page on nps.gov. A unit is
 *   matched to our park by name and position (within 60 km); one we can't match is reported, never guessed.
 *   Needs NPS_API_KEY (free); without it nothing runs.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { env, USER_AGENT } from "../env.js";
import { km } from "../geo/taxonomy.js";
import { assertMany, putIdsMany, type Claim } from "./reference.js";

const API = "https://developer.nps.gov/api/v1";
const LICENSE = "public-domain";

async function nps<T>(path: string): Promise<T> {
  const key = env("NPS_API_KEY");
  if (!key) throw new Error("NPS_API_KEY isn't set");
  // the key goes in a header, never the URL, so it can't end up in a log or a cited link
  const r = await fetch(`${API}${path}`, { headers: { "X-Api-Key": key, "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`NPS API ${path.split("?")[0]} answered ${r.status}`);
  return r.json() as Promise<T>;
}

/** Comparable names: "Yosemite National Park" and "Yosemite" match; so do "Wrangell-St Elias" and "Wrangell–St. Elias". */
export const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/\b(national|state|park|parks|preserve|and|&|historical|historic|site|monument|memorial|recreation|area|seashore|lakeshore|of|the)\b/g, " ")
  .replace(/[^a-z0-9]+/g, " ").trim();

type Unit = { parkCode: string; fullName: string; name: string; designation: string; url: string; states: string; latitude: string; longitude: string;
  entranceFees?: { cost: string; description: string; title: string }[]; entrancePasses?: { cost: string; description: string; title: string }[];
  operatingHours?: { name: string; description: string }[] };
type Ours = { place_id: string; name: string; lat: number | null; lng: number | null };

/** Our park for an NPS unit: the same name, within 60 km (the nearest when two share a name). */
export function match(u: { fullName: string; name: string; lat: number | null; lng: number | null }, ours: Ours[]): Ours | null {
  const keys = new Set([norm(u.fullName), norm(u.name)].filter(Boolean));
  const named = ours.filter((o) => keys.has(norm(o.name)));
  const near = named.filter((o) => u.lat == null || o.lat == null || km(u.lat, u.lng!, o.lat, o.lng!) <= 60);
  return near.sort((a, b) => (u.lat == null || a.lat == null || b.lat == null ? 0 : km(u.lat, u.lng!, a.lat, a.lng!) - km(u.lat, u.lng!, b.lat, b.lng!)))[0] ?? null;
}

const money = (c: string) => (Number.isFinite(Number(c)) ? Number(c) : null);
const clean = (s: string | undefined, max = 600) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;

/** Fees, passes and hours for every NPS unit we list. Weekly. */
export async function loadUnits() {
  const { data } = await nps<{ data: Unit[] }>("/parks?limit=700");
  const ours = await queryRows<Ours>(db(), sql`select place_id, name, lat, lng from designations where kind = 'park' and cc = 'US'`);
  const claims: (Claim & { placeId: string })[] = [], ids: { placeId: string; ids: Record<string, string> }[] = [], unmatched: string[] = [];
  for (const u of data) {
    const lat = Number(u.latitude) || null, lng = Number(u.longitude) || null;
    const o = match({ fullName: u.fullName, name: u.name, lat, lng }, ours);
    if (!o) { if (/National Park/.test(u.designation)) unmatched.push(u.fullName); continue; }
    // no as-of date: these are the current values; retrieved_at says when we last saw them, and a change supersedes
    const base = { placeId: o.place_id, sourceId: "nps", sourceRef: u.url, license: LICENSE };
    ids.push({ placeId: o.place_id, ids: { nps: u.parkCode } });
    claims.push(
      { ...base, property: "nps_unit", value: { code: u.parkCode, name: u.fullName, designation: u.designation, states: u.states.split(",").filter(Boolean), url: u.url } },
      { ...base, property: "entrance_fees", value: (u.entranceFees ?? []).map((f) => ({ title: clean(f.title, 200), cost: money(f.cost), description: clean(f.description) })) },
      { ...base, property: "entrance_passes", value: (u.entrancePasses ?? []).map((f) => ({ title: clean(f.title, 200), cost: money(f.cost), description: clean(f.description) })) },
      { ...base, property: "operating_hours", value: (u.operatingHours ?? []).slice(0, 12).map((h) => ({ name: clean(h.name, 200), description: clean(h.description) })) },
    );
  }
  await putIdsMany(ids, "nps");
  await assertMany(claims);
  return { units: data.length, matched: ids.length, unmatched: unmatched.slice(0, 20), unmatched_count: unmatched.length };
}

type Alert = { parkCode: string; title: string; category: string; url: string; description: string; lastIndexedDate: string };

/** Current alerts (closures, dangers, cautions) for every unit we matched. Daily. */
export async function loadAlerts() {
  const units = await queryRows<{ place_id: string; value: string }>(db(), sql`select place_id, value from place_ids where scheme = 'nps'`);
  const byCode = new Map(units.map((u) => [u.value, u.place_id]));
  const found = new Map<string, Alert[]>();
  const codes = [...byCode.keys()];
  for (let i = 0; i < codes.length; i += 50) {
    const { data } = await nps<{ data: Alert[] }>(`/alerts?limit=500&parkCode=${codes.slice(i, i + 50).join(",")}`);
    for (const a of data) for (const code of a.parkCode.split(",")) if (byCode.has(code)) (found.get(code) ?? found.set(code, []).get(code)!).push(a);
  }
  // every matched unit gets a claim, an empty list too: "no alerts today" is a fact, and it supersedes yesterday's
  await assertMany(codes.map((code) => ({ placeId: byCode.get(code)!, property: "nps_alerts", sourceId: "nps", sourceRef: `https://www.nps.gov/${code}/planyourvisit/conditions.htm`,
    license: LICENSE, value: { items: (found.get(code) ?? []).slice(0, 10).map((a) => ({ title: clean(a.title, 200), category: a.category, description: clean(a.description, 400),
      url: a.url || null, date: a.lastIndexedDate?.slice(0, 10) ?? null })) } })));
  return { units: codes.length, with_alerts: found.size };
}
