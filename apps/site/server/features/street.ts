/**
 * The street lookup: type a US address, see who serves it and what it's like. The address is geocoded by the US Census
 * Geocoder (coordinates and every census geography: state, county, city, tract, congressional, legislative and school
 * districts), matched to our own state and city pages so their guides apply, and then each provider in PROVIDERS is
 * asked about the point, in parallel, each with its own time limit. A provider that fails says so; the rest still answer.
 *
 * Privacy: nothing is stored or logged. The address arrives in a POST body (never a URL, so it stays out of access logs),
 * the answer is sent with Cache-Control: no-store, and only the providers' public endpoints ever see the point.
 * Read by POST /api/v1/public/street (server/routes/reference.ts) and the page web/src/routes/StreetLookup.tsx.
 */
import { sql } from "drizzle-orm";
import { db, queryOne } from "../db/client.js";
import { setting } from "../config.js";
import * as guide from "./guide.js";
import { key } from "../env.js";
import { fetchJson } from "./reference.js";

type Point = { lat: number; lng: number };
type Answer = { id: string; label: string; group: string; status: "ok" | "none" | "error"; items: { name: string; detail?: string | null; url?: string | null }[];
  note?: string | null; source: { name: string; url: string } };
type Where = NonNullable<Awaited<ReturnType<typeof geocode>>>;
type Provider = { id: string; label: string; group: string; source: { name: string; url: string }; ready?: () => boolean;
  ask: (p: Point, g: Where) => Promise<Answer["items"] | null> };

const TIMEOUT = 6_000;

