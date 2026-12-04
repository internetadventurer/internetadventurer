/**
 * Member profiles at /users/<username> (/u/<username> redirects there): one page that each viewer sees differently. Every part of it (a "block") has its own
 * audience: public, signed-in members, chosen circles, or only the member. Circle audiences respect the circles
 * themselves: a block that maps to a circle setting (countries, cities, places, lists, trips, live location) shows to a
 * circle only as far as that circle's own settings allow, so a circle set to cities never sees places here either.
 * Privacy zones and private homes are removed before anything is shown, whatever the audience. The public and all
 * members see cities and up at most: places, and the place of a check-in, stay with circles that see places.
 *
 * The member chooses their username; the old one keeps redirecting (handle_redirects) and stays reserved for a year.
 * The member previews the page as the public, as members, or as any one circle.
 */
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows, withMember } from "../db/client.js";
import { grantFor, rank } from "./circles.js";
import { hide, listZones } from "./points.js";
import * as trips from "./trips.js";
import { countries as countryMeta } from "../geo/taxonomy.js";

const now = () => Math.floor(Date.now() / 1000);
const bad = (message: string, status: 400 | 403 | 404 | 409 = 400) => new HTTPException(status, { message });

type Audience = "public" | "members" | "circles" | "me";
type Cap = "country" | "city" | "place" | "lists" | "trips" | "location";
const AUDIENCES: Audience[] = ["public", "members", "circles", "me"];
/** The audiences a block can have: everything, unless it's place-level (then circles and "only you"). */
const audiencesFor = (key: string): Audience[] => (capOk(BY_KEY.get(key)?.cap, EVERYONE as any) ? AUDIENCES : ["circles", "me"]);

/** Every part of a profile, its default audience and, where a circle setting governs the same thing, its cap. */
const BLOCKS: { key: string; group: string; label: string; about: string; default: Audience; cap?: Cap }[] = [
  { key: "identity", group: "About", label: "Name and photo", about: "Your display name and profile photo.", default: "members" },
  { key: "bio", group: "About", label: "Bio", about: "A few words about you.", default: "me" },
  { key: "home_city", group: "About", label: "Home city", about: "Where you're based.", default: "circles", cap: "city" },
  { key: "links", group: "About", label: "Links", about: "Your website and other profiles.", default: "me" },
  { key: "stats", group: "Travel", label: "Travel totals", about: "Countries, cities, places, check-ins and years.", default: "me" },
  { key: "countries", group: "Travel", label: "Countries map", about: "The countries you've been to, on a globe.", default: "circles", cap: "country" },
  { key: "cities", group: "Travel", label: "Cities", about: "The cities you've been to.", default: "circles", cap: "city" },
  { key: "places", group: "Travel", label: "Places", about: "The places you've checked in at (never inside a privacy zone). Circles that see places only.", default: "circles", cap: "place" },
  { key: "checkins", group: "Activity", label: "Recent check-ins", about: "Your latest check-ins, each still limited to the people you shared it with.", default: "circles" },
  { key: "lists", group: "Activity", label: "Lists", about: "The names of your lists.", default: "circles", cap: "lists" },
  { key: "trips", group: "Activity", label: "Trips", about: "Your trips, with their dates and countries.", default: "circles", cap: "trips" },
  { key: "journeys", group: "Activity", label: "Published journeys", about: "Journeys you've published (already public).", default: "public" },
  { key: "photos", group: "Activity", label: "Photos", about: "Photos from your published journeys.", default: "me" },
  { key: "badges", group: "Badges and location", label: "Level and badges", about: "Your explorer level and badges.", default: "me" },
  { key: "location", group: "Badges and location", label: "Where you are now", about: "Your latest check-in: a city for most viewers, the place for circles that see places.", default: "circles", cap: "location" },
];
const BY_KEY = new Map(BLOCKS.map((b) => [b.key, b]));
const CAP_NOTE: Record<Cap, string> = { country: "circles that see at least countries", city: "circles that see at least cities", place: "circles that see places",
  lists: "circles that see your lists", trips: "circles that see your trips", location: "circles that see your latest location" };

type Setting = { audience: Audience; circles: string[] | null };
type Grant = Awaited<ReturnType<typeof grantFor>>;
type Viewer = { self: boolean; member: boolean; circles: string[]; grant: Grant | null; as: string };

