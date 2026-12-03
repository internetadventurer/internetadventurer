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
import { fetchJson } from "./reference.js";

type Point = { lat: number; lng: number };
type Answer = { id: string; label: string; group: string; status: "ok" | "none" | "error"; items: { name: string; detail?: string | null; url?: string | null }[];
  note?: string | null; source: { name: string; url: string } };
type Provider = { id: string; label: string; group: string; source: { name: string; url: string }; ask: (p: Point) => Promise<Answer["items"] | null> };

const TIMEOUT = 6_000;

/** ArcGIS feature services answer "which polygon holds this point" the same way; this asks one. */
async function arcgisAt(url: string, p: Point, fields: string) {
  const q = new URLSearchParams({ geometry: `${p.lng},${p.lat}`, geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
    outFields: fields, returnGeometry: "false", f: "json" });
  const r: any = await fetchJson(`${url}/query?${q}`, TIMEOUT);
  if (r?.error) throw new Error(r.error.message ?? "the service answered with an error");
  return (r?.features ?? []).map((f: any) => f.attributes ?? {});
}

/** Flood zones from FEMA's National Flood Hazard Layer: A and V zones are the 1-in-100-year flood area. */
const FLOOD: Record<string, string> = { A: "High risk: 1% yearly chance of flooding", AE: "High risk: 1% yearly chance of flooding, with base flood elevations",
  AH: "High risk: shallow flooding", AO: "High risk: sheet flow flooding", V: "High risk: coastal flooding with waves", VE: "High risk: coastal flooding with waves",
  X: "Moderate to low risk", D: "Possible but undetermined risk" };

/** Every provider asked for a point. Each is one public service; its endpoint is a setting so tests can stand it in. */
const PROVIDERS: Provider[] = [
  { id: "flood", label: "Flood zone", group: "Hazards", source: { name: "FEMA National Flood Hazard Layer", url: "https://msc.fema.gov/portal/home" },
    ask: async (p) => (await arcgisAt(setting("services.fema_nfhl"), p, "FLD_ZONE,ZONE_SUBTY,SFHA_TF")).slice(0, 1)
      .map((a: any) => ({ name: `Zone ${a.FLD_ZONE}`, detail: FLOOD[a.FLD_ZONE] ?? a.ZONE_SUBTY ?? null })) },
];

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
async function ourPlaces(g: NonNullable<Awaited<ReturnType<typeof geocode>>>) {
  const region = g.state?.code ? await queryOne<any>(db(), sql`select id, name, slug, kind, cc, code, parent_id from places where kind = 'region' and code = ${`US-${g.state.code}`}`) : null;
  const city = region && g.place ? await queryOne<any>(db(), sql`select id, name, slug, kind, cc, code, parent_id from places
      where kind = 'city' and parent_id = ${region.id} and lower(name) = lower(${g.place.basename}) order by population desc nulls last limit 1`) : null;
  return { region, city };
}

/** Ask every provider about the point, each limited in time; a failure is reported, never thrown. */
async function askAll(p: Point): Promise<Answer[]> {
  return Promise.all(PROVIDERS.map(async (v) => {
    const base = { id: v.id, label: v.label, group: v.group, source: v.source };
    try {
      const items = await Promise.race([v.ask(p), new Promise<never>((_, no) => setTimeout(() => no(new Error("no answer in time")), TIMEOUT))]);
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
  const [mine, answers] = await Promise.all([ourPlaces(g), askAll(g.point)]);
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
      { label: "Internet providers at this address", url: `https://broadbandmap.fcc.gov/location-summary/fixed?lat=${g.point.lat}&lon=${g.point.lng}`, source: "FCC National Broadband Map" },
      { label: "Census data for this tract", url: g.tract ? `https://censusreporter.org/profiles/14000US${g.tract.geoid}/` : null, source: "Census Reporter" },
    ].filter((l) => l.url),
  };
}
