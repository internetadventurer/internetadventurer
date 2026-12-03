/**
 * "Working with this place": a guide for anyone living, moving or doing business somewhere. It puts the open data
 * repository's authorities (who handles what, with contacts and sources) in the order people need them, adds the key
 * facts and ranks we hold for the place, and names what's still missing so contributors can fill it.
 * Read by GET /api/v1/public/place/:slug/guide (server/routes/reference.ts) and the page web/src/routes/PlaceGuide.tsx.
 */
import * as authoritiesFor from "./authorities.js";

/** The sections of the guide, in the order a newcomer needs them, and the archive topics each one gathers. */
export const SECTIONS: { id: string; title: string; lead: string; topics: string[] }[] = [
  { id: "arrive", title: "Moving here", lead: "Becoming a resident: your licence, your car, your vote.",
    topics: ["residency", "driver_license", "vehicle_registration", "voter_registration", "id_card", "immigration_visas"] },
  { id: "home", title: "Home and utilities", lead: "Who supplies power, gas and water, who takes the trash, and who connects you.",
    topics: ["electricity", "gas", "water", "sewer", "trash", "internet", "telecom"] },
  { id: "property", title: "Property and building", lead: "Buying, building and renting out.",
    topics: ["land_records", "property_appraisal", "property_tax", "building_permit", "zoning", "code_enforcement", "short_term_rental"] },
  { id: "money", title: "Taxes", lead: "What you pay, and to whom.",
    topics: ["income_tax", "sales_tax", "vat", "corporate_tax", "payroll_tax", "vehicle_tax", "tourist_tax", "customs"] },
  { id: "business", title: "Work and business", lead: "Starting a company, getting licensed, hiring.",
    topics: ["company_registration", "business_license", "trade_name", "professional_license", "employment", "workplace_safety", "consumer_protection", "data_protection"] },
  { id: "safety", title: "Safety and emergencies", lead: "Who keeps it safe, and how to hear about emergencies.",
    topics: ["police", "fire", "emergency", "emergency_management", "courts", "legal_aid"] },
  { id: "around", title: "Getting around", lead: "Roads, transit and parking.", topics: ["public_transit", "roads", "parking", "traffic", "airports", "ports"] },
  { id: "outdoors", title: "Outdoors", lead: "Boats, fishing, hunting, parks and flying.",
    topics: ["boat_registration", "boater_license", "fishing_license", "hunting_license", "parks", "drone", "pilot_license"] },
  { id: "family", title: "Family and health", lead: "Schools, records and health.",
    topics: ["schools", "higher_education", "birth_records", "marriage", "public_health", "health_insurance"] },
  { id: "records", title: "Open government", lead: "Records, data and complaints.", topics: ["public_records", "open_data", "statistics", "ombudsman"] },
];

/** Topics every guide should answer for this kind of place: a missing one is a gap shown to contributors. */
const EXPECTED: Record<string, string[]> = {
  country: ["immigration_visas", "income_tax", "company_registration", "driver_license", "passport", "customs"],
  region: ["driver_license", "vehicle_registration", "income_tax", "sales_tax", "company_registration", "professional_license", "electricity", "fishing_license", "hunting_license", "boat_registration"],
  city: ["electricity", "water", "sewer", "trash", "internet", "police", "fire", "emergency_management", "building_permit", "zoning", "business_license", "property_tax", "public_transit"],
};

const levelOf = (kind: string) => (kind === "country" ? "country" : kind === "region" || kind === "state" ? "region" : "city");

/** The guide for one place page (the shape ref.page returns), with the canonical record's key facts. */
export function forPlace(pg: { place: any; chain: any[] }, extras: { canonical?: any; ranks?: any[] } = {}) {
  const a = authoritiesFor.forPlace(pg.place, pg.chain);
  const items: any[] = a ? a.groups.flatMap((g: any) => g.items) : [];
  const byId = new Map((a?.authorities ?? []).map((x: any) => [x.id, x]));
  // the nearest jurisdiction wins when several levels handle the same topic: a city's trash before the state's
  const depth = new Map((a?.jurisdictions ?? []).map((j: any, i: number) => [j.id, i]));
  const card = (r: any) => {
    const who: any = byId.get(r.authority) ?? {};
    return { topic: r.topic, label: r.label, what: r.what ?? null, url: r.url ?? who.website ?? null, fees: r.fees ?? null,
      authority: { id: r.authority, name: r.authority_name, level: r.authority_level ?? who.level ?? null, kind: r.authority_kind ?? who.kind ?? null,
        website: who.website ?? null, contact: who.contact ?? null, digital: who.digital ?? [] },
      jurisdiction: r.jurisdiction ?? null, sources: r.sources ?? [], checked: r.checked ?? null };
  };
  const sections = SECTIONS.map((s) => {
    const cards = items.filter((r) => s.topics.includes(r.topic))
      .sort((x, y) => s.topics.indexOf(x.topic) - s.topics.indexOf(y.topic) || (depth.get(y.jurisdiction) ?? 0) - (depth.get(x.jurisdiction) ?? 0))
      .map(card);
    return { id: s.id, title: s.title, lead: s.lead, items: cards };
  }).filter((s) => s.items.length);
  const covered = new Set(items.map((r) => r.topic));
  const level = levelOf(pg.place.kind);
  const gaps = (EXPECTED[level] ?? []).filter((t) => !covered.has(t)).map((t) => ({ topic: t, label: authoritiesFor.topicLabel(t) }));
  // the handful of facts a newcomer asks first, from the canonical record when the place has one
  const want = ["population", "density_per_km2", "median_age", "languages", "capital", "official_name", "gdp_per_capita", "life_expectancy"];
  const facts = (extras.canonical?.themes ?? []).flatMap((t: any) => t.items ?? []).filter((f: any) => want.includes(f.prop))
    .sort((x: any, y: any) => want.indexOf(x.prop) - want.indexOf(y.prop))
    .map((f: any) => ({ prop: f.prop, label: f.label, value: f.value, unit: f.unit ?? null, as_of: f.as_of ?? null, source: f.source ?? null, url: f.url ?? null }));
  const contacts = [...new Map(sections.flatMap((s) => s.items).map((c) => [c.authority.id, c.authority])).values()]
    .filter((x: any) => x.contact || x.website).slice(0, 40);
  return {
    place: { id: pg.place.id, name: pg.place.name, kind: pg.place.kind, cc: pg.place.cc ?? null },
    level, summary: { authorities: (a?.authorities ?? []).length, topics: covered.size, sections: sections.length, gaps: gaps.length },
    facts, ranks: (extras.ranks ?? []).slice(0, 6), sections, contacts, gaps,
    structure: a?.structure ?? [],
    // every topic a contributor can add here, gaps first
    topics: [...gaps.map((g) => g.topic), ...SECTIONS.flatMap((s) => s.topics).filter((t) => !gaps.some((g) => g.topic === t))].map((t) => ({ id: t, label: authoritiesFor.topicLabel(t) })),
    // US places can look up any street; elsewhere the lookup isn't available yet
    street_lookup: String(pg.place.cc ?? "").toLowerCase() === "us",   // country codes are stored upper case in production
  };
}
