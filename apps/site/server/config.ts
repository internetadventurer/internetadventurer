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
 * furniture is arranged by whoever lives there (settings). Settings are never read from the environment. setting() is
 * synchronous: the values are cached per server for 30 seconds and loaded at the start of every request (load()), so
 * call sites don't change shape. Tests and the deploy-time prerender set values for their own process with override().
 */
import { env } from "./env.js";

type Type = "string" | "url" | "int" | "number" | "bool" | "email" | "sender" | "path" | "repo";
type Def = { key: string; group: string; label: string; help: string; type: Type; default: string | number | boolean;
  min?: number; max?: number };

const GROUPS = [
  { id: "site", label: "Public site", help: "What signed-out visitors can see." },
  { id: "email", label: "Email", help: "How the site's mail looks to people who get it." },
  { id: "map", label: "Map", help: "Self-hosted Protomaps tiles. The map style (OpenFreeMap, Protomaps, Mapbox) is chosen under Map." },
  { id: "limits", label: "Limits and safety", help: "Caps on paid services and how traffic is limited." },
  { id: "foursquare", label: "Foursquare", help: "Optional Foursquare features." },
  { id: "services", label: "Open data services", help: "Point these at your own copies (Nominatim, Overpass, Firecrawl) when you self-host." },
  { id: "ops", label: "Operations", help: "Where the data jobs run." },
  { id: "features", label: "Feature switches", help: "Feature-first data uses, off by default (the site runs defensible first), each with its own switch (Admin › Data › Feature switches shows what each stores and can purge it). Links out, open data and members' own data are always on." },
  { id: "ai", label: "AI", help: "AI trip research with Claude, every answer citing open sources; jobs move to the Mac ops app when it runs." },
  { id: "cleanup", label: "Clean-up", help: "What the monthly clean-up keeps in normal mode. Low-cost and minimal modes keep only the bare minimum whatever these say." },
] as const;

