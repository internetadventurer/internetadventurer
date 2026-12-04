/**
 * The photo library: every photo of a member's in one place (their Foursquare photos, and the Immich, PhotoPrism or
 * uploaded libraries they linked), each with a place, a date, a kind and where it came from.
 *
 * Like sorting a shoebox of prints by the notes on their backs: most photos already say where and when they were
 * taken (the check-in they're on, or the camera's own date and location), and the kind of place (a café, a beach, a
 * museum) says what the photo is likely of. Only what rules can't tell is left for the member to label, or for an AI
 * label they ask for (behind the monthly AI cap). People in photos are never identified.
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { queryRows, withMember } from "../db/client.js";
import { categoryGroup } from "../geo/taxonomy.js";
import * as ai from "./ai.js";
import * as photos from "./photos.js";
import * as trips from "./trips.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (m: string, s: 400 | 404 | 409 = 400) => new HTTPException(s, { message: m });

const KINDS = ["food & drink", "nature & landscape", "sights & architecture", "culture", "city life", "stays", "activities", "other"] as const;
type Kind = (typeof KINDS)[number];
const BY_GROUP: Record<string, Kind> = {
  Food: "food & drink", "Cafés & Bakeries": "food & drink", "Bars & Nightlife": "food & drink", "Nature, Parks & Beaches": "nature & landscape",
  "Sights & Landmarks": "sights & architecture", "Museums & Culture": "culture", "Shopping & Markets": "city life", "Hotels & Stays": "stays",
  "Activities & Entertainment": "activities",
};
/** The kind a place's category suggests, or null when it suggests nothing (an office, a station). */
export const kindOf = (category: string | null | undefined): Kind | null => (category ? BY_GROUP[categoryGroup(category)] ?? null : null);

const SOURCE: Record<string, string> = { foursquare: "Foursquare", immich: "Immich", photoprism: "PhotoPrism", upload: "Uploaded" };
export type Item = {
  key: string; source: string; source_label: string; date: string; year: number; place: string | null; city: string | null; cc: string | null;
  kind: Kind | null; kind_by: "rules" | "you" | "ai" | null; thumb: string; open: string | null;
  provenance: { source: string; owner: "you" };
};

