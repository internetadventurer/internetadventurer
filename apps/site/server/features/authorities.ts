/**
 * Who does what: the authorities archive from the open data release (internetadventurer/data, authorities/), one file per
 * jurisdiction from the world down to a district.
 *
 * Like the directory board in a town hall, it says which office handles each thing: who issues a driving licence, a
 * boating licence or a pilot's licence, where paragliding and diving are governed by law or by a federation, who collects
 * which tax, and how the country is divided. A place page shows the chain above it (country, region, city); the licences
 * pages compare one topic everywhere we have it. Everything is sourced and dated in the archive; nothing here is guessed.
 */
import * as od from "./opendata.js";

const TOPICS: Record<string, string[]> = {
  "Identity and civil": ["birth_records", "death_records", "marriage", "id_card", "passport", "name_change", "immigration_visas", "residency", "citizenship", "voter_registration", "census"],
  Tax: ["income_tax", "corporate_tax", "sales_tax", "vat", "property_tax", "property_appraisal", "payroll_tax", "customs", "tourist_tax", "vehicle_tax"],
  Business: ["company_registration", "business_license", "trade_name", "professional_license", "securities", "banking", "insurance", "consumer_protection", "competition",
    "data_protection", "employment", "workplace_safety", "trademarks_patents"],
  "Property and building": ["land_records", "building_permit", "zoning", "code_enforcement", "short_term_rental"],
  "Driving and transport": ["driver_license", "vehicle_registration", "traffic", "public_transit", "roads", "parking"],
  Water: ["boat_registration", "boater_license", "maritime_safety", "fishing_license", "ports"],
  Air: ["pilot_license", "aircraft_registration", "drone", "airspace", "airports"],
  "Arms and hunting": ["firearm_license", "firearm_purchase", "hunting_license"],
  Communications: ["spectrum_license", "broadcast", "amateur_radio", "telecom"],
  Utilities: ["electricity", "water", "sewer", "gas", "trash", "internet"],
  "Safety and justice": ["police", "fire", "emergency", "emergency_management", "courts", "legal_aid", "prosecution"],
  "Health and environment": ["public_health", "health_insurance", "medical_license", "food_safety", "environmental_permits", "wildlife", "parks"],
  Education: ["schools", "higher_education"],
  Activities: ["paragliding", "hang_gliding", "skydiving", "climbing", "mountaineering", "sailing", "diving", "surfing", "cycling", "hiking", "skiing", "motorsport", "shooting_sport"],
  "Open government": ["open_data", "statistics", "public_records", "ombudsman"],
};
/** The licences and permits people ask about most, in the order the licences page lists them. */
export const LICENCES = ["driver_license", "boater_license", "pilot_license", "drone", "paragliding", "hang_gliding", "skydiving", "diving", "sailing", "fishing_license",
  "hunting_license", "firearm_license", "amateur_radio", "residency", "immigration_visas", "business_license", "company_registration", "professional_license"];
const LABEL: Record<string, string> = { driver_license: "Driving licence", boater_license: "Boating licence", pilot_license: "Pilot licence", drone: "Drones",
  paragliding: "Paragliding", hang_gliding: "Hang gliding", skydiving: "Skydiving", diving: "Scuba diving", sailing: "Sailing", fishing_license: "Fishing licence",
  hunting_license: "Hunting licence", firearm_license: "Firearm licence", amateur_radio: "Amateur radio", residency: "Living there (residence)", immigration_visas: "Visas",
  business_license: "Business licence", company_registration: "Starting a company", professional_license: "Professional licences", vehicle_registration: "Registering a vehicle",
  boat_registration: "Registering a boat", aircraft_registration: "Registering an aircraft", income_tax: "Income tax", corporate_tax: "Company tax", sales_tax: "Sales tax",
  property_tax: "Property tax", tourist_tax: "Tourist tax", vat: "VAT", id_card: "ID card", passport: "Passport", public_records: "Public records" };
export const topicLabel = (t: string) => LABEL[t] ?? t.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const topicGroup = (t: string) => Object.entries(TOPICS).find(([, ts]) => ts.includes(t))?.[0] ?? "Other";

type File = { jurisdiction: any; levels?: any[]; legal_framework?: any[]; authorities?: any[]; responsibilities?: any[]; rates?: any[]; districts?: any[] };
let index: { files: File[]; byJ: Map<string, File>; byA: Map<string, any & { file: string }> } | null = null;
let indexFor = "";
function idx() {
  const r = od.release();
  if (index && indexFor === r.version) return index;
  const files = (r.authorities ?? []) as File[];
  const byJ = new Map(files.map((f) => [f.jurisdiction.id, f]));
  const byA = new Map<string, any>();
  for (const f of files) for (const a of f.authorities ?? []) byA.set(a.id, { ...a, file: f.jurisdiction.id });
  index = { files, byJ, byA }; indexFor = r.version;
  return index;
}

