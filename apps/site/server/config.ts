/**
 * Settings: one registry of everything the site can be configured with, and where each value lives.
 *
 *   secret   keys, tokens, client ids and passwords: only ever in the environment (Vercel, a Kubernetes Secret, .env).
 *            The admin shows their names and whether they are set, never their values.
 *   boot     what the server needs before it can read its own database: DATABASE_URL, the site's address, the first
 *            administrator, how background work runs. Also in the environment.
 *   setting  everything else: chosen in Admin › Setup the first time and changed in Admin › Settings after that, stored in
 *            app_state ("config"). Each has a sensible default, so a new site runs before anything is saved.
 *
 * Like a building: the keys are held by the locksmith (the environment), the floor plan is on the wall (boot), and the
 * furniture is arranged by whoever lives there (settings). Moving from environment variables: the first time the
 * settings load, a value still set under an old environment name is copied into the database once, and the admin lists
 * that name as safe to delete. setting() is synchronous: the values are cached per server for 30 seconds and loaded at
 * the start of every request (load()), so call sites don't change shape.
 */
import { env } from "./env.js";

type Type = "string" | "url" | "int" | "number" | "bool" | "email" | "sender" | "path" | "repo";
type Def = { key: string; group: string; label: string; help: string; type: Type; default: string | number | boolean;
  /** an old environment name whose value is imported once */ legacy?: string; min?: number; max?: number };

const GROUPS = [
  { id: "email", label: "Email", help: "How the site's mail looks to people who get it." },
  { id: "map", label: "Map", help: "Self-hosted Protomaps tiles. The map style (OpenFreeMap, Protomaps, Mapbox) is chosen under Map." },
  { id: "limits", label: "Limits and safety", help: "Caps on paid services and how traffic is limited." },
  { id: "foursquare", label: "Foursquare", help: "Optional Foursquare features." },
  { id: "services", label: "Open data services", help: "Point these at your own copies (Nominatim, Overpass, Firecrawl) when you self-host." },
  { id: "ops", label: "Operations", help: "Where the data jobs run." },
] as const;

const SETTINGS: Def[] = [
  { key: "email.domain", group: "email", label: "Sending domain", help: "The domain verified with Resend; mail comes from hello@ this domain unless a sender is set.", type: "string", default: "internetadventurer.com", legacy: "RESEND_EMAIL_DOMAIN" },
  { key: "email.from", group: "email", label: "Sender", help: "Name and address, e.g. Internet Adventurer <hello@internetadventurer.com>. Empty: hello@ the sending domain.", type: "sender", default: "", legacy: "MAIL_FROM" },
  { key: "email.reply_to", group: "email", label: "Reply-to address", help: "Where replies go. Empty: the sender.", type: "email", default: "", legacy: "MAIL_REPLY_TO" },
  { key: "map.tiles_path", group: "map", label: "Protomaps tiles", help: "Path of the planet file the site serves from the primary bucket's tiles/ folder, e.g. /tiles/planet.pmtiles. Empty: Protomaps is not offered.", type: "path", default: "", legacy: "PMTILES_URL" },
  { key: "limits.google_places_daily", group: "limits", label: "Google Places requests a day", help: "Stops paid Google Places lookups for the day at this count.", type: "int", default: 20000, min: 0, max: 1_000_000, legacy: "GOOGLE_PLACES_DAILY_CAP" },
  { key: "limits.firecrawl_weekly_credits", group: "limits", label: "Firecrawl credits a week", help: "Research stops for the week at this many credits.", type: "int", default: 240, min: 0, max: 100_000, legacy: "FIRECRAWL_WEEKLY_CREDITS" },
  { key: "limits.burst_per_minute", group: "limits", label: "Burst guard (requests a minute)", help: "Requests a minute on one server that switch on low-cost mode at once.", type: "int", default: 3000, min: 100, max: 1_000_000, legacy: "IA_BURST_PER_MINUTE" },
  { key: "limits.rate_limit_scale", group: "limits", label: "Rate-limit scale", help: "Multiplies every per-address rate limit (2 doubles them, 0.5 halves them).", type: "number", default: 1, min: 0.1, max: 100, legacy: "RATE_LIMIT_SCALE" },
  { key: "foursquare.venue_details", group: "foursquare", label: "Fetch full venue details", help: "One extra Foursquare call per new place (hours, price, photos count). Uses more of the API quota.", type: "bool", default: false, legacy: "FOURSQUARE_VENUE_DETAILS" },
  { key: "services.nominatim", group: "services", label: "Nominatim (place search)", help: "OpenStreetMap search endpoint.", type: "url", default: "https://nominatim.openstreetmap.org/search", legacy: "OSM_SEARCH_URL" },
  { key: "services.overpass", group: "services", label: "Overpass", help: "OpenStreetMap query endpoint.", type: "url", default: "https://overpass-api.de/api/interpreter", legacy: "OVERPASS_URL" },
  { key: "services.wikidata", group: "services", label: "Wikidata SPARQL", help: "Wikidata query endpoint.", type: "url", default: "https://query.wikidata.org/sparql", legacy: "WIKIDATA_SPARQL_URL" },
  { key: "services.geoboundaries", group: "services", label: "geoBoundaries", help: "Country boundaries metadata; {iso3} is replaced by the country code.", type: "url", default: "https://www.geoboundaries.org/api/current/gbOpen/{iso3}/ALL/", legacy: "BOUNDARIES_META_URL" },
  { key: "services.firecrawl", group: "services", label: "Firecrawl", help: "Firecrawl API (self-hosted Firecrawl works too).", type: "url", default: "https://api.firecrawl.dev", legacy: "FIRECRAWL_URL" },
  { key: "ops.repository", group: "ops", label: "Operations repository", help: "owner/name of the GitHub repository whose ia-places and ia-protomaps workflows refresh places and map tiles.", type: "repo", default: "dustinwhittle/internetadventurer-operations", legacy: "IA_OPS_REPOSITORY" },
];
const BY_KEY = new Map(SETTINGS.map((d) => [d.key, d]));