async function settings(uid: string): Promise<Record<string, Setting>> {
  const rows = await queryRows<{ block: string; audience: Audience; circle_ids: string[] | null }>(db(), sql`select block, audience, circle_ids from profile_blocks where user_id = ${uid}`);
  const saved = new Map(rows.map((r) => [r.block, { audience: r.audience, circles: r.circle_ids }]));
  // a place-level block saved as public or members before that was ruled out reads as "circles": what it shows anyway
  const fit = (key: string, s: Setting): Setting => (audiencesFor(key).includes(s.audience) ? s : { audience: "circles", circles: null });
  return Object.fromEntries(BLOCKS.map((b) => [b.key, fit(b.key, saved.get(b.key) ?? { audience: b.default, circles: null })]));
}

const capOk = (cap: Cap | undefined, g: Grant | null) => {
  if (!cap) return true;
  if (!g) return false;
  if (cap === "lists") return g.lists;
  if (cap === "trips") return g.trips;
  if (cap === "location") return g.location;
  return rank(g.precision) >= rank(cap);
};
/** What everyone outside a circle may see: cities and up, never a place (the promise on the atlas page). Lists, trips and
 * the latest location are allowed, each at city level. */
const EVERYONE = { precision: "city", lists: true, trips: true, location: true } as const;
/** Whether this viewer sees a block. Public and members audiences see at most cities (a place-level block stays with
 * circles that see places); circles respect each circle's own settings. */
function sees(key: string, s: Setting, v: Viewer) {
  if (v.self) return true;
  const cap = BY_KEY.get(key)?.cap;
  switch (s.audience) {
    case "public": return capOk(cap, EVERYONE as Grant);
    case "members": return v.member && capOk(cap, EVERYONE as Grant);
    case "circles": return v.circles.length > 0 && (s.circles == null || s.circles.some((c) => v.circles.includes(c))) && capOk(BY_KEY.get(key)?.cap, v.grant);
    default: return false;
  }
}

async function ownerBy(handle: string) {
  const h = handle.toLowerCase();
  const u = await queryOne<any>(db(), sql`select id, handle, name, image, home_city, bio, links, created_at from "user"
    where (lower(handle) = ${h} or id = ${handle}) and role in ('admin', 'member') and coalesce(banned, false) = false`);
  if (u) return { u };
  const r = await queryOne<{ handle: string }>(db(), sql`select u.handle from handle_redirects r join "user" u on u.id = r.user_id
    where r.handle = ${h} and u.handle is not null`);
  return r ? { redirect: r.handle } : {};
}

async function viewerFor(ownerId: string, viewer: { id: string; approved: boolean } | null, as?: string): Promise<Viewer> {
  const self = viewer?.id === ownerId;
  if (self && as && as !== "me") {
    // the owner's preview: exactly what that audience would get
    if (as === "public") return { self: false, member: false, circles: [], grant: null, as };
    if (as === "members") return { self: false, member: true, circles: [], grant: null, as };
    const id = as.startsWith("circle:") ? as.slice(7) : "";
    const c = await queryOne<any>(db(), sql`select id, precision, sees_lists, sees_trips, location from circles where id = ${id} and owner_id = ${ownerId}`);
    if (!c) throw bad("That isn't one of your circles.", 404);
    return { self: false, member: true, circles: [c.id], grant: { precision: c.precision, lists: c.sees_lists, trips: c.sees_trips, location: c.location === "latest" }, as };
  }
  if (self) return { self: true, member: true, circles: [], grant: null, as: "me" };
  if (!viewer?.approved) return { self: false, member: false, circles: [], grant: null, as: "public" };
  const circles = (await queryRows<{ circle_id: string }>(db(), sql`select circle_id from circle_members where owner_id = ${ownerId} and member_id = ${viewer.id}`)).map((r) => r.circle_id);
  return { self: false, member: true, circles, grant: circles.length ? await grantFor(ownerId, viewer.id) : null, as: circles.length ? "circles" : "members" };
}

/** The precision a viewer gets for travel detail: the owner sees everything, a circle its own precision, everyone else what the block allows. */
const precisionFor = (v: Viewer) => (v.self ? "place" : v.grant?.precision ?? "place");

