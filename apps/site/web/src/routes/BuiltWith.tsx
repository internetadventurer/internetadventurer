import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Archive, Lock, Settings2, CalendarClock, Feather, Gauge, HardDrive, Moon, Search, Zap, Award, BookOpen, Bot, CalendarHeart, Compass, Database, Dices, FlaskConical, Globe2, Grid3x3, History, Layers, Map as MapIcon, Mountain, Route, ShieldCheck, Stamp, Users, Wine, Workflow } from "@lucide/solid";
import { get } from "~/lib/api";
import { compact, n } from "~/lib/utils";
import { PoweredByFoursquare } from "~/components/Legal";

type Item = { name: string; url: string; what: string; license?: string };

const FEATURES = [
  { icon: Globe2, title: "Atlas & globe", to: "/atlas", body: "Every country, region, province and county you've been to, on real boundaries, with the best places you've seen and the ones still waiting." },
  { icon: BookOpen, title: "Your story", to: "/story", body: "Eras cut by where you lived, places and cities you loved, favourites by era, trends, and how you compare with other explorers." },
  { icon: Mountain, title: "Wonders", to: "/wonders", body: "National and state parks, UNESCO sites, wonders of the world, and the top 100 gardens, art museums and monuments, drilled down by country and state." },
  { icon: Compass, title: "Next journeys", to: "/journeys", body: "The top 50 regions left to explore, with every continent included. Plan a trip of one week to six months, with every stop explained." },
  { icon: Route, title: "Trips", to: "/trips", body: "Trips found in your history, with journals, photos, share links, and hand-offs to Google Maps (directions, or a My Maps layer)." },
  { icon: Award, title: "Best places", to: "/best", body: "Your favourites, scored from your visits, likes and lists, published back to Foursquare as lists if you want them there." },
  { icon: Award, title: "Progress", to: "/progress", body: "Your explorer level from Local explorer to Legend, milestones from your first country to all of them, and badges for how you stand in the community." },
  { icon: Wine, title: "Tastes", to: "/tastes", body: "Legendary hotels, celebrated restaurants, famous bars, nightlife, theme parks, promenades and culture, plus the best of each in your own cities." },
  { icon: Dices, title: "Games", to: "/games", body: "Spin the globe, Place of the day, Guess where and Higher or lower; live races with friends, challenges, streaks and daily boards." },
  { icon: Stamp, title: "Passport", to: "/passport", body: "A stamp for every country on the day you first arrived, and a residence page for every home." },
  { icon: CalendarHeart, title: "Year in review", to: "/year", body: "Any year as a story: the numbers, the firsts, the farthest you got, your favourites and your trips." },
  { icon: History, title: "Time machine", to: "/time-machine", body: "Press play and watch every place light up on the map, day by day." },
  { icon: CalendarClock, title: "On this day", to: "/day", body: "Any day replayed: the cities, every place in local time, and a play button that walks the route as the clock runs." },
  { icon: Grid3x3, title: "Bingo & quests", to: "/bingo", body: "A travel bingo card that fills itself in, and a bronze-to-platinum quest for every collection." },
  { icon: FlaskConical, title: "Labs", to: "/labs", body: "Experiments: your travel twin, your antipode and four corners of the world, and a postcard maker." },
  { icon: Archive, title: "Your archive", to: "/account", body: "A complete copy of everything you've imported, as each source sent it, plus your record as plain JSON, a PDF of your life in places, exports from every view, and an offline copy on your device." },
  { icon: Search, title: "Search everything", to: "/features", body: "Press ⌘K: places, neighborhoods, landmarks, explorers, lists and pages in one animated overlay, typos forgiven." },
  { icon: Users, title: "Community", to: "/community", body: "Leaderboards (countries, parks, wonders and more) and explorer levels, all opt-in, the community's best places, and public profiles. Aggregates only." },
];