/** The environment: secrets and boot settings, by what they're for (names only ever leave the server). */
export const ENVIRONMENT: { name: string; kind: "secret" | "boot"; group: string; why: string; required?: boolean; alias?: string[] }[] = [
  { name: "DATABASE_URL", kind: "boot", group: "core", why: "the database (pooled)", required: true, alias: ["POSTGRES_URL"] },
  { name: "DATABASE_URL_UNPOOLED", kind: "boot", group: "core", why: "database migrations (direct connection)" },
  { name: "BETTER_AUTH_URL", kind: "boot", group: "core", why: "the site's own address (sign-in callbacks, links in mail)", required: true },
  { name: "OWNER_EMAIL", kind: "boot", group: "core", why: "who becomes the administrator on first sign-in", required: true },
  { name: "BETTER_AUTH_SECRET", kind: "secret", group: "core", why: "signs sessions", required: true },
  { name: "CRON_SECRET", kind: "secret", group: "core", why: "the scheduler's password", required: true },
  { name: "FOURSQUARE_CLIENT_ID", kind: "secret", group: "foursquare", why: "Foursquare sign-in", required: true },
  { name: "FOURSQUARE_CLIENT_SECRET", kind: "secret", group: "foursquare", why: "Foursquare sign-in", required: true },
  { name: "FOURSQUARE_WEBHOOK_SECRET", kind: "secret", group: "foursquare", why: "real-time check-in pushes" },
  { name: "FOURSQUARE_PLACES_API_KEY", kind: "secret", group: "foursquare", why: "the paid Places API (optional)", alias: ["FOURSQUARE_API_KEY_SECRET"] },
  { name: "RESEND_API_KEY", kind: "secret", group: "email", why: "sending mail", required: true },
  { name: "S3_ACCESS_KEY_ID", kind: "secret", group: "storage", why: "the primary bucket", required: true, alias: ["R2_ACCESS_KEY_ID"] },
  { name: "S3_SECRET_ACCESS_KEY", kind: "secret", group: "storage", why: "the primary bucket", required: true, alias: ["R2_SECRET_ACCESS_KEY"] },
  { name: "BACKUP_S3_ACCESS_KEY_ID", kind: "secret", group: "storage", why: "the backup bucket (its own token)" },
  { name: "BACKUP_S3_SECRET_ACCESS_KEY", kind: "secret", group: "storage", why: "the backup bucket (its own token)" },
  { name: "MAPBOX_PUBLIC_TOKEN", kind: "secret", group: "map", why: "Mapbox map styles (a public pk. token restricted to the site's URL)", alias: ["MAPBOX_TOKEN"] },
  { name: "MAPBOX_SECRET_TOKEN", kind: "secret", group: "map", why: "Mapbox search from the server (never sent to browsers)", alias: ["MAPBOX_SERVER_TOKEN"] },
  { name: "GOOGLE_CLIENT_ID", kind: "secret", group: "extras", why: "saving exports to Google Drive" },
  { name: "GOOGLE_PLACES_API_KEY", kind: "secret", group: "extras", why: "matching places to Google place IDs", alias: ["GOOGLE_MAPS_API_KEY"] },
  { name: "FIRECRAWL_API_KEY", kind: "secret", group: "extras", why: "web research for places" },
  { name: "GITHUB_TOKEN", kind: "secret", group: "ops", why: "source in backups; starting the data workflows" },
  { name: "VERCEL_API_TOKEN", kind: "secret", group: "ops", why: "builds, domains and billed spend in Admin (Vercel only)" },
  { name: "QUEUE_MODE", kind: "boot", group: "core", why: "background work: unset on Vercel (Vercel Queues); \"local\" elsewhere (the database queue)" },
];
/** Names the code no longer reads at all: always safe to delete. */
const RETIRED = ["R2_ARCHIVE_BUCKET", "R2_ARCHIVE_ACCESS_KEY_ID", "R2_ARCHIVE_SECRET_ACCESS_KEY", "S3_ARCHIVE_BUCKET", "S3_ARCHIVE_ENDPOINT", "TILES_BUCKET",
  "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "PMTILES_GLYPHS"];

type Stored = Record<string, string | number | boolean>;
let memo: { at: number; values: Stored; imported: string[] } | null = null;
let loading: Promise<void> | null = null;

/** Turn raw input into a setting's value, or throw a 400 that says what's wrong. */
function coerce(d: Def, raw: unknown): string | number | boolean {
  const bad = (why: string) => Object.assign(new Error(`${d.label}: ${why}`), { status: 400 });
  if (d.type === "bool") return raw === true || raw === "true" || raw === "1" || raw === 1;
  if (d.type === "int" || d.type === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n) || (d.type === "int" && !Number.isInteger(n))) throw bad(d.type === "int" ? "a whole number" : "a number");
    if (d.min !== undefined && n < d.min) throw bad(`at least ${d.min}`);
    if (d.max !== undefined && n > d.max) throw bad(`at most ${d.max}`);
    return n;
  }
  const s = String(raw ?? "").trim();
  if (s === "") return "";
  if (s.length > 300) throw bad("too long (300 characters at most)");
  if (d.type === "url") {
    let u: URL; try { u = new URL(s.replace("{iso3}", "XXX")); } catch { throw bad("a full URL, starting with https://"); }
    if (u.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(u.hostname)) throw bad("must use https");
  }
  if (d.type === "email" && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s)) throw bad("an email address like hello@example.com");
  if (d.type === "sender" && !/^([^<>]+ <[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.test(s)) throw bad("an address, or Name <address>");
  if (d.type === "path" && !/^\/tiles\/[A-Za-z0-9._-]+\.pmtiles$/.test(s)) throw bad("a path like /tiles/planet.pmtiles (tiles are served by the site itself)");
  if (d.type === "repo" && !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(s)) throw bad("owner/name, e.g. dustinwhittle/internetadventurer.com");
  if (d.key === "email.domain" && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) throw bad("a domain like internetadventurer.com");
  return s;
}

/** An old environment value for a setting, if it can be used as is. */
function legacyValue(d: Def): string | number | boolean | undefined {
  const raw = d.legacy ? env(d.legacy) : undefined;
  if (raw === undefined || raw === "") return undefined;
  try { return coerce(d, raw); } catch { return undefined; }   // e.g. an absolute PMTILES_URL: no longer supported
}

/**
 * Load the settings into this server's cache (at most every 30 seconds). The first time, values still under old
 * environment names are copied into the database once.
 */
export function load(force = false): Promise<void> {
  if (!force && memo && Date.now() - memo.at < 30_000) return Promise.resolve();
  loading ??= (async () => {
    try {
      const { stateGet, stateSet } = await import("./features/settings.js");
      const stored = await stateGet<Stored>("config", {}), imported = await stateGet<string[]>("config_imported", []);
      const add: Stored = {};
      for (const d of SETTINGS) if (!(d.key in stored) && d.legacy && !imported.includes(d.legacy)) { const v = legacyValue(d); if (v !== undefined) add[d.key] = v; }
      const names = SETTINGS.filter((d) => d.key in add).map((d) => d.legacy!);
      // the storage location is its own record (storage_buckets): it is saved from today's defaults the same way
      if (!(await stateGet<unknown>("storage_buckets", null)) && (env("R2_ACCOUNT_ID") || env("S3_ENDPOINT"))) {
        const { defaults, forget } = await import("./features/storage.js");
        await stateSet("storage_buckets", defaults()); forget();
        names.push(...["R2_ACCOUNT_ID", "R2_BUCKET", "S3_ENDPOINT", "S3_BUCKET", "S3_REGION"].filter((n) => env(n)));
      }
      if (names.length) {
        await stateSet("config", { ...stored, ...add });
        await stateSet("config_imported", [...new Set([...imported, ...names])]);
      }
      memo = { at: Date.now(), values: { ...stored, ...add }, imported: [...new Set([...imported, ...names])] };
    } finally { loading = null; }
  })();
  return loading;
}

/** In-process overrides, never saved (the deploy-time prerender turns rate limits off for itself). */
const overrides = new Map<string, string | number | boolean>();
/** @public (scripts/snapshot.ts) Override a setting in this process only. */
export const override = (key: string, value: string | number | boolean) => { if (!BY_KEY.has(key)) throw new Error(`unknown setting ${key}`); overrides.set(key, value); };

/** A setting's current value: overridden in this process, saved, else (before the first load) an old environment value, else the default. */
export function setting<T extends string | number | boolean = string>(key: string): T {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`unknown setting ${key}`);
  if (overrides.has(key)) return overrides.get(key) as T;
  if (memo) return (key in memo.values ? memo.values[key] : d.default) as T;
  return (legacyValue(d) ?? d.default) as T;
}