/** A profile as this viewer sees it. 404 when they'd see nothing, so a private profile looks the same as none. */
export async function page(handle: string, viewer: { id: string; approved: boolean } | null, as?: string) {
  const found = await ownerBy(handle);
  if (found.redirect) return { redirect: found.redirect };
  if (!found.u) throw bad("No profile here.", 404);
  const u = found.u;
  const st = await settings(u.id);
  const v = await viewerFor(u.id, viewer, as);
  const can = (k: string) => sees(k, st[k], v);
  const out: Record<string, unknown> = {};
  const needZones = can("places") || can("location");
  const zones = needZones ? await listZones(u.id) : [];
  if (can("stats")) {
    out.stats = await queryOne(db(), sql`select countries, cities, places, checkins, continents, trips, years, km, first from user_stats where user_id = ${u.id}`);
  }
  await withMember(u.id, async (tx) => {
    if (can("countries")) {
      const meta = countryMeta() as Record<string, any>;
      // shaped for the globe: its ISO numeric code and name
      out.countries = (await queryRows<any>(tx, sql`select upper(v.cc) cc, count(*)::int checkins, count(distinct v.id)::int places, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.cc is not null group by upper(v.cc) order by checkins desc`)).map((r) => ({ ...r,
        name: meta[r.cc]?.name ?? r.cc, iso_n3: meta[r.cc]?.isonumeric ? String(meta[r.cc].isonumeric).padStart(3, "0") : null,
        best_total: 0, best_seen: 0, saved_left: 0, first: null }));
    }
    if (can("cities")) {
      out.cities = await queryRows(tx, sql`select v.city, v.cc, count(*)::int checkins, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.city is not null group by v.city, v.cc order by checkins desc limit 300`);
    }
    if (can("places")) {
      const ps = await queryRows<any>(tx, sql`select v.id, v.name, v.city, v.cc, v.lat, v.lng, v.category, count(*)::int checkins, max(k.created_at) last
        from checkins k join venues v on v.id = k.venue_id where v.lat is not null and coalesce(v.category, '') <> 'Home (private)'
        group by v.user_id, v.id order by last desc limit 300`);
      out.places = hide(ps, zones);
    }
    if (can("lists")) out.lists = await queryRows(tx, sql`select id, name, description, item_count from lists order by name`);
    if (can("trips")) {
      const t = await trips.cached(tx);
      const withCities = v.self || can("cities");
      out.trips = t.trips.filter((x) => !x.hidden).slice(0, 100).map((x) => ({ name: x.name, start: x.start, end: x.end, days: x.days,
        countries: x.countries, cities: withCities ? x.cities : [] }));
    }
    if (can("location")) {
      const [last] = await queryRows<any>(tx, sql`select v.name, v.city, v.cc, v.lat, v.lng, k.created_at at from checkins k join venues v on v.id = k.venue_id
        where v.lat is not null and coalesce(v.category, '') <> 'Home (private)' order by k.created_at desc limit 1`);
      const p = precisionFor(v);
      // the exact place only for the member and for circles that see places; a city for everyone else
      out.location = !last || !hide([last], zones).length ? null
        : (v.self || (v.grant && rank(p) >= rank("place"))) ? last : { city: last.city, cc: last.cc, at: last.at };
    }
  });
  if (can("checkins")) {
    // a check-in seen only because it's public shows its city, not the place; one shared with the viewer's circle keeps it
    const rows = await queryRows<any>(db(), sql`select id, t at, name, city, cc, note, with_names, (circle_ids && ${sql.param(v.circles)}::text[]) in_circle
      from shared_checkins where owner_id = ${u.id} and (${v.self} or public or circle_ids && ${sql.param(v.circles)}::text[]) order by t desc limit 20`);
    out.checkins = rows.map(({ in_circle, ...r }) => (v.self || in_circle ? r : { ...r, name: null, with_names: [] }));
  }
  if (can("journeys") || can("photos")) {
    const pubs = await queryRows<any>(db(), sql`select slug, title, summary, published_at, snapshot from publications
      where owner_id = ${u.id} and state = 'approved' order by published_at desc limit 50`);
    if (can("journeys")) out.journeys = pubs.map((p) => ({ slug: p.slug, title: p.title, summary: p.summary, published_at: p.published_at,
      countries: p.snapshot?.countries ?? [] }));
    if (can("photos")) out.photos = pubs.flatMap((p) => Object.keys(p.snapshot?.private?.photos ?? {}).map((id) => ({ journey: p.slug, title: p.title,
      src: `/api/v1/public/journeys/${encodeURIComponent(p.slug)}/photos/${encodeURIComponent(id)}` }))).slice(0, 36);
  }
  if (can("badges")) out.badges = await (await import("./progress.js")).publicShelf(u.id).catch(() => null);
  const links = Array.isArray(u.links) ? u.links : [];
  // someone who'd see nothing at all gets the same answer as for a name nobody has
  const shown = (x: unknown) => (Array.isArray(x) ? x.length > 0 : x != null);
  if (!v.self && !["identity", "bio", "home_city", "links"].some((k) => can(k) && shown(k === "identity" ? u.name : k === "links" ? links : u[k]))
    && !Object.values(out).some(shown)) throw bad("No profile here.", 404);
  return {
    profile: { handle: u.handle, name: can("identity") ? u.name : null, photo: can("identity") ? u.image : null, bio: can("bio") ? u.bio : null,
      home_city: can("home_city") ? u.home_city : null, links: can("links") ? links : [],
      member_since: Math.floor(new Date(u.created_at).getTime() / 1000) },
    blocks: out,
    viewer: { self: viewer?.id === u.id, as: v.as },
  };
}