const LEAN = [
  { icon: Gauge, title: "Cost modes", body: "Real bills plus a built-in meter, a forecast by provider, and a guard: past the billing threshold, on pace to overspend, or in a traffic spike the site switches to low-cost mode at once; at the budget, minimal. Vercel’s limit is the hard stop." },
  { icon: Database, title: "Offline mode", body: "Every page served is also saved to a durable cache on R2. If the database stops answering, the site stays up read-only from that copy, members stay signed in, and writes wait until it's back." },
  { icon: CalendarClock, title: "Fresh data, on record", body: "Every dataset and source we depend on (GeoNames, Natural Earth, Wikidata, OpenStreetMap, Overture, map tiles, backups) has an age, a shelf life and a one-click refresh." },
  { icon: Workflow, title: "ia, the ops command line", body: "Status, costs and low-cost mode, data refreshes, members, backups, checks and deploys from a terminal, over the same admin API with a personal token; or straight to the database when the app is down." },
  { icon: Zap, title: "Deploy-time snapshots", body: "Every deploy prerenders the public pages and writes JSON snapshots, so they load instantly and keep working if the API or database doesn't." },
  { icon: MapIcon, title: "Your choice of map", body: "OpenFreeMap by default, our own Protomaps planet (one file in our bucket, served from internetadventurer.com/tiles/ with byte ranges, so no map host sees who's looking), or Mapbox's vector styles. If tiles fail, maps fall back to OpenFreeMap on their own." },
  { icon: Moon, title: "A database that sleeps", body: "One scheduler tick every 30 minutes, with one shared deadline for all its jobs, so the database can scale to zero between them." },
  { icon: Feather, title: "Lean by default", body: "About 125 KB for the first load, maps and charts loaded only when shown, the schema squashed into one migration, and unused code that fails the build." },
  { icon: HardDrive, title: "Two buckets, two keys", body: "Everything the site uses lives in one bucket, recent backups included; backups kept for months go to a second, cheaper Infrequent Access bucket with its own key, so a leaked key never reaches both. Any S3-compatible store works. Backups move only after a check, each copy verified; Admin sees every byte with the saving per clean-up, and backups pause until a date or start fresh." },
];

LEAN.push(
  { icon: Settings2, title: "Settings in the admin, keys in the environment", body: "Every setting has a sensible default and is changed in the admin; only keys, client ids and the few boot settings live in the environment, shown by name, never by value. A getting-started checklist names exactly what's missing." },
  { icon: ShieldCheck, title: "Errors you can act on", body: "Every failure says what broke and what to do, with a reference that matches the server log (RFC 9457 problem details), whether it's the database, Foursquare, storage, a timeout or the network." },
  { icon: Lock, title: "A policy built from the services in use", body: "The Content-Security-Policy is computed from the services this deployment uses, with a stricter report-only successor whose reports land in Admin › Security." },
);
/** The end state we're building towards (the roadmap on /open/vision and the end-state architecture): planned, not yet live. */
const PLANNED: Item[] = [
  { name: "PostGIS location layer", url: "https://postgis.net", what: "Every member's raw points, stays and trips, private, with each stay resolved to an open place, a confidence and the member's override" },
  { name: "Multi-witness merge", url: "/open/vision", what: "A check-in, a GPS stop, a workout and photos from one hour become one visit with a confidence, each witness labelled by its source" },
  { name: "Cited answers", url: "/open/vision", what: "Ask your own archive; every answer links to the records behind it, and with no record there is no answer. Off unless you turn it on" },
  { name: "A published export schema", url: "/open/data", what: "GeoJSON and ActivityStreams, with an export that round-trips, so a life's places can be opened by anyone you hand them to" },
  { name: "Open place index", url: "https://opensource.foursquare.com/os-places/", what: "Our own conflation of Foursquare Open Source Places, Overture, OpenStreetMap and Wikidata, in Parquet in our bucket, with a concordance of ids" },
  { name: "Watch apps", url: "https://docs.expo.dev", what: "watchOS and Wear OS for check-ins and friends nearby, after the phone app" },
  { name: "MLX", url: "https://github.com/ml-explore/mlx", what: "A Mac ops app that runs open models on Apple silicon: resolving places, photo memory and recaps, at no cloud cost" },
  { name: "Open data API & archive", url: "https://opendatacommons.org", what: "What we resolve from open data and what members confirm, given back as a free API and a monthly archive, one layer per license" },
];

