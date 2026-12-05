/**
 * @purpose "The world's best": one ranked list across every open collection (wonders, World Heritage, national parks,
 *   gardens, museums, landmarks, the Wikidata sets), and each collection's own top 10, for the public discovery dashboard.
 * @why A place explorer starts with "what's worth seeing", and every name here has a source anyone can check. How the
 *   global list is ranked, stated so it can be audited (docs/open-data.md): each collection keeps its own order (its
 *   curated rank, or Wikidata's notability: the number of Wikipedia editions), the collections are taken in the order
 *   below, and the list takes the next-best place from each in turn. A place in several collections counts once, under
 *   the first. Public data only; a member's ticks come from GET /api/v1/worlds-best/seen.
 */
import { sql } from "drizzle-orm";
import { db, queryRows, type Tx } from "../db/client.js";
import { countryName } from "../geo/taxonomy.js";
import { communityCached } from "./cache.js";
import { COLLECTIONS, visits } from "./collections.js";

const WORLD_MAX = 2000;
/** The order collections are interleaved in: the canonical lists first, then the broader open-data sets. */
const PRIORITY = ["wonders", "top50", "unesco", "world_national_parks", "us_national_parks", "nature_regions", "monuments", "gardens",
  "art_museums", "wd_monuments", "wd_museums", "wd_gardens"];

type Site = { collection: string; id: string; name: string; cc: string | null; state: string | null; lat: number; lng: number; meta: any };
const key = (s: { name: string; cc: string | null }) => `${s.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${s.cc ?? ""}`;

async function ranked(): Promise<{ list: (Site & { rank: number; title: string })[]; collections: any[]; countries: number }> {
  return communityCached("worlds-best", async () => {
    const rows = await queryRows<Site>(db(), sql`select collection, id, name, cc, state, lat, lng, meta from sites`);
    const by = new Map<string, Site[]>();
    for (const r of rows) (by.get(r.collection) ?? by.set(r.collection, []).get(r.collection)!).push(r);
    for (const list of by.values()) list.sort((a, b) => (a.meta?.rank ?? 1e9) - (b.meta?.rank ?? 1e9) || a.name.localeCompare(b.name));
    const meta = new Map(COLLECTIONS.map((c) => [c.key, c]));
    const order = [...PRIORITY.filter((k) => by.has(k)), ...[...by.keys()].filter((k) => !PRIORITY.includes(k) && !meta.get(k)?.park).sort()];
    const seen = new Set<string>(), out: (Site & { rank: number; title: string })[] = [];
    const cursors = new Map(order.map((k) => [k, 0]));
    while (out.length < WORLD_MAX && [...cursors].some(([k, i]) => i < by.get(k)!.length)) {
      for (const k of order) {
        const list = by.get(k)!; let i = cursors.get(k)!;
        while (i < list.length && seen.has(key(list[i]))) i++;
        if (i < list.length) { seen.add(key(list[i])); out.push({ ...list[i], rank: out.length + 1, title: meta.get(k)?.title ?? k }); i++; }
        cursors.set(k, i);
        if (out.length >= WORLD_MAX) break;
      }
    }
    const collections = order.map((k) => {
      const c = meta.get(k), list = by.get(k)!;
      return { key: k, title: c?.title ?? k, group: c?.group ?? "", section: c?.section ?? "wonders", source: c?.source ?? "", total: list.length,
        top: list.slice(0, 10).map((s, i) => ({ id: s.id, name: s.name, cc: s.cc, country: s.cc ? countryName(s.cc) : null, rank: s.meta?.rank ?? i + 1 })) };
    });
    return { list: out, collections, countries: new Set(rows.map((r) => r.cc).filter(Boolean)).size };
  }, 3600);
}

/** The dashboard: totals, the global list's first page, and every collection's top 10. */
export async function view(offset = 0, limit = 100) {
  const r = await ranked();
  const from = Math.max(0, Math.min(Math.floor(offset), WORLD_MAX)), size = Math.max(1, Math.min(Math.floor(limit), 100));
  const page = r.list.slice(from, from + size).map((s) => ({ rank: s.rank, id: s.id, collection: s.collection, list: s.title, name: s.name,
    cc: s.cc, country: s.cc ? countryName(s.cc) : null, state: s.state, lat: s.lat, lng: s.lng }));
  return { totals: { places: r.list.length, collections: r.collections.length, countries: r.countries },
    offset: from, rows: page, more: from + size < r.list.length, collections: r.collections,
    method: "Each list keeps its own order (curated rank, or Wikidata notability); the lists take turns, canonical ones first; a place in several lists counts once." };
}

/** The member's ticks: which of the world's best they've been to, as "collection:id" keys. */
export async function seen(tx: Tx) {
  const v = await visits(tx);
  const keys: string[] = [];
  for (const [collection, ids] of v.visits) for (const id of ids.keys()) keys.push(`${collection}:${id}`);
  return { seen: keys };
}