const SETTINGS: Def[] = [
  { key: "site.disabled", group: "site", label: "Disable the public site", help: "Signed-out visitors see only the logo, every public page sends them back to it, and search engines are shut out. Approved members sign in at /authentication/login and use everything as usual. Takes effect within about a minute.", type: "bool", default: false },
  { key: "email.domain", group: "email", label: "Sending domain", help: "The domain verified with Resend; mail comes from help@ this domain unless a sender is set.", type: "string", default: "internetadventurer.com" },
  { key: "email.from", group: "email", label: "Sender", help: "Name and address, e.g. Internet Adventurer <help@internetadventurer.com>. Empty: help@ the sending domain.", type: "sender", default: "" },
  { key: "email.reply_to", group: "email", label: "Reply-to address", help: "Where replies go. Empty: the sender.", type: "email", default: "" },
  { key: "email.contact", group: "email", label: "Contact form goes to", help: "Where messages from the contact page are sent. Empty: help@ the sending domain.", type: "email", default: "" },
  { key: "map.tiles_path", group: "map", label: "Protomaps tiles", help: "Path of the planet file the site serves from the primary bucket's tiles/ folder, e.g. /tiles/planet.pmtiles. Empty: Protomaps is not offered.", type: "path", default: "" },
  { key: "limits.google_places_daily", group: "limits", label: "Google Places requests a day", help: "Stops the free Google Places ID lookups for the day at this count (a guard against runaway use; they cost nothing).", type: "int", default: 20000, min: 0, max: 1_000_000 },
  { key: "limits.firecrawl_weekly_credits", group: "limits", label: "Firecrawl credits a week", help: "Research stops for the week at this many credits.", type: "int", default: 240, min: 0, max: 100_000 },
  { key: "limits.climate_daily", group: "limits", label: "Climate lookups a day", help: "Places whose climate normals are fetched from Open-Meteo each day (each lookup reads five years of daily weather). 0 stops new lookups.", type: "int", default: 30, min: 0, max: 2000 },
  { key: "limits.burst_per_minute", group: "limits", label: "Burst guard (requests a minute)", help: "Requests a minute on one server that switch on low-cost mode at once.", type: "int", default: 3000, min: 100, max: 1_000_000 },
  { key: "limits.rate_limit_scale", group: "limits", label: "Rate-limit scale", help: "Multiplies every per-address rate limit (2 doubles them, 0.5 halves them).", type: "number", default: 1, min: 0.1, max: 100 },
  { key: "foursquare.venue_details", group: "foursquare", label: "Fetch full venue details", help: "One extra Foursquare call per new place (hours, price, photos count). Uses more of the API quota.", type: "bool", default: false },
  { key: "services.nominatim", group: "services", label: "Nominatim (place search)", help: "OpenStreetMap search endpoint.", type: "url", default: "https://nominatim.openstreetmap.org/search" },
  { key: "services.overpass", group: "services", label: "Overpass", help: "OpenStreetMap query endpoint.", type: "url", default: "https://overpass-api.de/api/interpreter" },
  { key: "services.wikidata", group: "services", label: "Wikidata SPARQL", help: "Wikidata query endpoint (WDQS v2, the QLever backend; v1 at query.wikidata.org ends in June 2027).", type: "url", default: "https://query-next.wikidata.org/sparql" },
  { key: "services.geoboundaries", group: "services", label: "geoBoundaries", help: "Country boundaries metadata; {iso3} is replaced by the country code.", type: "url", default: "https://www.geoboundaries.org/api/current/gbOpen/{iso3}/ALL/" },
  { key: "services.worldbank", group: "services", label: "World Bank API", help: "World Development Indicators API (CC BY 4.0).", type: "url", default: "https://api.worldbank.org/v2" },
  { key: "services.factbook", group: "services", label: "World Factbook archive", help: "Raw files of the final CIA World Factbook edition (factbook.json on GitHub).", type: "url", default: "https://raw.githubusercontent.com/factbook/factbook.json" },
  { key: "services.factbook_api", group: "services", label: "World Factbook archive (index)", help: "The archive's repository API, for its file list and the commit facts are pinned to.", type: "url", default: "https://api.github.com/repos/factbook/factbook.json" },
  { key: "services.census_geocoder", group: "services", label: "US Census Geocoder", help: "Address to coordinates and census geographies, for the street lookup (public domain).", type: "url", default: "https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress" },
  { key: "services.fema_nfhl", group: "services", label: "FEMA flood zones", help: "The National Flood Hazard Layer's flood hazard zones (an ArcGIS layer), for the street lookup.", type: "url", default: "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28" },
  { key: "services.hifld_electric", group: "services", label: "Electric service territories", help: "HIFLD's electric retail service territories (an ArcGIS layer; NASA's copy since HIFLD Open closed), for the street lookup.", type: "url", default: "https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/26" },
  { key: "services.hifld_gas", group: "services", label: "Gas service territories", help: "HIFLD's natural gas service territories (an ArcGIS layer), for the street lookup.", type: "url", default: "https://maps.nccs.nasa.gov/mapping/rest/services/hifld_open/energy/FeatureServer/29" },
  { key: "services.epa_water", group: "services", label: "Water system boundaries", help: "EPA's community water system service areas (an ArcGIS layer), for the street lookup.", type: "url", default: "https://services.arcgis.com/cJ9YHowT8TU7DUyn/ArcGIS/rest/services/Water_System_Boundaries/FeatureServer/0" },
  { key: "services.fbi_cde", group: "services", label: "FBI Crime Data Explorer API", help: "Police agencies and the crime they report (needs DATA_GOV_API_KEY), for the street lookup.", type: "url", default: "https://api.usa.gov/crime/fbi/cde" },
  { key: "services.osm_api", group: "services", label: "OpenStreetMap API", help: "For linked members' changeset counts.", type: "url", default: "https://api.openstreetmap.org/api/0.6" },
  { key: "services.wikidata_api", group: "services", label: "Wikidata API", help: "For linked members' edit counts.", type: "url", default: "https://www.wikidata.org/w/api.php" },
  { key: "services.openmeteo", group: "services", label: "Open-Meteo (historical weather)", help: "Daily weather archive used for climate normals and the best time to go (CC BY 4.0).", type: "url", default: "https://archive-api.open-meteo.com/v1/archive" },
  { key: "services.nager", group: "services", label: "Nager.Date (public holidays)", help: "Public holidays by country and year, for dated trip plans.", type: "url", default: "https://date.nager.at/api/v3" },
  { key: "services.whosonfirst", group: "services", label: "Who's On First", help: "Boundary files for neighbourhoods and cities (licence per source).", type: "url", default: "https://data.whosonfirst.org" },
  { key: "services.open_meteo", group: "services", label: "Open-Meteo forecast", help: "Weekend weather for suggestions (no key; nothing stored).", type: "url", default: "https://api.open-meteo.com/v1/forecast" },
  { key: "services.firecrawl", group: "services", label: "Firecrawl", help: "Firecrawl API (self-hosted Firecrawl works too).", type: "url", default: "https://api.firecrawl.dev" },
  { key: "services.openholidays", group: "services", label: "OpenHolidays API (school holidays)", help: "School holidays by country and region, for dated trip plans (ODbL; see Admin › Sources).", type: "url", default: "https://openholidaysapi.org" },
  { key: "services.wikivoyage", group: "services", label: "Wikivoyage API", help: "MediaWiki API of the travel guide, for the names and places of a destination's listings (linked, CC BY-SA).", type: "url", default: "https://en.wikivoyage.org/w/api.php" },
  { key: "services.anthropic", group: "services", label: "Anthropic API", help: "Claude Messages API, for the planner's first-draft agenda (needs ANTHROPIC_API_KEY).", type: "url", default: "https://api.anthropic.com" },
  { key: "features.stored_ratings", group: "features", label: "Stored Foursquare ratings", help: "Ratings, rating counts, price and popularity on members' places, in best-of lists, scores, maps and exports. Off: hidden everywhere at once and no more fetched.", type: "bool", default: false },
  { key: "features.places_discovery", group: "features", label: "Foursquare Places discovery", help: "Rating-sorted Places searches around members' cities, kept as discovered lists. Off: no more searches, and discovered lists stop showing and counting.", type: "bool", default: false },
  { key: "features.scraped_catalogs", group: "features", label: "Web research of third-party catalogs", help: "The weekly research run's sticker catalog and ranking checks. Off: those jobs stop; health checks and Wikipedia fills continue.", type: "bool", default: false },
  { key: "features.fsq_friend_graph", group: "features", label: "Foursquare friend graph", help: "Friends from Foursquare and where you went together (other people's data, through your account). Off: the Friends page and its data are hidden; our own circles replace it.", type: "bool", default: false },
  { key: "features.google_details", group: "features", label: "Google place details", help: "Defined for later, not built: hours, photos and ratings from Google Places beyond place ids.", type: "bool", default: false },
  { key: "features.editorial_copies", group: "features", label: "Copied editorial lists", help: "Defined for later, not built: full best-of lists copied from publishers (beyond links and open facts).", type: "bool", default: false },
  { key: "features.ai_third_party", group: "features", label: "AI summaries of third-party pages", help: "Defined for later, not built: AI summaries of blogs and guides beyond open sources.", type: "bool", default: false },
  { key: "auth.foursquare_signup", group: "site", label: "Allow sign-up with Foursquare", help: "Off: accounts are created with an email and password, and Foursquare is connected afterwards to import. On: Foursquare can also create accounts (older behaviour).", type: "bool", default: false },
  { key: "ai.monthly_usd", group: "ai", label: "AI monthly cap (USD)", help: "AI trip research stops for the month at this spend. 0 turns cloud AI off (the Mac ops app can still run it locally).", type: "number", default: 20, min: 0, max: 1000 },
  { key: "ai.member_daily_calls", group: "ai", label: "AI requests per member per day", help: "How many AI drafts, labels and suggestions one member can ask for in a day. 0 means no daily limit (the monthly cap still holds).", type: "number", default: 20, min: 0, max: 1000 },
  { key: "ai.model", group: "ai", label: "AI model", help: "The Claude model the planner's first-draft agenda uses.", type: "string", default: "claude-sonnet-5-5" },
  { key: "ai.input_usd_per_mtok", group: "ai", label: "AI input price (USD per million tokens)", help: "The model's list price for input, used to meter spend against the monthly cap.", type: "number", default: 3, min: 0, max: 1000 },
  { key: "ai.output_usd_per_mtok", group: "ai", label: "AI output price (USD per million tokens)", help: "The model's list price for output, used to meter spend against the monthly cap.", type: "number", default: 15, min: 0, max: 1000 },
  { key: "ai.web_search_usd_per_1000", group: "ai", label: "AI web search price (USD per 1,000 searches)", help: "What the model's web search costs, used by Discover to meter research against the monthly cap.", type: "number", default: 10, min: 0, max: 1000 },
  { key: "cleanup.monthly", group: "cleanup", label: "Monthly clean-up", help: "Remove stale resources on the 1st of each month (deployments, backups past retention, old caches, CI runs, database branches) and email a report.", type: "bool", default: true },
  { key: "cleanup.keep_deployments", group: "cleanup", label: "Deployments to keep", help: "The live deployment plus this many minus one to roll back to.", type: "int", default: 10, min: 2, max: 100 },
  { key: "cleanup.preview_days", group: "cleanup", label: "Preview deployments, days", help: "Preview deployments older than this go.", type: "int", default: 14, min: 0, max: 365 },
  { key: "cleanup.cache_days", group: "cleanup", label: "Offline copies, days", help: "Offline-mode copies of pages nobody has read for this long go (they come back on the next read).", type: "int", default: 30, min: 1, max: 365 },
  { key: "cleanup.ci_days", group: "cleanup", label: "CI runs, days", help: "Finished GitHub Actions runs older than this go (the newest five of each workflow stay).", type: "int", default: 30, min: 1, max: 400 },
  { key: "cleanup.branch_days", group: "cleanup", label: "Database branches, days", help: "Database branches other than the main one older than this go.", type: "int", default: 7, min: 0, max: 365 },
  { key: "services.strava_oauth", group: "services", label: "Strava sign-in", help: "Strava's OAuth address (authorize and token live under it), for members linking Strava to import activities.", type: "url", default: "https://www.strava.com/oauth" },
  { key: "services.strava_api", group: "services", label: "Strava API", help: "Strava's API, read for linked members' activities and their GPS streams.", type: "url", default: "https://www.strava.com/api/v3" },
  { key: "limits.strava_activities", group: "limits", label: "Strava activities a sync", help: "Activities read per sync of one linked Strava account (two requests each, under Strava's 100 requests per 15 minutes); the rest follow at the next sync.", type: "int", default: 30, min: 1, max: 45 },
  { key: "ops.repository", group: "ops", label: "Operations repository", help: "owner/name of the public GitHub repository the data jobs run from (Vercel Sandbox clones it at the deployed commit).", type: "repo", default: "internetadventurer/internetadventurer" },
  { key: "jobs.sandbox", group: "ops", label: "Run data jobs in Vercel Sandbox", help: "Paid compute: open places enrichment, the worldwide Foursquare open places import and Protomaps tiles run monthly in Vercel Sandbox. Off: they don't run (start them by hand from a Mac with ops/jobs/).", type: "bool", default: false },
  { key: "jobs.monthly_usd", group: "ops", label: "Data jobs monthly cap (USD)", help: "A job starts only if its worst case fits under this; each run settles to its real length when it ends. All three together can cost at most about $10 a month; real runs are usually well under that.", type: "number", default: 10, min: 0, max: 200 },
];
const BY_KEY = new Map(SETTINGS.map((d) => [d.key, d]));