const STACK: { group: string; items: Item[] }[] = [
  { group: "Web app", items: [
    { name: "SolidJS 2", url: "https://www.solidjs.com", what: "Fine-grained reactive UI" },
    { name: "TanStack Router & Query", url: "https://tanstack.com", what: "Routing, data fetching and caching" },
    { name: "Tailwind CSS 4", url: "https://tailwindcss.com", what: "Styling and the light and dark themes" },
    { name: "PMTiles & Protomaps", url: "https://protomaps.com", what: "Our own planet map: one file in our bucket, served from our own origin with HTTP range requests" },
    { name: "MapLibre GL", url: "https://maplibre.org", what: "The globe, maps and the atlas" },
    { name: "Chart.js", url: "https://www.chartjs.org", what: "Charts" },
    { name: "flag-icons", url: "https://flagicons.lipis.dev", what: "Country flags, one small SVG per country, loaded only when shown" },
    { name: "Shiki", url: "https://shiki.style", what: "Code highlighted in the site's own colours, grammars loaded on first use" },
    { name: "Mermaid", url: "https://mermaid.js.org", what: "Diagrams in the docs, drawn only when a page has one" },
    { name: "Vite", url: "https://vite.dev", what: "Build tooling" },
  ] },
  { group: "Phone app", items: [
    { name: "Expo & React Native", url: "https://expo.dev", what: "The iPhone and Android app: sign in, check in nearby, and your check-ins, searchable; built and shipped with EAS" },
    { name: "Expo Router", url: "https://docs.expo.dev/router/introduction/", what: "Screens as files, with sign-in guarding the rest" },
    { name: "AuthSession & SecureStore", url: "https://docs.expo.dev/versions/latest/sdk/auth-session/", what: "OAuth 2.1 with PKCE in the system browser; tokens in the keychain or keystore" },
  ] },
  { group: "Open API", items: [
    { name: "OpenAPI 3.1", url: "https://spec.openapis.org/oas/v3.1.0", what: "One list of operations becomes the REST API, the reference, the MCP tools, the Postman collection and the client libraries" },
    { name: "Client libraries", url: "/platform/documentation#sdks", what: "Node.js, TypeScript, Python, PHP, Go, Ruby and curl, generated from the OpenAPI document" },
    { name: "Model Context Protocol", url: "https://modelcontextprotocol.io", what: "Every operation as a tool, so an assistant reads only what the member allowed" },
    { name: "OAuth 2.1 & Standard Webhooks", url: "https://www.standardwebhooks.com", what: "PKCE for every app, rotating refresh tokens, and signed, retried webhooks" },
    { name: "ActivityPub", url: "https://www.w3.org/TR/activitypub/", what: "Check-ins and journeys federated from the member's own archive, only when they choose" },
  ] },
  { group: "Server", items: [
    { name: "DuckDB", url: "https://duckdb.org", what: "DuckDB 2.0 LTS: monthly open-data matching straight from Parquet on S3 and Hugging Face" },
    { name: "Postgres pg_trgm + full-text", url: "https://www.postgresql.org/docs/current/pgtrgm.html", what: "Typo-tolerant search with no search service to run" },
    { name: "Hono", url: "https://hono.dev", what: "The API, split into feature modules, on Vercel Functions" },
    { name: "Better Auth", url: "https://www.better-auth.com", what: "Our own accounts (email and password, email links), connecting Foursquare to import, sessions and admin approvals" },
    { name: "Drizzle ORM", url: "https://orm.drizzle.team", what: "Schema, migrations and queries" },
    { name: "Turf", url: "https://turfjs.org", what: "Geometry: boundaries, areas, point-in-polygon" },
    { name: "PDFKit", url: "https://pdfkit.org", what: "Your life-on-the-map PDF, built on the server from the archive alone" },
    { name: "aws4fetch", url: "https://github.com/mhart/aws4fetch", what: "Signed S3 requests to both buckets, to R2 or any S3-compatible store" },
    { name: "TypeScript", url: "https://www.typescriptlang.org", what: "TypeScript 7, the native Go compiler: end to end, server and app, type-checked in seconds" },
  ] },
  { group: "Platform", items: [
    { name: "Vercel", url: "https://vercel.com", what: "Hosting, Functions, Queues (sync), Cron (the 30-minute scheduler), Routing Middleware (the computed security policy) and Runtime Cache" },
    { name: "Neon Postgres", url: "https://neon.tech", what: "Database, with row-level security so each member only ever reads their own rows" },
    { name: "Resend", url: "https://resend.com", what: "Account emails, one-time sign-in links and archive emails" },
    { name: "Cloudflare R2", url: "https://developers.cloudflare.com/r2/", what: "Two buckets over the S3 API: internetadventurer (media, offline cache, tiles) and internetadventurer-backup (backups, Infrequent Access), each with its own token" },
    { name: "Vercel Firewall + app limits", url: "https://vercel.com/docs/vercel-firewall", what: "Rate limits, escalating blocks and an admin Security panel; strict CSP, HSTS and cross-site write refusal" },
    { name: "Vitest, Playwright & knip", url: "https://playwright.dev", what: "Server tests against a fake Foursquare, browser tests, and an unused-code check in CI" },
    { name: "GitHub Actions", url: "https://github.com/features/actions", what: "Monthly open-places enrichment, the monthly Protomaps planet refresh and the weekly dead-link audit, plus Dependabot keeping npm packages and Actions current" },
    { name: "Python & uv", url: "https://docs.astral.sh/uv/", what: "The enrichment and data scripts, each a single self-contained file run with uv" },
  ] },
];