// --------------------------------------------------------------------------------------------- the member's side
export async function mine(uid: string) {
  const u = await queryOne<any>(db(), sql`select handle, name, image, home_city, bio, links, handle_changed_at from "user" where id = ${uid}`);
  const st = await settings(uid);
  const circles = await queryRows<any>(db(), sql`select c.id, c.name, c.precision, c.sees_lists, c.sees_trips, c.location,
    (select count(*)::int from circle_members m where m.circle_id = c.id) members from circles c where c.owner_id = ${uid} order by c.position, c.created_at`);
  const allowing = (cap?: Cap) => circles.filter((c) => capOk(cap, { precision: c.precision, lists: c.sees_lists, trips: c.sees_trips, location: c.location === "latest" })).map((c) => c.id);
  return {
    handle: u.handle, name: u.name, photo: u.image, home_city: u.home_city, bio: u.bio, links: Array.isArray(u.links) ? u.links : [],
    handle_changed_at: u.handle_changed_at,
    // a place-level block can't go to the public or all members (they see cities and up): it offers circles and "only you"
    blocks: BLOCKS.map((b) => ({ ...b, ...st[b.key], cap_note: b.cap ? CAP_NOTE[b.cap] : null, circles_allowing: allowing(b.cap),
      audiences: audiencesFor(b.key) })),
    circles: circles.map((c) => ({ id: c.id, name: c.name, members: c.members, precision: c.precision })),
    audiences: AUDIENCES,
  };
}

const httpsUrl = (v: unknown) => { try { const x = new URL(String(v ?? "").trim()); return x.protocol === "https:" ? x.href : null; } catch { return null; } };