/** One environment variable: what it's for, who provides it, where to create it and the deploy guide's step for it.
 * This list is canonical: docs/environment.md is generated from it (scripts/env-doc.ts) and tests/env.test.ts fails when
 * the code reads a name that isn't here or in RUNTIME_ENV. Names only ever leave the server, never values. */
export type EnvVar = {
  name: string; kind: "secret" | "boot"; group: string; why: string; required?: boolean;
  from: string;                     // who provides the value
  how?: string;                     // where to create or rotate it (a vendor page); none for values you make yourself
  guide: string;                    // the doc and step that create it, relative to docs/
  targets: "production" | "production and preview";
  planned?: boolean;                // declared for an integration that nothing reads yet
};
/** The steps live in the operations repository's deploy-from-zero guide. */
const D = "https://github.com/internetadventurer/internetadventurer/blob/main/ops/docs/deploy-from-zero.md#";
const G = { db: `${D}6-the-database-neon-through-vercel`, boot: `${D}7-boot-settings-and-the-first-secrets`, storage: `${D}8-storage-and-backups-cloudflare-r2`,
  email: `${D}9-email-resend-through-vercel`, fsq: `${D}10-sign-in-foursquare`, more: `${D}12-every-integration-in-order`, self: "https://github.com/internetadventurer/internetadventurer/blob/main/ops/docs/self-hosting.md" } as const;

