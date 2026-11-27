/**
 * Best places to move to, from where you are: the "fresh start" ranking of countries, adjusted for you.
 *
 * Like a removals company's first visit, it starts from what everyone would want (the profile's ranking) and then asks
 * what's different about your move: can your passport get you in (the Passport Index data), will prices be lower or
 * higher than at home (the World Bank's price level), do people speak your language (the final World Factbook), how
 * far is it and how many hours' time difference, and, if you're signed in, how much it resembles the countries you've
 * spent most time in. Each part is shown with its source, and the weights are yours to change.
 */
import { sql } from "drizzle-orm";
import { db, queryRows } from "../db/client.js";
import { userCountries } from "../db/schema.js";
import * as od from "./opendata.js";
import { rank } from "./rankings.js";

export const FACTORS = {
  fresh: { label: "A fresh start (the profile's ranking)", weight: 4 },
  visa: { label: "Getting in with your passport", weight: 4 },
  cost: { label: "Prices compared with home", weight: 3 },
  language: { label: "A language you share", weight: 2 },
  distance: { label: "Close to home", weight: 1 },
  time: { label: "Few hours' time difference", weight: 1 },
  similar: { label: "Like the countries you've spent most time in", weight: 2 },
} as const;
type Factor = keyof typeof FACTORS;