export async function save(uid: string, b: { bio?: unknown; links?: unknown; home_city?: unknown; blocks?: Record<string, { audience?: unknown; circles?: unknown }> }) {
  if (b.bio !== undefined) {
    const bio = String(b.bio ?? "").trim();
    if (bio.length > 500) throw bad("Keep the bio under 500 characters.");
    await db().execute(sql`update "user" set bio = ${bio || null} where id = ${uid}`);
  }
  if (b.links !== undefined) {
    const list = Array.isArray(b.links) ? b.links : [];
    if (list.length > 6) throw bad("Up to 6 links.");
    const clean = list.map((l: any) => ({ label: String(l?.label ?? "").trim().slice(0, 40), url: httpsUrl(l?.url) }));
    const wrong = clean.find((l) => !l.url);
    if (wrong) throw bad(`${wrong.label || "A link"} needs an https:// address.`);
    await db().execute(sql`update "user" set links = ${JSON.stringify(clean.map((l) => ({ label: l.label || new URL(l.url!).host, url: l.url })))}::jsonb where id = ${uid}`);
  }
  if (b.home_city !== undefined) {
    await db().execute(sql`update "user" set home_city = ${String(b.home_city ?? "").trim().slice(0, 80) || null} where id = ${uid}`);
  }
  if (b.blocks) {
    const own = new Set((await queryRows<{ id: string }>(db(), sql`select id from circles where owner_id = ${uid}`)).map((r) => r.id));
    for (const [key, s] of Object.entries(b.blocks)) {
      if (!BY_KEY.has(key)) throw bad(`No profile part called ${key}.`);
      const audience = String(s?.audience ?? "") as Audience;
      if (!AUDIENCES.includes(audience)) throw bad("Choose public, members, circles or only you.");
      if (!audiencesFor(key).includes(audience)) throw bad(`${BY_KEY.get(key)?.label ?? key} shows exact places, so it can go to circles that see places or only you. The public and all members see cities and up.`);
      let circles: string[] | null = null;
      if (audience === "circles" && Array.isArray(s?.circles)) {
        circles = (s.circles as unknown[]).map(String).filter((c) => own.has(c));
        if (!circles.length) throw bad("Pick at least one circle, or choose every circle.");
      }
      await db().execute(sql`insert into profile_blocks(user_id, block, audience, circle_ids, updated_at)
        values (${uid}, ${key}, ${audience}, ${circles ? sql`${sql.param(circles)}::text[]` : sql`null`}, ${now()})
        on conflict (user_id, block) do update set audience = excluded.audience, circle_ids = excluded.circle_ids, updated_at = excluded.updated_at`);
    }
    // the community board and leaderboards list members whose totals are public, with their level when badges are
    const st = await settings(uid);
    const was = await queryOne<{ is_public: boolean }>(db(), sql`select is_public from "user" where id = ${uid}`);
    const pub = st.stats.audience === "public";
    await db().execute(sql`update "user" set is_public = ${pub}, show_level = ${st.badges.audience === "public"} where id = ${uid}`);
    if (pub && !was?.is_public) await (await import("./snapshots.js")).publishStats(uid).catch(() => {});
  }
  return mine(uid);
}

/** The account's older switches (public profile, show level) set the parts of the profile they always showed. */
export async function follow(uid: string, u: { isPublic: boolean; showLevel: boolean }) {
  const set = async (keys: string[], on: boolean) => {
    for (const k of keys) await db().execute(sql`insert into profile_blocks(user_id, block, audience, circle_ids, updated_at)
      values (${uid}, ${k}, ${on ? "public" : BY_KEY.get(k)!.default}, null, ${now()})
      on conflict (user_id, block) do update set audience = excluded.audience, circle_ids = null, updated_at = excluded.updated_at`);
  };
  await set(["identity", "home_city", "stats", "countries"], u.isPublic);
  await set(["badges"], u.isPublic && u.showLevel);
}

const RESERVED = new Set(["admin", "administrator", "administration", "api", "app", "about", "account", "help", "support", "settings", "privacy", "terms",
  "platform", "developers", "oauth", "login", "signup", "me", "you", "u", "people", "community", "explore", "open", "internetadventurer", "root", "system", "null"]);

/** Choose a username. The old one redirects to the new and stays reserved for you for a year. */
export async function setHandle(uid: string, raw: unknown) {
  const h = String(raw ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(h)) throw bad("3 to 30 characters: letters, numbers, - and _, starting with a letter or number.");
  if (RESERVED.has(h)) throw bad("That username is reserved.", 409);
  const u = await queryOne<{ handle: string | null; handle_changed_at: number | null }>(db(), sql`select handle, handle_changed_at from "user" where id = ${uid}`);
  if (u?.handle?.toLowerCase() === h) return mine(uid);
  if (u?.handle_changed_at && now() - Number(u.handle_changed_at) < 86400) throw bad("You can change your username once a day.", 409);
  const taken = await queryOne(db(), sql`select 1 from "user" where lower(handle) = ${h} and id <> ${uid}
    union all select 1 from handle_redirects where handle = ${h} and user_id <> ${uid} and created_at > ${now() - 365 * 86400}`);
  if (taken) throw bad("That username is taken.", 409);
  if (u?.handle) {
    await db().execute(sql`insert into handle_redirects(handle, user_id, created_at) values (${u.handle.toLowerCase()}, ${uid}, ${now()})
      on conflict (handle) do update set user_id = excluded.user_id, created_at = excluded.created_at`);
  }
  await db().execute(sql`delete from handle_redirects where handle = ${h} and user_id = ${uid}`);
  await db().execute(sql`update "user" set handle = ${h}, handle_changed_at = ${now()} where id = ${uid}`);
  return mine(uid);
}