/** The environment: secrets and boot settings, by what they're for. */
export const ENVIRONMENT: EnvVar[] = [
  { name: "DATABASE_URL", kind: "boot", group: "core", why: "the database (pooled)", required: true, from: "the Neon integration (Vercel Marketplace)", how: "https://vercel.com/marketplace/neon", guide: G.db, targets: "production and preview" },
  { name: "DATABASE_URL_UNPOOLED", kind: "boot", group: "core", why: "database migrations (direct connection)", from: "the Neon integration (Vercel Marketplace)", how: "https://vercel.com/marketplace/neon", guide: G.db, targets: "production and preview" },
  { name: "BETTER_AUTH_URL", kind: "boot", group: "core", why: "the site's own address (sign-in callbacks, links in mail)", required: true, from: "you: the site's address, e.g. https://internetadventurer.com", guide: G.boot, targets: "production" },
  { name: "OWNER_EMAIL", kind: "boot", group: "core", why: "who becomes the administrator on first sign-in", required: true, from: "you: the administrator's address", guide: G.boot, targets: "production" },
  { name: "BETTER_AUTH_SECRET", kind: "secret", group: "core", why: "signs sessions; also seals members' federation keys", required: true, from: "you: openssl rand -base64 32", guide: G.boot, targets: "production and preview" },
  { name: "CRON_SECRET", kind: "secret", group: "core", why: "the scheduler's password (Vercel Cron sends it; so do the operations jobs)", required: true, from: "you: openssl rand -base64 32", guide: G.boot, targets: "production and preview" },
  { name: "QUEUE_MODE", kind: "boot", group: "core", why: "background work: unset on Vercel (Vercel Queues); \"local\" elsewhere (the database queue)", from: "the container image (self-hosted only)", guide: G.self, targets: "production" },
  { name: "FOURSQUARE_CLIENT_ID", kind: "secret", group: "foursquare", why: "Foursquare sign-in", required: true, from: "Foursquare developer console", how: "https://foursquare.com/developers/home", guide: G.fsq, targets: "production and preview" },
  { name: "FOURSQUARE_CLIENT_SECRET", kind: "secret", group: "foursquare", why: "Foursquare sign-in", required: true, from: "Foursquare developer console", how: "https://foursquare.com/developers/home", guide: G.fsq, targets: "production and preview" },
  { name: "FOURSQUARE_WEBHOOK_SECRET", kind: "secret", group: "foursquare", why: "real-time check-in pushes", from: "Foursquare developer console (push settings)", how: "https://foursquare.com/developers/home", guide: G.fsq, targets: "production and preview" },
  { name: "FOURSQUARE_PLACES_API_KEY", kind: "secret", group: "foursquare", why: "the paid Places API (optional; paid calls stay off until Admin › Data › Paid APIs)", from: "Foursquare developer console (service API key)", how: "https://foursquare.com/developers/home", guide: G.fsq, targets: "production and preview" },
  { name: "RESEND_API_KEY", kind: "secret", group: "email", why: "sending mail", required: true, from: "the Resend integration (Vercel Marketplace)", how: "https://vercel.com/marketplace/resend", guide: G.email, targets: "production and preview" },
  { name: "S3_ACCESS_KEY_ID", kind: "secret", group: "storage", why: "the primary bucket", required: true, from: "Cloudflare R2: an Object Read & Write token for the primary bucket only", how: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens", guide: G.storage, targets: "production and preview" },
  { name: "S3_SECRET_ACCESS_KEY", kind: "secret", group: "storage", why: "the primary bucket", required: true, from: "Cloudflare R2: the same token", how: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens", guide: G.storage, targets: "production and preview" },
  { name: "BACKUP_S3_ACCESS_KEY_ID", kind: "secret", group: "storage", why: "the backup bucket (its own token)", from: "Cloudflare R2: a second token, for the backup bucket only", how: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens", guide: G.storage, targets: "production" },
  { name: "BACKUP_S3_SECRET_ACCESS_KEY", kind: "secret", group: "storage", why: "the backup bucket (its own token)", from: "Cloudflare R2: the same second token", how: "https://dash.cloudflare.com/?to=/:account/r2/api-tokens", guide: G.storage, targets: "production" },
  { name: "GOOGLE_CLIENT_ID", kind: "secret", group: "extras", why: "saving exports to Google Drive", from: "Google Cloud: OAuth client ID (web application)", how: "https://console.cloud.google.com/apis/credentials", guide: G.more, targets: "production and preview" },
  { name: "GOOGLE_PLACES_API_KEY", kind: "secret", group: "extras", why: "matching places to Google place IDs (paid calls stay off until Admin › Data › Paid APIs)", from: "Google Cloud: API key restricted to Places API (New)", how: "https://console.cloud.google.com/apis/credentials", guide: G.more, targets: "production and preview" },
  { name: "MAPBOX_PUBLIC_TOKEN", kind: "secret", group: "map", why: "Mapbox map styles (a public pk. token restricted to the site's URL)", from: "Mapbox access tokens", how: "https://console.mapbox.com/account/access-tokens/", guide: G.more, targets: "production" },
  { name: "MAPBOX_SECRET_TOKEN", kind: "secret", group: "map", why: "Mapbox search from the server (never sent to browsers)", from: "Mapbox access tokens", how: "https://console.mapbox.com/account/access-tokens/", guide: G.more, targets: "production" },
  { name: "FIRECRAWL_API_KEY", kind: "secret", group: "extras", why: "web research for places", from: "Firecrawl API keys", how: "https://www.firecrawl.dev/app/api-keys", guide: G.more, targets: "production and preview" },
  { name: "DATA_GOV_API_KEY", kind: "secret", group: "extras", why: "the street lookup's police agency (FBI Crime Data Explorer); without it that answer is left out", from: "api.data.gov (free, email only)", how: "https://api.data.gov/signup/", guide: G.more, targets: "production and preview" },
  { name: "NPS_API_KEY", kind: "secret", group: "extras", why: "US National Park Service data: fees, passes, hours and alerts for every park", from: "nps.gov developer (free, email only)", how: "https://www.nps.gov/subjects/developer/get-started.htm", guide: G.more, targets: "production and preview" },
  { name: "OPENTRIPMAP_API_KEY", kind: "secret", group: "extras", why: "ranked attractions from OpenTripMap", from: "OpenTripMap (free account, key on your profile)", how: "https://dev.opentripmap.com", guide: G.more, targets: "production and preview", planned: true },
  { name: "OSM_CLIENT_ID", kind: "secret", group: "contributors", why: "members link their OpenStreetMap account", from: "OpenStreetMap OAuth 2 application (confidential, scope read_prefs)", how: "https://www.openstreetmap.org/oauth2/applications", guide: G.more, targets: "production" },
  { name: "OSM_CLIENT_SECRET", kind: "secret", group: "contributors", why: "OpenStreetMap OAuth app secret", from: "the same OpenStreetMap application", how: "https://www.openstreetmap.org/oauth2/applications", guide: G.more, targets: "production" },
  { name: "WIKIMEDIA_CLIENT_ID", kind: "secret", group: "contributors", why: "members link their Wikimedia account for Wikidata", from: "Wikimedia OAuth 2.0 consumer (confidential, identity only)", how: "https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2", guide: G.more, targets: "production" },
  { name: "WIKIMEDIA_CLIENT_SECRET", kind: "secret", group: "contributors", why: "Wikimedia OAuth consumer secret", from: "the same Wikimedia consumer", how: "https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2", guide: G.more, targets: "production" },
  { name: "STRAVA_CLIENT_ID", kind: "secret", group: "imports", why: "members link Strava to import their activities as points", from: "Strava API application", how: "https://www.strava.com/settings/api", guide: G.more, targets: "production" },
  { name: "STRAVA_CLIENT_SECRET", kind: "secret", group: "imports", why: "Strava API application secret", from: "the same Strava application", how: "https://www.strava.com/settings/api", guide: G.more, targets: "production" },
  { name: "ANTHROPIC_API_KEY", kind: "secret", group: "extras", why: "AI trip drafts with Claude, under the monthly cap in Admin › Settings › AI", from: "Claude Console API key (set a matching spend limit there too)", how: "https://console.anthropic.com/settings/keys", guide: G.more, targets: "production" },
  { name: "HF_TOKEN", kind: "secret", group: "ops", why: "the data jobs read Foursquare Open Source Places from Hugging Face", from: "Hugging Face read token (accept the dataset's terms once)", how: "https://huggingface.co/settings/tokens", guide: G.more, targets: "production" },
  { name: "WIKIDATA_BOT_USER", kind: "secret", group: "ops", why: "approved Wikidata contributions are made by our bot account (Admin › Sources › Contributions)", from: "the bot password's login name, Account@botname", how: "https://www.wikidata.org/wiki/Special:BotPasswords", guide: G.more, targets: "production" },
  { name: "WIKIDATA_BOT_PASSWORD", kind: "secret", group: "ops", why: "the password for WIKIDATA_BOT_USER (grants: edit existing pages, create and edit pages; nothing else)", from: "Special:BotPasswords on Wikidata", how: "https://www.wikidata.org/wiki/Special:BotPasswords", guide: G.more, targets: "production" },
  { name: "NOMINATIM_EMAIL", kind: "secret", group: "ops", why: "the data jobs identify themselves to OpenStreetMap Nominatim, as its usage policy asks", from: "an email address for the operator", how: "https://operations.osmfoundation.org/policies/nominatim/", guide: G.more, targets: "production" },
  { name: "GITHUB_TOKEN", kind: "secret", group: "ops", why: "source in backups", from: "GitHub fine-grained token (Contents read), from the machine account", how: "https://github.com/settings/personal-access-tokens", guide: G.more, targets: "production" },
  { name: "VERCEL_API_TOKEN", kind: "secret", group: "ops", why: "builds, domains and billed spend in Admin (Vercel only)", from: "Vercel token, read-only, scoped to the team", how: "https://vercel.com/account/settings/tokens", guide: G.more, targets: "production and preview" },
  { name: "VERCEL_CLEANUP_TOKEN", kind: "secret", group: "ops", why: "the clean-up removing old Vercel deployments (full access, this team only; Vercel only)", from: "Vercel token, full access, scoped to the team", how: "https://vercel.com/account/settings/tokens", guide: G.more, targets: "production" },
  { name: "NEON_API_KEY", kind: "secret", group: "ops", why: "the clean-up removing old Neon branches (Neon only)", from: "Neon API key (open the Neon console from Vercel › Storage)", how: "https://neon.com/docs/manage/api-keys", guide: G.more, targets: "production and preview" },
];

/** Names the code reads that aren't keys: set by the platform or an integration, or only used locally, in tests or by the CLI.
 * Never set these in production unless the line says so. */
export const RUNTIME_ENV: { name: string; set_by: "Vercel" | "Kubernetes" | "an integration" | "local development" | "the tests" | "the ia CLI"; why: string }[] = [
  ...["VERCEL", "VERCEL_ENV", "VERCEL_URL", "VERCEL_DEPLOYMENT_ID", "VERCEL_GIT_COMMIT_SHA", "VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_REPO_SLUG", "VERCEL_PROJECT_ID", "VERCEL_TEAM_ID", "VERCEL_OIDC_TOKEN"]
    .map((name) => ({ name, set_by: "Vercel" as const, why: "system variable Vercel sets on every deployment" })),
  { name: "NODE_ENV", set_by: "Vercel", why: "production on every deployment and in the container; turns on the strict checks for members' own storage addresses" },
  { name: "KUBERNETES_SERVICE_HOST", set_by: "Kubernetes", why: "tells the self-hosted container it runs in a cluster" },
  { name: "KUBERNETES_SERVICE_PORT", set_by: "Kubernetes", why: "the same" },
  { name: "PORT", set_by: "local development", why: "the port server/node.ts listens on (default 3000; the container sets it)" },
  { name: "NEON_PROJECT_ID", set_by: "an integration", why: "the Neon integration sets it; the Neon clean-up reads it with NEON_API_KEY" },
  { name: "RESEND_EMAIL_DOMAIN", set_by: "an integration", why: "the Resend integration sets it; copied into Settings › Email once, then ignored" },
  { name: "API_PORT", set_by: "local development", why: "the API's port behind Vite in mise run dev (default 8001)" },
  { name: "DB_POOL_MAX", set_by: "local development", why: "connections per server process (default 5); raise it when self-hosting with few processes" },
  { name: "QUEUE_AUTORUN", set_by: "local development", why: "run queue messages in-process (dev and tests)" },
  { name: "VERCEL_TOKEN", set_by: "local development", why: "self-hosted or local only: starts the data jobs in Vercel Sandbox, with VERCEL_TEAM_ID and VERCEL_PROJECT_ID set by hand; on Vercel the function's OIDC token does it" },
  { name: "S3_ENDPOINT", set_by: "local development", why: "seeds the local S3 store's address (compose and tests); production sets storage in Admin › Backups › Storage" },
  { name: "S3_BUCKET", set_by: "local development", why: "the same, for the bucket name" },
  { name: "S3_REGION", set_by: "local development", why: "the same, for the region" },
  { name: "MAIL_CAPTURE", set_by: "the tests", why: "keep mail in memory instead of sending it" },
  { name: "FED_ORIGIN", set_by: "the tests", why: "a second federation server's address in the federation tests" },
  { name: "FED_ALLOW_PRIVATE", set_by: "the tests", why: "let federation reach private addresses (test servers on localhost)" },
  { name: "PHOTOS_ALLOW_PRIVATE", set_by: "the tests", why: "let photo libraries be on private addresses (test servers on localhost)" },
  { name: "FOURSQUARE_API_BASE", set_by: "the tests", why: "point the Foursquare client at the fake server" },
  { name: "FOURSQUARE_AUTH_URL", set_by: "the tests", why: "the same, for sign-in" },
  { name: "FOURSQUARE_TOKEN_URL", set_by: "the tests", why: "the same, for tokens" },
  { name: "FOURSQUARE_PLACES_API_BASE", set_by: "the tests", why: "the same, for the Places API" },
  { name: "GOOGLE_PLACES_URL", set_by: "the tests", why: "point the Google Places client at the fake server" },
  { name: "NPM_REGISTRY_URL", set_by: "the tests", why: "point the dependency freshness check at the fake server" },
  { name: "PYPI_URL", set_by: "the tests", why: "the same, for PyPI" },
  { name: "IA_URL", set_by: "the ia CLI", why: "the site the ia command talks to (default https://internetadventurer.com)" },
  { name: "IA_TOKEN", set_by: "the ia CLI", why: "an admin CLI token instead of the keychain" },
  { name: "IA_REMOTE", set_by: "the ia CLI", why: "the git remote ia ship pushes to (default origin)" },
];
type Stored = Record<string, string | number | boolean>;
let memo: { at: number; values: Stored } | null = null;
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
  if (d.type === "repo" && !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(s)) throw bad("owner/name, e.g. internetadventurer/internetadventurer");
  if (d.key === "email.domain" && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) throw bad("a domain like internetadventurer.com");
  return s;
}

/** Load the settings into this server's cache (at most every 30 seconds). */
export function load(force = false): Promise<void> {
  if (!force && memo && Date.now() - memo.at < 30_000) return Promise.resolve();
  loading ??= (async () => {
    try {
      const { stateGet } = await import("./features/settings.js");
      memo = { at: Date.now(), values: await stateGet<Stored>("config", {}) };
    } finally { loading = null; }
  })();
  return loading;
}

/** In-process overrides, never saved (the deploy-time prerender turns rate limits off for itself). */
const overrides = new Map<string, string | number | boolean>();
/** @public (scripts/snapshot.ts) Override a setting in this process only. */
export const override = (key: string, value: string | number | boolean) => { if (!BY_KEY.has(key)) throw new Error(`unknown setting ${key}`); overrides.set(key, value); };

/** A setting's current value: overridden in this process, else saved in Admin › Settings, else its default. */
export function setting<T extends string | number | boolean = string>(key: string): T {
  const d = BY_KEY.get(key);
  if (!d) throw new Error(`unknown setting ${key}`);
  if (overrides.has(key)) return overrides.get(key) as T;
  return (memo && key in memo.values ? memo.values[key] : d.default) as T;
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

/** Everything for Admin › Settings: settings with their source, and the environment by name (set or not, never a value). */
export async function overview() {
  await load();
  const values = memo?.values ?? {};
  const settings = SETTINGS.map((d) => ({ key: d.key, group: d.group, label: d.label, help: d.help, type: d.type, default: d.default, min: d.min, max: d.max,
    value: d.key in values ? values[d.key] : d.default, source: d.key in values ? "admin" : "default" }));
  const environment = ENVIRONMENT.map((e) => ({ name: e.name, kind: e.kind, group: e.group, why: e.why, required: Boolean(e.required), set: Boolean(env(e.name)),
    from: e.from, how: e.how ?? null, planned: Boolean(e.planned) }));
  return { groups: GROUPS, settings, environment };
}