/** The jurisdictions that govern a place: its own (by Wikidata item or research id) and the ones above it. */
function jurisdictionsFor(place: { id: string; kind: string; cc: string | null; code: string | null }, chain: { id: string }[] = []) {
  const { files } = idx();
  const ids = new Set([place.id, ...chain.map((c) => c.id)]);
  const codes = new Set([place.code, place.kind === "country" ? place.cc : null].filter(Boolean).map((x) => String(x).toUpperCase()));
  const mine = files.filter((f) => { const j = f.jurisdiction; return (j.wikidata && ids.has(j.wikidata)) || (j.place && (codes.has(j.place) || ids.has(j.place)))
    || (j.level === "national" && place.cc && j.cc === place.cc.toUpperCase()); });
  // and their parents up to the country, so a city page shows its region and nation too
  const { byJ } = idx(), out = new Map(mine.map((f) => [f.jurisdiction.id, f]));
  for (const f of mine) { let p = f.jurisdiction.parent; for (let i = 0; p && i < 6; i++) { const up = byJ.get(p); if (!up) break; out.set(p, up); p = up.jurisdiction.parent; } }
  const order = ["international", "supranational", "national", "state", "province", "county", "metropolitan", "municipality", "district", "special_district"];
  return [...out.values()].sort((a, b) => order.indexOf(a.jurisdiction.level) - order.indexOf(b.jurisdiction.level));
}

/** Everything a place page shows under "Who does what" and "How it works". */
export function forPlace(place: { id: string; kind: string; cc: string | null; code: string | null }, chain: { id: string }[] = []) {
  const js = jurisdictionsFor(place, chain);
  if (!js.length) return null;
  const { byA, files } = idx();
  const cc = place.cc?.toUpperCase();
  // national and international associations (federations, clubs) recognised for activities here
  const assoc = files.find((f) => f.jurisdiction.id === "intl");
  const relevant = new Set(js.map((f) => f.jurisdiction.id));
  const assocAuth = (assoc?.authorities ?? []).filter((a: any) => a.jurisdiction === "intl" || relevant.has(a.jurisdiction));
  const assocIds = new Set(assocAuth.map((a: any) => a.id));
  const responsibilities = [...js.flatMap((f) => f.responsibilities ?? []), ...(assoc?.responsibilities ?? []).filter((r: any) => assocIds.has(r.authority))]
    .map((r: any) => ({ ...r, authority_name: byA.get(r.authority)?.name ?? r.authority, authority_level: byA.get(r.authority)?.level, authority_kind: byA.get(r.authority)?.kind,
      jurisdiction: byA.get(r.authority)?.jurisdiction, label: topicLabel(r.topic), group: topicGroup(r.topic) }));
  const groups = Object.keys(TOPICS).map((g) => ({ group: g, items: responsibilities.filter((r) => r.group === g) })).filter((g) => g.items.length);
  return {
    jurisdictions: js.map((f) => ({ ...f.jurisdiction, levels: f.levels ?? [], legal_framework: f.legal_framework ?? [], authorities: (f.authorities ?? []).length })),
    authorities: [...js.flatMap((f) => f.authorities ?? []), ...assocAuth.filter((a: any) => !cc || a.jurisdiction === "intl" || a.jurisdiction.startsWith(cc.toLowerCase()))],
    licences: LICENCES.map((t) => ({ topic: t, label: topicLabel(t), items: responsibilities.filter((r) => r.topic === t) })).filter((l) => l.items.length),
    groups, rates: js.flatMap((f) => (f.rates ?? []).map((r: any) => ({ ...r, authority_name: byA.get(r.authority)?.name ?? r.authority, label: topicLabel(r.topic) }))),
    districts: js.flatMap((f) => f.districts ?? []),
    // "How it works": the tiers of government and the laws that set them, top down
    structure: js.filter((f) => (f.levels ?? []).length || (f.legal_framework ?? []).length || f.jurisdiction.summary)
      .map((f) => ({ id: f.jurisdiction.id, name: f.jurisdiction.name, level: f.jurisdiction.level, summary: f.jurisdiction.summary ?? null, tiers: f.levels ?? [], laws: f.legal_framework ?? [] })),
  };
}

/** One topic everywhere the archive has it (the licences pages): who handles it in each jurisdiction, and how. */
export function byTopic(topic: string) {
  const { files, byA } = idx();
  const rows = files.flatMap((f) => (f.responsibilities ?? []).filter((r: any) => r.topic === topic).map((r: any) => {
    const a = byA.get(r.authority), j = (a ? idx().byJ.get(a.jurisdiction) : undefined)?.jurisdiction ?? f.jurisdiction;
    return { ...r, authority_name: a?.name ?? r.authority, authority_website: a?.website ?? null, authority_kind: a?.kind, jurisdiction: j.id, jurisdiction_name: j.name, level: j.level, cc: j.cc };
  }));
  const laws = files.flatMap((f) => (f.legal_framework ?? []).filter((l: any) => (l.topics ?? []).includes(topic)).map((l: any) => ({ ...l, jurisdiction: f.jurisdiction.id, jurisdiction_name: f.jurisdiction.name })));
  return { topic, label: topicLabel(topic), group: topicGroup(topic), items: rows.sort((a, b) => String(a.jurisdiction_name).localeCompare(String(b.jurisdiction_name))), laws };
}

/** Every topic with how many jurisdictions cover it, for the licences index. */
export function topics() {
  const { files } = idx();
  const count = new Map<string, Set<string>>();
  for (const f of files) for (const r of f.responsibilities ?? []) (count.get(r.topic) ?? count.set(r.topic, new Set()).get(r.topic)!).add(f.jurisdiction.id);
  return { licences: LICENCES.map((t) => ({ topic: t, label: topicLabel(t), jurisdictions: count.get(t)?.size ?? 0 })),
    groups: Object.entries(TOPICS).map(([g, ts]) => ({ group: g, topics: ts.map((t) => ({ topic: t, label: topicLabel(t), jurisdictions: count.get(t)?.size ?? 0 })).filter((t) => t.jurisdictions) })).filter((g) => g.topics.length),
    jurisdictions: files.length, authorities: [...idx().byA.keys()].length };
}