/** ArcGIS feature services answer "which polygon holds this point" the same way; this asks one. */
async function arcgisAt(url: string, p: Point, fields: string) {
  const q = new URLSearchParams({ geometry: `${p.lng},${p.lat}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: fields, returnGeometry: "false", f: "json" });
  const r: any = await fetchJson(`${url}/query?${q}`, TIMEOUT);
  if (r?.error) throw new Error(r.error.message ?? "the service answered with an error");
  // field names differ in case between copies of the same layer, so they're read in lower case
  return (r?.features ?? []).map((f: any) => Object.fromEntries(Object.entries(f.attributes ?? {}).map(([k, v]) => [k.toLowerCase(), v])));
}

/** Flood zones from FEMA's National Flood Hazard Layer: A and V zones are the 1-in-100-year flood area. */
const FLOOD: Record<string, string> = { A: "High risk: 1% yearly chance of flooding", AE: "High risk: 1% yearly chance of flooding, with base flood elevations",
  AH: "High risk: shallow flooding", AO: "High risk: sheet flow flooding", V: "High risk: coastal flooding with waves", VE: "High risk: coastal flooding with waves",
  X: "Moderate to low risk", D: "Possible but undetermined risk" };

/** Every provider asked for a point. Each is one public service; its endpoint is a setting so tests can stand it in. */
const PROVIDERS: Provider[] = [
  { id: "flood", label: "Flood zone", group: "Hazards", source: { name: "FEMA National Flood Hazard Layer", url: "https://msc.fema.gov/portal/home" },
    ask: async (p) => (await arcgisAt(setting("services.fema_nfhl"), p, "FLD_ZONE,ZONE_SUBTY,SFHA_TF")).slice(0, 1)
      .map((a: any) => ({ name: `Zone ${a.fld_zone}`, detail: FLOOD[a.fld_zone] ?? a.zone_subty ?? null })) },
  // HIFLD's electric and gas service territories (public domain): HIFLD Open closed in August 2025; NASA keeps a copy
  { id: "electricity", label: "Electricity", group: "Utilities", source: { name: "Electric retail service territories (HIFLD, EIA-861)", url: "https://www.eia.gov/electricity/data/eia861/" },
    ask: async (p) => (await arcgisAt(setting("services.hifld_electric"), p, "id,name,type,website,telephone")).map((a: any) => utility(a)) },
  { id: "gas", label: "Natural gas", group: "Utilities", source: { name: "Natural gas service territories (HIFLD)", url: "https://www.datarescueproject.org/hifld-data-saved/" },
    ask: async (p) => (await arcgisAt(setting("services.hifld_gas"), p, "name,type,website,telephone")).map((a: any) => utility(a)) },
  // EPA's community water system boundaries (public domain); about 40% are modelled by EPA rather than drawn by the system
  { id: "water", label: "Drinking water", group: "Utilities", source: { name: "EPA community water system service areas", url: "https://www.epa.gov/ground-water-and-drinking-water/community-water-system-service-area-boundaries" },
    ask: async (p) => (await arcgisAt(setting("services.epa_water"), p, "*")).map((a: any) => {
      const pick = (re: RegExp) => { const k = Object.keys(a).find((x) => re.test(x)); return k ? a[k] : null; };
      const id = pick(/^pws_?id$/), served = pick(/population_?served/);
      return { name: String(pick(/^pws_?name$/) ?? id ?? "Water system"), detail: [id ? `System ${id}` : null, served ? `serves about ${Number(served).toLocaleString()} people` : null].filter(Boolean).join(" · ") || null,
        url: https(pick(/^detailed_facility_report$/)) };   // EPA's own facility report for the system
    }) },
  // the police agency that reports crime here (FBI Crime Data Explorer; crime is counted per agency, never per street)
  { id: "police", label: "Police agency", group: "Safety", source: { name: "FBI Crime Data Explorer", url: "https://cde.ucr.cjis.gov/" },
    ready: () => !!key("DATA_GOV_API_KEY"), ask: async (_p, g) => policeFor(g) },
];

/** Each state's agency list, kept in memory for a day (public domain, the same for everyone). */
const agencies = new Map<string, { at: number; list: any[] }>();
async function policeFor(g: Where) {
  const st = g.state?.code;
  if (!st) return null;
  let hit = agencies.get(st);
  if (!hit || Date.now() - hit.at > 86_400_000) {
    const r: any = await fetchJson(`${setting("services.fbi_cde")}/agency/byStateAbbr/${st}?API_KEY=${key("DATA_GOV_API_KEY")}`, TIMEOUT);
    hit = { at: Date.now(), list: Array.isArray(r) ? r : Object.values(r ?? {}).flat() };
    agencies.set(st, hit);
  }
  const name = (a: any) => String(a.agency_name ?? "").toLowerCase();
  // city police where the address is in a city; the county sheriff otherwise (or as well, when the city has none)
  const city = g.place?.incorporated ? hit.list.find((a) => name(a).startsWith(g.place!.basename.toLowerCase()) && /police/.test(name(a))) : null;
  const county = g.county ? hit.list.find((a) => name(a).startsWith(g.county!.name.toLowerCase().replace(/ county$/, "")) && /sheriff/.test(name(a))) : null;
  return [city, county].filter(Boolean).map((a: any) => ({ name: a.agency_name, detail: `ORI ${a.ori}${a.agency_type_name ? ` · ${String(a.agency_type_name).toLowerCase()}` : ""} · crime is reported by agency, not by street`,
    url: "https://cde.ucr.cjis.gov/" }));
}

/** An address the layer gives, if it's https. */
const https = (v: unknown) => (typeof v === "string" && /^https:\/\/\S+$/.test(v) ? v : null);

/** One utility from a HIFLD territory: its name, what kind it is and how to reach it. */
function utility(a: any) {
  const site = a.website && a.website !== "NOT AVAILABLE" ? (String(a.website).startsWith("http") ? a.website : `https://${a.website}`) : null;
  return { name: String(a.name ?? "Unnamed utility"), detail: [a.type && a.type !== "NOT AVAILABLE" ? String(a.type).toLowerCase() : null, a.telephone && a.telephone !== "NOT AVAILABLE" ? a.telephone : null].filter(Boolean).join(" · ") || null, url: site };
}

/** Census Geocoder: one line of address to its match, coordinates and geographies. */
async function geocode(address: string) {
  const q = new URLSearchParams({ address, benchmark: "Public_AR_Current", vintage: "Current_Current", layers: "all", format: "json" });
  const r: any = await fetchJson(`${setting("services.census_geocoder")}?${q}`, 10_000);
  const m = r?.result?.addressMatches?.[0];
  if (!m) return null;
  const g = m.geographies ?? {};
  const one = (re: RegExp) => { const k = Object.keys(g).find((x) => re.test(x)); return k ? g[k]?.[0] ?? null : null; };
  const state = one(/^States$/), county = one(/^Counties$/), place = one(/^Incorporated Places$/) ?? one(/^Census Designated Places$/),
    tract = one(/^Census Tracts$/), cd = one(/Congressional Districts$/), upper = one(/State Legislative Districts - Upper$/), lower = one(/State Legislative Districts - Lower$/),
    school = one(/^Unified School Districts$/) ?? one(/^Elementary School Districts$/), sub = one(/^County Subdivisions$/);
  return {
    matched: m.matchedAddress as string, point: { lat: Number(m.coordinates.y), lng: Number(m.coordinates.x) } as Point,
    state: state ? { name: state.NAME, code: state.STUSAB ?? null, fips: state.STATE } : null,
    county: county ? { name: county.NAME, fips: county.GEOID } : null,
    place: place ? { name: place.NAME, basename: place.BASENAME ?? place.NAME, fips: place.GEOID, incorporated: !!one(/^Incorporated Places$/) } : null,
    subdivision: sub ? { name: sub.NAME } : null,
    tract: tract ? { name: tract.NAME, geoid: tract.GEOID } : null,
    districts: [cd && { kind: "Congressional district", name: cd.NAME }, upper && { kind: "State senate district", name: upper.NAME },
      lower && { kind: "State house district", name: lower.NAME }, school && { kind: "School district", name: school.NAME }].filter(Boolean) as { kind: string; name: string }[],
  };
}

/** Our own state and city pages for the census match, so the answer links to them and their guides apply. */
async function ourPlaces(g: Where) {
  const region = g.state?.code ? await queryOne<any>(db(), sql`select id, name, slug, kind, cc, code, parent_id from places where kind = 'region' and code = ${`US-${g.state.code}`}`) : null;
  const city = region && g.place ? await queryOne<any>(db(), sql`select id, name, slug, kind, cc, code, parent_id from places
      where kind = 'city' and parent_id = ${region.id} and lower(name) = lower(${g.place.basename}) order by population desc nulls last limit 1`) : null;
  return { region, city };
}

/** Ask every provider about the point, each limited in time; a failure is reported, never thrown. */
async function askAll(p: Point, g: Where): Promise<Answer[]> {
  return Promise.all(PROVIDERS.filter((v) => v.ready?.() ?? true).map(async (v) => {
    const base = { id: v.id, label: v.label, group: v.group, source: v.source };
    try {
      const items = await Promise.race([v.ask(p, g), new Promise<never>((_, no) => setTimeout(() => no(new Error("no answer in time")), TIMEOUT))]);
      return { ...base, status: items?.length ? "ok" : "none", items: items ?? [] } as Answer;
    } catch (e) {
      return { ...base, status: "error", items: [], note: `${v.source.name} didn't answer (${(e as Error).message}). Try again shortly.` } as Answer;
    }
  }));
}

/** The whole answer for one address, or null when the Census Geocoder can't match it. */
export async function lookup(address: string) {
  const g = await geocode(address);
  if (!g) return null;
  const [mine, answers] = await Promise.all([ourPlaces(g), askAll(g.point, g)]);
  // the guide of the nearest place we have (city, else state): trash, power, water, police… from the authorities archive
  const at = mine.city ?? mine.region;
  const local = at ? guide.forPlace({ place: at, chain: [mine.region, mine.city].filter(Boolean) }) : null;
  const home = local?.sections.find((s: any) => s.id === "home") ?? null;
  const safety = local?.sections.find((s: any) => s.id === "safety") ?? null;
  return {
    address: g.matched, point: { lat: Math.round(g.point.lat * 1e5) / 1e5, lng: Math.round(g.point.lng * 1e5) / 1e5 },
    where: { state: g.state, county: g.county, place: g.place, subdivision: g.subdivision, tract: g.tract },
    districts: g.districts,
    pages: { state: mine.region ? { name: mine.region.name, slug: mine.region.slug } : null, city: mine.city ? { name: mine.city.name, slug: mine.city.slug } : null },
    services: home?.items ?? [], safety: safety?.items ?? [],
    answers,
    links: [
      { label: "Internet providers here: the FCC map opens at this spot, then pick your building", url: `https://broadbandmap.fcc.gov/location-summary/fixed?lat=${g.point.lat}&lon=${g.point.lng}`, source: "FCC National Broadband Map" },
      { label: "Census data for this tract", url: g.tract ? `https://censusreporter.org/profiles/14000US${g.tract.geoid}/` : null, source: "Census Reporter" },
    ].filter((l) => l.url),
  };
}