const DATA: Item[] = [
  { name: "Foursquare & Swarm (Powered by Foursquare)", url: "https://foursquare.com", what: "Your checkins, lists, likes, tips, photos and place details, imported through Foursquare's official APIs when you connect your own account. Pages that show this data carry the Powered by Foursquare credit",
    license: "Imported with your permission; disconnect and delete it anytime" },
  { name: "Overture Maps", url: "https://overturemaps.org", what: "Place names, aliases and categories that label your photos and power search", license: "CDLA-Permissive 2.0 / ODbL" },
  { name: "Foursquare Open Source Places", url: "https://opensource.foursquare.com/os-places/", what: "Every place in the world with its category tree, read from our own copy; locality, categories and closures for your venues", license: "Apache 2.0" },
  { name: "OpenStreetMap Nominatim", url: "https://nominatim.org", what: "Neighborhoods for every place, one polite request a second", license: "ODbL" },
  { name: "OpenFreeMap & Protomaps", url: "https://openfreemap.org", what: "The map under every map: free hosted tiles, or our own copy on R2", license: "ODbL (OpenStreetMap)" },
  { name: "Wikidata", url: "https://www.wikidata.org", what: "UNESCO World Heritage sites, national parks, and notable museums, gardens and landmarks", license: "CC0" },
  { name: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright", what: "US state parks (Overpass), region outlines and place lookups (Nominatim)", license: "ODbL, © OpenStreetMap contributors" },
  { name: "geoBoundaries", url: "https://www.geoboundaries.org", what: "Country, region and county boundaries", license: "CC BY 4.0" },
  { name: "Natural Earth & world-atlas", url: "https://www.naturalearthdata.com", what: "The globe and country shapes", license: "Public domain" },
  { name: "National Park Service", url: "https://www.nps.gov", what: "The 63 US national parks", license: "US government work" },
  { name: "Wikipedia", url: "https://www.wikipedia.org", what: "Links to each place's article (titles via Wikidata; we link, never copy)", license: "CC BY-SA 4.0" },
  { name: "Internet Adventurer open data", url: "https://github.com/internetadventurer/data", what: "Our own place research: who does what in each place, checked facts and rankings, each with its source", license: "CC0" },
  { name: "World Bank Open Data", url: "https://data.worldbank.org", what: "Country indicators: population, income, health and more", license: "CC BY 4.0" },
  { name: "CIA World Factbook (final 2025 edition)", url: "https://github.com/factbook/factbook.json", what: "Country facts from the last edition, kept as an archive", license: "Public domain" },
  { name: "Open-Meteo", url: "https://open-meteo.com", what: "Climate normals, the best time to go, and weekend weather", license: "CC BY 4.0" },
  { name: "Who's On First", url: "https://whosonfirst.org/docs/licenses/", what: "Neighbourhood and city boundaries", license: "Per source; mostly CC BY 4.0 and CC0" },
  { name: "Nager.Date and OpenHolidays", url: "https://date.nager.at", what: "Public and school holidays for dated trip plans", license: "MIT / ODbL" },
  { name: "US Census, FEMA, EPA and HIFLD", url: "https://geocoding.geo.census.gov", what: "The street lookup: where an address is, its districts, flood zone, power, gas and water providers (asked live, nothing stored)", license: "US government works, public domain" },
  { name: "Firecrawl", url: "https://www.firecrawl.dev", what: "A weekly research run on a fixed credit budget: the full sticker list, checks of the curated top lists, filling failed sources, and a health check of every free source" },
  { name: "Wikimedia Commons", url: "https://commons.wikimedia.org", what: "Photos of places in the games (each image's own free license, linked from Wikidata)", license: "CC BY-SA and others, per file" },
  { name: "Google Maps & My Maps", url: "https://developers.google.com/maps/documentation/places/web-service", what: "Directions links and My Maps layers you import yourself; with a key, each place is matched once to its Google place ID (IDs only, at no charge), from its name and coordinates" },
  { name: "Mapbox", url: "https://www.mapbox.com", what: "Optional: vector map styles, worldwide place search in ⌘K (shown live, never stored), and capped one-time neighborhood lookups", license: "Mapbox terms; © Mapbox, © OpenStreetMap" },
  { name: "Unicode CLDR (via your browser)", url: "https://cldr.unicode.org", what: "Country names, read through the browser's built-in Intl API" },
];

function Grid(props: { items: Item[] }) {
  return (
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <For each={props.items}>{(i) => (
        <a href={i.url} target={i.url.startsWith("/") ? undefined : "_blank"} rel={i.url.startsWith("/") ? undefined : "noopener"} class="rounded-2xl border p-4 transition hover:border-primary/40">
          <div class="font-semibold">{i.name}</div>
          <div class="mt-0.5 text-sm text-muted-foreground">{i.what}</div>
          {i.license && <div class="mt-2 text-[11px] uppercase tracking-wider text-muted-foreground">{i.license}</div>}
        </a>
      )}</For>
    </div>
  );
}

/** Foursquare → queued sync → Postgres (row-level security) → API → app, with the free sources and weekly research on the side. */
function Architecture() {
  const box = "fill-[var(--card)] stroke-[var(--border)]";
  const B = (p: { x: number; y: number; w: number; t: string; s: string; hi?: boolean }) => (
    <g>
      <rect x={p.x} y={p.y} width={p.w} height="58" rx="12" class={p.hi ? "fill-[color-mix(in_oklab,var(--emerald)_14%,transparent)] stroke-[var(--emerald)]" : box} stroke-width="1.5" />
      <text x={p.x + p.w / 2} y={p.y + 25} text-anchor="middle" class="fill-[var(--foreground)] text-[13px] font-semibold">{p.t}</text>
      <text x={p.x + p.w / 2} y={p.y + 43} text-anchor="middle" class="fill-[var(--muted-foreground)] text-[11px]">{p.s}</text>
    </g>
  );
  const A = (p: { d: string }) => <path d={p.d} class="fill-none stroke-[var(--muted-foreground)]" stroke-width="1.5" marker-end="url(#arrow)" />;
  return (
    <svg viewBox="0 0 900 330" class="w-full" role="img" aria-label="Architecture: Foursquare to sync to Postgres to API to app, with open data, weekly research, backups to R2 and a firewall">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" class="fill-[var(--muted-foreground)]" /></marker></defs>
      <B x={10} y={30} w={150} t="Your imports" s="check-in apps · files" />
      <B x={200} y={30} w={160} t="Sync (Vercel Queues)" s="rate-limited, resumable" />
      <B x={400} y={30} w={170} t="Postgres (Neon)" s="row-level security" hi />
      <B x={610} y={30} w={130} t="API (Hono)" s="Vercel Functions" />
      <B x={780} y={30} w={110} t="The app" s="SolidJS" />
      <B x={200} y={160} w={160} t="Open data" s="Wikidata · OSM · NPS" />
      <B x={400} y={160} w={170} t="Weekly research" s="Firecrawl, budgeted" />
      <B x={610} y={160} w={130} t="Community" s="aggregates only" />
      <B x={780} y={160} w={110} t="Google Maps" s="hand-off" />
      <A d="M160 59H196" /><A d="M360 59H396" /><A d="M570 59H606" /><A d="M740 59H776" />
      <A d="M280 160V92" /><A d="M485 160V92" /><A d="M675 92V156" /><A d="M835 92V156" />
      <text x="378" y="140" class="fill-[var(--muted-foreground)] text-[10px]">reference data</text>
      <text x="690" y="130" class="fill-[var(--muted-foreground)] text-[10px]">publish</text>
      <B x={400} y={265} w={170} t="Archive (Cloudflare R2)" s="backups · master copy · media" hi />
      <B x={610} y={265} w={130} t="Firewall & limits" s="edge + app, auto-blocks" />
      <B x={780} y={265} w={110} t="Email (Resend)" s="sign-in links" />
      <B x={10} y={265} w={150} t="Your archive" s="JSON · PDF · offline" />
      <path d="M440 218V261" class="fill-none stroke-[var(--muted-foreground)]" stroke-width="1.5" stroke-dasharray="4 3" />
      <A d="M400 294H164" /><A d="M675 261V222" /><A d="M835 261V222" />
      <text x="448" y="246" class="fill-[var(--muted-foreground)] text-[10px]">daily, weekly, on demand</text>
    </svg>
  );
}

/** How Internet Adventurer is made: what it does, the architecture, the stack, the open data it stands on, and live numbers. */
export default function BuiltWith() {
  const nums = useQuery(() => ({ queryKey: ["numbers"], queryFn: () => get("/api/v1/public/numbers"), staleTime: 600_000 }));
  return (
    <div class="space-y-8">
      <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="eyebrow text-mint">Built with</div>
        <h1 class="font-display mt-2 text-4xl font-semibold md:text-5xl">How Internet Adventurer is made</h1>
        <p class="mt-3 text-white/75">Your life in places, and the open guide to every place: one archive of check-ins, visits, trails, photos and trips that
          outlives any app, beside open research on who runs what in every place. It says where every fact came from, is shared at the precision each member chooses, and opens to any tool they authorize.
          Built on open data, free and non-commercial, open source with its first public release, and built together with Claude.</p>
        <Show when={nums.data}>{(d) => (
          <div class="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6" data-testid="numbers">
            <For each={[[d().explorers, "public explorers"], [d().checkins, "checkins"], [d().places, "places"], [d().countries, "countries"],
              [d().sites, "wonders & sites"], [d().collections, "collections"]] as [number, string][]}>{([v, l]) => (
              <div><div class="font-display text-3xl font-semibold leading-none">{v >= 10_000 ? compact(v) : n(v)}</div>
                <div class="mt-1 text-[11px] uppercase tracking-wider text-white/55">{l}</div></div>
            )}</For>
          </div>)}</Show>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><MapIcon class="mr-1 inline h-3.5 w-3.5" />What it does</div>
        <div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <For each={FEATURES}>{(f) => (
            <Link to={f.to as any} class="rounded-2xl border p-4 transition hover:border-primary/40">
              <f.icon class="h-5 w-5 text-primary" />
              <div class="mt-2 font-semibold">{f.title}</div>
              <p class="mt-1 text-sm text-muted-foreground">{f.body}</p>
            </Link>
          )}</For>
        </div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Workflow class="mr-1 inline h-3.5 w-3.5" />Architecture at a glance</div>
        <div class="mt-4 overflow-x-auto"><div class="min-w-[640px]"><Architecture /></div></div>
        <p class="mt-3 text-sm text-muted-foreground">Members have their own accounts and bring their history in: check-in apps they connect, and
          timelines, GPS files and photos. A queued, rate-limit-aware import copies it into Postgres, where row-level security keeps every member's
          rows apart, and matches every place to open data, keeping the source of every record. Reference data (parks, wonders, boundaries) comes from open
          sources, with a budgeted research run once a week. Only summary stats reach the community pages.</p>
        <p class="mt-2 text-sm text-muted-foreground"><ShieldCheck class="mr-1 inline h-3.5 w-3.5" />Built to outlast its dependencies: every table is
          backed up to Cloudflare R2 every day (3 daily, 4 weekly, 6 monthly and every yearly copy kept, and always the newest), with a daily
          master copy of the community roll-up and an archive of photos and sticker images. Deleted accounts leave every backup within 30 days. If Foursquare stopped answering tomorrow, explorers could still sign in with an email link,
          browse everything, and download their whole record as JSON and a PDF.</p>
      </section>

      <section class="night topo relative overflow-hidden rounded-[24px] p-5 text-white ring-1 ring-white/10 md:p-8" data-testid="runs-lean">
        <div class="eyebrow text-mint"><Gauge class="mr-1 inline h-3.5 w-3.5" />Runs lean, stays up, stays free</div>
        <h2 class="mt-2 font-display text-3xl font-semibold leading-tight">About 20 cents a member a year, and it watches its own bill.</h2>
        <div class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <For each={LEAN}>{(x, i) => (
            <div class="lean-card rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 backdrop-blur" style={{ "--i": i() }}>
              <x.icon class="h-5 w-5 text-mint" />
              <div class="mt-2 font-semibold">{x.title}</div>
              <p class="mt-1 text-sm text-white/70">{x.body}</p>
            </div>)}</For>
        </div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Layers class="mr-1 inline h-3.5 w-3.5" />Tech stack</div>
        <div class="mt-4 space-y-5">
          <For each={STACK}>{(g) => (<div><h2 class="mb-2 font-display text-xl font-semibold">{g.group}</h2><Grid items={g.items} /></div>)}</For>
        </div>
      </section>

      <section class="rounded-[24px] border border-dashed bg-card p-5 md:p-6" data-testid="planned">
        <div class="eyebrow text-glow"><Compass class="mr-1 inline h-3.5 w-3.5" />Where it's headed</div>
        <p class="mt-2 text-sm text-muted-foreground">Two layers, built in phases without a rewrite: a private layer (each member's own relationship
          to places, theirs to export or delete) and a public layer (open knowledge about places, improved by people who have been there). AI is a
          client of both, never the product. Planned, not live yet:</p>
        <div class="mt-4"><Grid items={PLANNED} /></div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Database class="mr-1 inline h-3.5 w-3.5" />Data sources &amp; credits</div>
        <p class="mt-2 text-sm text-muted-foreground">Open and free sources come first, each credited under its license.</p>
        <div class="mt-4"><Grid items={DATA} /></div>
        <div class="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm text-muted-foreground" data-testid="fsq-credit-built">
          <PoweredByFoursquare class="font-semibold text-foreground hover:text-primary" />
          <span>Imports from Foursquare and Swarm use Foursquare's APIs. Foursquare® and its logos are trademarks of Foursquare Labs, Inc.; using
            them doesn't mean Foursquare endorses Internet Adventurer.</span>
        </div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Bot class="mr-1 inline h-3.5 w-3.5" />How it was built</div>
        <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>Internet Adventurer is run by Whittle Labs, LLC. Dustin Whittle designed it, and wrote it together with <a class="text-primary"
            href="https://claude.ai" target="_blank" rel="noopener">Claude</a>, Anthropic's AI model. Dustin set the direction and made the
            calls. Claude wrote most of the code, the tests and the data pipelines, and researched the open data sources.</p>
          <p>Every change goes through the same loop: server tests against a fake Foursquare, browser tests with Playwright, an unused-code
            check, then a deploy to Vercel. Your data stays yours. Each member's rows are isolated in Postgres, and your history is private
            unless you share it: a public page with totals, a journal link, or a journey an editor approves.</p>
          <p class="flex items-center gap-1.5"><Globe2 class="h-4 w-4 text-primary" />Free, with no ads, and nothing sold; open source with the first public release.</p>
        </div>
      </section>
    </div>
  );
}