/** Save settings (validated together: one bad value saves nothing). */
export async function save(input: Record<string, unknown>) {
  await load();
  const next: Stored = { ...(memo?.values ?? {}) };
  for (const [k, v] of Object.entries(input ?? {})) {
    const d = BY_KEY.get(k);
    if (!d) throw Object.assign(new Error(`There is no setting called ${k}.`), { status: 400 });
    const val = coerce(d, v);
    if (val === d.default || (val === "" && d.default === "")) delete next[k]; else next[k] = val;
  }
  const { stateSet } = await import("./features/settings.js");
  await stateSet("config", next);
  memo = null;
  await load(true);
  return overview();
}

/** Is an environment name set (it, or one of its older names)? */
const present = (e: (typeof ENVIRONMENT)[number]) => [e.name, ...(e.alias ?? [])].find((n) => env(n));

/** Everything for Admin › Settings: settings with their source, the environment by name, and names safe to delete. */
export async function overview() {
  await load();
  const values = memo?.values ?? {}, imported = memo?.imported ?? [];
  const settings = SETTINGS.map((d) => ({ key: d.key, group: d.group, label: d.label, help: d.help, type: d.type, default: d.default, min: d.min, max: d.max,
    value: d.key in values ? values[d.key] : d.default, source: d.key in values ? (d.legacy && imported.includes(d.legacy) && values[d.key] === legacyValue(d) ? `imported from ${d.legacy}` : "admin") : "default" }));
  const environment = ENVIRONMENT.map((e) => { const via = present(e); return { name: e.name, kind: e.kind, group: e.group, why: e.why, required: Boolean(e.required),
    set: Boolean(via), via: via && via !== e.name ? via : null }; });
  const stale = [...new Set([...imported, ...RETIRED])].filter((n) => env(n)).sort()
    .map((n) => ({ name: n, why: RETIRED.includes(n) ? "no longer used" : "copied into settings; the site doesn't read it any more" }));
  const renames = environment.filter((e) => e.via).map((e) => ({ from: e.via!, to: e.name }));
  return { groups: GROUPS, settings, environment, stale, renames };
}