/** Everything, labelled. One query per source; the library has a few thousand photos at most per member. */
async function all(uid: string): Promise<Item[]> {
  return withMember(uid, async (tx) => {
    const labels = new Map((await queryRows<any>(tx, sql`select photo_key, kind, method from photo_labels`)).map((r) => [r.photo_key, r]));
    const cats = new Map((await queryRows<any>(tx, sql`select id, category from venues`)).map((r) => [r.id, r.category]));
    const out: Item[] = [];
    const push = (it: Omit<Item, "kind" | "kind_by">, category: string | null) => {
      const l = labels.get(it.key), rule = kindOf(category);
      out.push({ ...it, kind: (l?.kind as Kind) ?? rule, kind_by: l ? l.method : rule ? "rules" : null });
    };
    // Foursquare: photos on check-ins, then the photo library's own (Foursquare hosts them; we pass them through)
    const seen = new Set<string>();
    for (const p of await trips.photoIndex(tx)) {
      seen.add(p.id);
      push({ key: `fsq:${p.id}`, source: "foursquare", source_label: SOURCE.foursquare, date: p.date, year: p.year, place: p.venue ?? null,
        city: p.city ?? null, cc: p.cc ?? null, thumb: `/api/v1/photos/${p.id}?thumb=1&c=${encodeURIComponent(p.checkin_id)}`, open: null,
        provenance: { source: "Foursquare", owner: "you" } }, cats.get(p.vid) ?? null);
    }
    const lib = await queryRows<any>(tx, sql`select f.id, f.created_at ts, v.name venue, v.category, coalesce(v.city, v.state) city, v.cc
      from fsq_items f left join venues v on v.id = f.venue_id where f.kind = 'photo'`);
    for (const r of lib) if (!seen.has(r.id)) {
      const d = new Date((r.ts ?? 0) * 1000).toISOString().slice(0, 10);
      push({ key: `fsq:${r.id}`, source: "foursquare", source_label: SOURCE.foursquare, date: d, year: Number(d.slice(0, 4)), place: r.venue ?? null,
        city: r.city ?? null, cc: r.cc ?? null, thumb: `/api/v1/photos/${r.id}?thumb=1`, open: null, provenance: { source: "Foursquare", owner: "you" } }, r.category ?? null);
    }
    // linked libraries: the camera's own time and place; the kind from the member's nearest place (within ~100 m)
    const linked = await queryRows<any>(tx, sql`select p.source_id, p.remote_id, p.taken_at, p.city, p.cc, p.open_url, p.thumb_key is not null has_thumb, s.kind source,
        nv.name venue, nv.category
      from photos p join photo_sources s on s.user_id = p.user_id and s.id = p.source_id
      left join lateral (select v.name, v.category from venues v where p.lat is not null and v.lat between p.lat - 0.001 and p.lat + 0.001
        and v.lng between p.lng - 0.0013 and p.lng + 0.0013 order by power(v.lat - p.lat, 2) + power(v.lng - p.lng, 2) limit 1) nv on true
      where p.duplicate_of is null`);
    for (const r of linked) {
      const d = new Date(r.taken_at * 1000).toISOString().slice(0, 10);
      push({ key: `lib:${r.source_id}/${r.remote_id}`, source: r.source, source_label: SOURCE[r.source] ?? r.source, date: d, year: Number(d.slice(0, 4)),
        place: r.venue ?? null, city: r.city ?? null, cc: r.cc ?? null,
        thumb: r.has_thumb ? `/api/v1/photo-libraries/thumb/${r.source_id}/${encodeURIComponent(r.remote_id)}` : "", open: r.open_url ?? null,
        provenance: { source: SOURCE[r.source] ?? r.source, owner: "you" } }, r.category ?? null);
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  });
}

const classified = (p: Item) => Boolean((p.place || p.city) && p.date && p.kind);

/** The library: a summary of everything, and one year's photos (or a kind's, or a source's), newest first. */
export async function library(uid: string, q: { year?: number; kind?: string; source?: string; unlabelled?: boolean }) {
  const items = await all(uid);
  const years = new Map<number, number>(), kinds = new Map<string, number>(), sources = new Map<string, number>();
  for (const p of items) {
    years.set(p.year, (years.get(p.year) ?? 0) + 1);
    kinds.set(p.kind ?? "unlabelled", (kinds.get(p.kind ?? "unlabelled") ?? 0) + 1);
    sources.set(p.source_label, (sources.get(p.source_label) ?? 0) + 1);
  }
  const year = q.year ?? items[0]?.year;
  const shown = items.filter((p) => (q.kind || q.source || q.unlabelled ? true : p.year === year) && (!q.kind || p.kind === q.kind)
    && (!q.source || p.source_label === q.source) && (!q.unlabelled || !p.kind)).slice(0, 400);
  return {
    total: items.length, classified: items.filter(classified).length, with_provenance: items.filter((p) => p.provenance.source).length,
    years: [...years].sort((a, b) => b[0] - a[0]).map(([y, n]) => ({ year: y, photos: n })),
    kinds: [...kinds].map(([k, n]) => ({ kind: k, photos: n })), sources: [...sources].map(([s, n]) => ({ source: s, photos: n })),
    year: q.kind || q.source || q.unlabelled ? null : year ?? null, photos: shown, all_kinds: KINDS, ai: await ai.status(),
  };
}

/** The member labels a photo themself (or clears their label, back to what rules say). */
export async function label(uid: string, key: string, kind: string | null) {
  if (!/^(fsq|lib):.{1,300}$/.test(key)) throw bad("That isn't one of your photos.", 404);
  if (kind !== null && !(KINDS as readonly string[]).includes(kind)) throw bad(`A kind is one of: ${KINDS.join(", ")}.`);
  await withMember(uid, (tx) => kind === null
    ? tx.execute(sql`delete from photo_labels where photo_key = ${key}`)
    : tx.execute(sql`insert into photo_labels(user_id, photo_key, kind, method, updated_at) values (${uid}, ${key}, ${kind}, 'you', ${now()})
        on conflict (user_id, photo_key) do update set kind = excluded.kind, method = 'you', updated_at = excluded.updated_at`));
  return { ok: true };
}

/** Read the model's answer: one kind per photo number, only from the list; anything else is ignored. @public (tests) */
export function parseKinds(text: string, n: number): (Kind | null)[] {
  let j: any = null;
  try { j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { /* unreadable: nothing labelled */ }
  return Array.from({ length: n }, (_, i) => { const k = j?.kinds?.[i]; return (KINDS as readonly string[]).includes(k) && k !== "other" ? k as Kind : null; });
}

/** Thumbnail bytes for a photo, from Foursquare's CDN or the member's stored library thumbnail. */
async function thumbBytes(uid: string, p: Item): Promise<{ data: string; type: string } | null> {
  try {
    let res: Response | null = null;
    if (p.key.startsWith("fsq:")) {
      const id = p.key.slice(4), c = new URL(`http://x${p.thumb}`).searchParams.get("c") ?? undefined;
      const src = await withMember(uid, (tx) => trips.photoById(tx, id, c));
      if (!src || !/^https:\/\/(fastly|igx|irs[0-3])\.4sqi\.net\//.test(src.thumb)) return null;
      res = await fetch(src.thumb, { signal: AbortSignal.timeout(10_000) });
    } else {
      const [source, ...rest] = p.key.slice(4).split("/");
      res = await photos.thumb(uid, source, rest.join("/"));
    }
    if (!res || res.status !== 200) return null;
    const type = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0];
    if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length < 1_500_000 ? { data: buf.toString("base64"), type } : null;
  } catch { return null; }
}

/**
 * Label up to 12 unlabelled photos with AI, at the member's request. Only the thumbnails are sent (no names, places,
 * dates or anything else), and the model is told to say only what kind of scene it is, never who is in it.
 */
export async function aiLabel(uid: string, keys: unknown) {
  const why = await ai.blocked();
  if (why) throw bad(`AI labels aren't available: ${why}.`, 409);
  const want = new Set((Array.isArray(keys) ? keys : []).map(String));
  const items = (await all(uid)).filter((p) => !p.kind && (!want.size || want.has(p.key))).slice(0, 12);
  if (!items.length) return { labelled: 0, unavailable: 0, cost_usd: 0 };
  const got = (await Promise.all(items.map(async (p) => ({ p, img: await thumbBytes(uid, p) })))).filter((x) => x.img);
  if (!got.length) return { labelled: 0, unavailable: items.length, cost_usd: 0 };
  const content: any[] = [{ type: "text", text: `You label travel photos by the kind of scene, for a private photo library. For each photo, in order,
pick exactly one kind from this list: ${KINDS.join(", ")}. Describe the scene only: never identify, name or describe any person.
Answer with JSON only: {"kinds":["...", ...]} with ${got.length} entries.` }];
  got.forEach(({ img }, i) => content.push({ type: "text", text: `Photo ${i + 1}:` }, { type: "image", source: { type: "base64", media_type: img!.type, data: img!.data } }));
  const r = await ai.complete(content, 300, "AI labels", { uid });
  const kinds = parseKinds(r.text, got.length);
  let labelled = 0;
  await withMember(uid, async (tx) => {
    for (const [i, { p }] of got.entries()) {
      if (!kinds[i]) continue;
      await tx.execute(sql`insert into photo_labels(user_id, photo_key, kind, method, updated_at) values (${uid}, ${p.key}, ${kinds[i]}, 'ai', ${now()})
        on conflict (user_id, photo_key) do nothing`);
      labelled++;
    }
  });
  return { labelled, unavailable: items.length - got.length, cost_usd: r.cents / 100 };
}

/** For the KPI view: how much of a member's library is classified, and with known provenance. */
export async function coverage(uid: string) {
  const items = await all(uid);
  return { total: items.length, classified: items.filter(classified).length, provenance: items.filter((p) => p.provenance.source).length };
}
