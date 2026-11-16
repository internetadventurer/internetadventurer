/** Settings, all from the environment. Secrets are read on use, never kept in module state. */
import { setting } from "./config.js";

export const env = (name: string, fallback?: string): string | undefined => process.env[name] ?? fallback;

/**
 * Keys follow one pattern, <SERVICE>_<THING> (FOURSQUARE_CLIENT_SECRET, S3_ACCESS_KEY_ID, MAPBOX_PUBLIC_TOKEN). Older
 * names are still read until each key is next rotated; docs/environment.md is the list. Edge-safe (no database).
 */
const KEY_ALIASES: Record<string, string[]> = {
  FOURSQUARE_PLACES_API_KEY: ["FOURSQUARE_API_KEY_SECRET"], MAPBOX_PUBLIC_TOKEN: ["MAPBOX_TOKEN"], MAPBOX_SECRET_TOKEN: ["MAPBOX_SERVER_TOKEN"],
  GOOGLE_PLACES_API_KEY: ["GOOGLE_MAPS_API_KEY"], S3_ACCESS_KEY_ID: ["R2_ACCESS_KEY_ID"], S3_SECRET_ACCESS_KEY: ["R2_SECRET_ACCESS_KEY"],
};
/** A key by its canonical name, else any older name for it. */
export const key = (name: string, e: Record<string, string | undefined> = process.env): string | undefined =>
  e[name] || (KEY_ALIASES[name] ?? []).map((n) => e[n]).find(Boolean) || undefined;

/**
 * The names, in one place. Full name where people read it, the clean name for packages and files, `ia` as the short
 * form and the prefix for our own identifiers (IA_* settings, ia_* cookies, X-IA-* headers, ia/ storage keys).
 */
export const BRAND = {
  name: "Internet Adventurer", tagline: "Travel Insights", slug: "internetadventurer", short: "ia",
  domain: "internetadventurer.com", devHost: "internetadventurer-com.vercel.app",
  repo: "dustinwhittle/internetadventurer.com", opsRepo: "dustinwhittle/internetadventurer-operations", vercelProject: "internetadventurer-com", contact: "privacy@internetadventurer.com",
} as const;
/** Every outbound request says who we are and how to reach us (OpenStreetMap, Wikimedia and others ask for this). */
export const USER_AGENT = `${BRAND.slug}/1.0 (+https://${BRAND.domain}/built-with; ${BRAND.contact})`;

/** The site origin (BETTER_AUTH_URL), without a trailing slash or a Better Auth path pasted onto it. */
export const siteUrl = () => (env("BETTER_AUTH_URL")?.replace(/\/+$/, "").replace(/\/api\/auth(entication)?$/, "") || (env("VERCEL_ENV") === "production" ? "https://internetadventurer.com"
  : env("VERCEL_URL") ? `https://${env("VERCEL_URL")}` : "http://localhost:8000"));

// Sign-in: /authentication/login (page) → Better Auth → foursquare.com → /api/v1/integrations/swarm/callback
export const LOGIN_PATH = "/authentication/login";
export const SWARM_PATH = "/api/v1/integrations/swarm";
export const OAUTH_CALLBACK_PATH = `${SWARM_PATH}/callback`;   // registered with Foursquare as the redirect URI
export const WEBHOOK_PATH = `${SWARM_PATH}/webhook`;          // registered with Foursquare as the push URL

export const fsq = {
  apiBase: () => env("FOURSQUARE_API_BASE") ?? "https://api.foursquare.com/v2",   // overridable for the test suites
  // the endpoints in Foursquare's current docs (the older foursquare.com/oauth2/* ones refused other users' tokens)
  authUrl: () => env("FOURSQUARE_AUTH_URL") ?? "https://app.foursquare.com/oauth2/authenticate",
  tokenUrl: () => env("FOURSQUARE_TOKEN_URL") ?? "https://app.foursquare.com/oauth2/access_token",
  clientId: () => env("FOURSQUARE_CLIENT_ID") ?? "",
  clientSecret: () => env("FOURSQUARE_CLIENT_SECRET") ?? "",
  redirectUri: () => `${siteUrl()}${OAUTH_CALLBACK_PATH}`,   // must match the callback registered with Foursquare
  // Places API service key: the fallback for place details when the member's own token is rate-limited or out of
  // premium quota (the member's token is always tried first)
  placesKey: () => key("FOURSQUARE_PLACES_API_KEY") ?? "",
  placesBase: () => env("FOURSQUARE_PLACES_API_BASE") ?? "https://places-api.foursquare.com",
  placesVersion: "2025-06-17",
  venueDetails: () => setting<boolean>("foursquare.venue_details"),
  /** Places search sorted by rating with Pro (free-tier) fields only; a hard monthly cap shared by every member. */
  version: "20261101",   // v2 API version date (responses as of this date)
};

/** Published per-token hourly limits by top-level endpoint group (X-RateLimit-Limit overrides when present). */
export const GROUP_LIMITS: Record<string, number> = { users: 500, lists: 1000, venues: 500, geo: 1200, places: 500 };
export const DEFAULT_LIMIT = 500;
export const RATE_BUFFER = 0.1; // keep 10% of every hourly budget unused

// Selection rules
export const BEST_MIN_RATING = 8.8;   // "Best of …" lists + auto-save
export const MIN_RATING_SIGNALS = 10; // Top places: strictly more than this many ratings
export const BEST_MIN_SIGNALS = 8;    // "Best of …": at least this many ratings (inclusive)
export const LIST_CAP = 200;          // Foursquare list size cap
export const MAP_MIN_RATING = 9.1;    // saved places that count as "top" on the places map
export const TOP_MIN_RATING = 9.0;
/** Favorites score (rating-free): endorsements from followed lists, your likes/saves/visits and popularity.
 * Foursquare only returns ratings through paid venue details, so this is what ranks "best" by default. */
export const BEST_MIN_SCORE = 5;
export const TOP_MIN_SCORE = 7;
export const TOP_LIST_SIZE = 200;
export const TOP_LIST_NAME = "Best of My Saved Places";
export const WORLD_LIST_NAME = "Best of the World";
export const WORLD_LIST_SIZE = 200;

// Free endpoints that sometimes answer 402 credits_exhausted (saving to "Saved"): one probe per window,
// backing off 1 h → 2 h → … → 24 h; reset on the first success.
export const CREDIT_RETRY_KINDS = new Set(["save_venue", "venue_details"]);
export const CREDIT_BACKOFF_MIN = 3600;
export const CREDIT_BACKOFF_MAX = 86400;

/** OpenStreetMap (Nominatim) polygons: the fallback for regions when geoBoundaries publishes none. */
/** Open reference data for collections: Wikidata (UNESCO sites, national parks) and OpenStreetMap Overpass (state parks). */
export const WIKIDATA_SPARQL = () => setting("services.wikidata");
export const OVERPASS = () => setting("services.overpass");
export const OSM_SEARCH = () => setting("services.nominatim");
export const BOUNDARIES_META = () =>
  setting("services.geoboundaries");

/** App secret (Better Auth, share links, encrypted email). Required on Vercel. */
export function secret(): string {
  const s = env("BETTER_AUTH_SECRET");
  if (s) return s;
  if (env("VERCEL")) throw new Error("BETTER_AUTH_SECRET is not set");
  return "development-secret-not-for-production-use-0000";
}