const VISA: Record<string, number> = { "visa free": 1, "visa on arrival": 0.85, eta: 0.8, "e-visa": 0.6, "visa required": 0.25, "no admission": 0 };
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(x)));
};
/** The language names in a Factbook "Languages" text ("Spanish (official) 74.3%, Catalan 19.2%…"): the first few, lower case. */
export function languages(text: unknown): string[] {
  if (typeof text !== "string") return [];
  return [...new Set(text.replace(/\([^)]*\)/g, " ").split(/[,;]| and /).map((s) => s.replace(/[\d.%]+/g, " ").replace(/\b(official|other|note|unspecified|regional|widely spoken|spoken)\b.*$/i, "").trim().toLowerCase())
    .filter((s) => /^[a-z' -]{3,30}$/.test(s)))].slice(0, 4);
}

export type MoveOpts = { passports: string[]; home: string; profile?: string; weights?: Partial<Record<Factor, number>>; userId?: string | null; includeClosed?: boolean };

export async function suggest(o: MoveOpts) {
  const home = o.home.toUpperCase(), passports = o.passports.map((p) => p.toUpperCase()).filter((p) => /^[A-Z]{2}$/.test(p));
  if (!passports.length) throw new Error("Choose at least one passport.");
  const base = await rank({ profile: o.profile ?? "start-fresh", level: "country" });
  const rel = od.release().relations.find((r: any) => r.id === "visa");
  const homeRow = await queryRows<any>(db(), sql`select id, name, cc, lat, lng from places where kind = 'country' and cc = ${home} limit 1`);
  const h = homeRow[0];
  if (!h) throw new Error(`We don't have ${home} in the place reference yet.`);
  const ids = base.places.map((p) => p.id);
  const lang = new Map((await queryRows<{ place_id: string; value: any }>(db(), sql`select distinct on (place_id) place_id, value from claims
    where property = 'languages' and superseded_at is null and status = 'live' and place_id = any(${sql.param([...ids, h.id])}) order by place_id, retrieved_at desc`)).map((r) => [r.place_id, languages(r.value)]));
  const price = new Map((await queryRows<{ place_id: string; value: any }>(db(), sql`select distinct on (place_id) place_id, value from claims
    where property = 'price_level' and superseded_at is null and status = 'live' and place_id = any(${sql.param([...ids, h.id])}) order by place_id, retrieved_at desc`)).map((r) => [r.place_id, Number(r.value)]));
  // the countries you've spent most time in (by check-ins), for "like the places you love"
  const loved = o.userId ? (await queryRows<{ cc: string; checkins: number }>(db(), sql`select ${userCountries.cc} cc, ${userCountries.checkins} checkins from ${userCountries}
    where ${userCountries.userId} = ${o.userId} and ${userCountries.cc} <> ${home} order by ${userCountries.checkins} desc nulls last limit 5`)) : [];
  const lovedIds = new Set(base.places.filter((p) => loved.some((l) => l.cc === p.cc)).map((p) => p.id));
  const profileOf = (id: string) => new Map((base.places.find((p) => p.id === id)?.parts ?? []).filter((x) => x.normalised != null).map((x) => [x.criterion, x.normalised!]));
  const centroid = new Map<string, number>();
  if (lovedIds.size) {
    const sums = new Map<string, number[]>();
    for (const id of lovedIds) for (const [k, v] of profileOf(id)) (sums.get(k) ?? sums.set(k, []).get(k)!).push(v);
    for (const [k, vs] of sums) centroid.set(k, vs.reduce((a, b) => a + b, 0) / vs.length);
  }
  const weights = Object.fromEntries((Object.keys(FACTORS) as Factor[]).map((f) => [f, o.weights?.[f] ?? FACTORS[f].weight])) as Record<Factor, number>;
  if (!lovedIds.size) weights.similar = 0;
  const homeLangs = lang.get(h.id) ?? [], homePrice = price.get(h.id);
  const rows = base.places.filter((p) => p.cc && p.cc !== home).map((p) => {
    const parts: Partial<Record<Factor, { score: number | null; detail: string }>> = {};
    parts.fresh = { score: p.score != null ? p.score / 100 : null, detail: p.rank ? `#${p.rank} for ${base.profile.label.toLowerCase()}` : "Not enough data to rank" };
    const own = passports.includes(p.cc!);
    const req = own ? { requirement: "citizen" } : passports.map((pp) => rel?.values?.[pp]?.[p.cc!]).filter(Boolean)
      .sort((a: any, b: any) => (VISA[b.requirement] ?? 0) - (VISA[a.requirement] ?? 0) || (b.days ?? 0) - (a.days ?? 0))[0];
    parts.visa = own ? { score: 1, detail: "Your own country's passport" } : req
      ? { score: (VISA[req.requirement] ?? 0) * (req.requirement === "visa free" && req.days && req.days < 90 ? 0.9 : 1), detail: `${req.requirement[0].toUpperCase()}${req.requirement.slice(1)}${req.days ? ` for ${req.days} days` : ""} to visit; living there takes a residence permit` }
      : { score: null, detail: "Not in the visa data" };
    const nomad = p.values.digital_nomad_visa?.value;
    if (nomad && parts.visa.score != null) parts.visa.detail += `. Remote-work visa: ${nomad}`;
    const pr = price.get(p.id);
    parts.cost = pr && homePrice ? { score: Math.max(0, Math.min(1, (1.5 - pr / homePrice) / 1)), detail: `Prices about ${Math.round((pr / homePrice) * 100)}% of ${h.name}'s` } : { score: null, detail: "No price level for one of the two" };
    const shared = (lang.get(p.id) ?? []).filter((l) => homeLangs.includes(l));
    parts.language = (lang.get(p.id) ?? []).length && homeLangs.length ? { score: shared.length ? 1 : 0, detail: shared.length ? `Speaks ${shared.join(", ")}` : `Main languages: ${(lang.get(p.id) ?? []).join(", ")}` } : { score: null, detail: "No language list" };
    if (p.lat != null && p.lng != null && h.lat != null && h.lng != null) {
      const d = km(h, p as any), hours = Math.min(12, Math.abs((((p.lng! - h.lng) + 540) % 360) - 180) / 15);
      parts.distance = { score: 1 - Math.min(d, 15_000) / 15_000, detail: `About ${Math.round(d / 100) * 100} km away` };
      parts.time = { score: 1 - hours / 12, detail: `About ${Math.round(hours)} hours' time difference (from longitude)` };
    }
    if (centroid.size) {
      const me = profileOf(p.id), keys = [...centroid.keys()].filter((k) => me.has(k));
      parts.similar = keys.length >= 3 ? { score: 1 - keys.reduce((s, k) => s + Math.abs(centroid.get(k)! - me.get(k)!), 0) / keys.length, detail: lovedIds.has(p.id) ? "One of your most-visited countries" : `Compared on ${keys.length} criteria with your most-visited countries` } : { score: null, detail: "Too little data to compare" };
    }
    const known = (Object.keys(parts) as Factor[]).filter((f) => parts[f]!.score != null && weights[f] > 0);
    const wsum = known.reduce((s, f) => s + weights[f], 0), all = (Object.keys(FACTORS) as Factor[]).filter((f) => weights[f] > 0).reduce((s, f) => s + weights[f], 0);
    const total = wsum ? Math.round((known.reduce((s, f) => s + weights[f] * parts[f]!.score!, 0) / wsum) * 1000) / 10 : null;
    return { id: p.id, name: p.name, slug: p.slug, cc: p.cc, score: total, coverage: all ? wsum / all : 0, parts, closed: req?.requirement === "no admission", base_rank: p.rank };
  });
  const ok = rows.filter((r) => r.score != null && r.coverage >= 0.5 && (o.includeClosed || !r.closed)).sort((a, b) => b.score! - a.score!);
  return { home: { id: h.id, name: h.name, cc: h.cc }, passports, profile: base.profile, weights, factors: FACTORS, loved: loved.map((l) => l.cc),
    visa_source: rel?.source ?? null, places: ok.map((r, i) => ({ ...r, rank: i + 1 })), not_ranked: rows.filter((r) => !ok.includes(r)).map((r) => ({ id: r.id, name: r.name, slug: r.slug, closed: r.closed })) };
}
