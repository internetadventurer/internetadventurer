import { For } from "solid-js";
import { Bot, Database, Globe2, Layers } from "@lucide/solid";

type Item = { name: string; url: string; what: string; license?: string };

const STACK: { group: string; items: Item[] }[] = [
  { group: "Web app", items: [
    { name: "SolidJS", url: "https://www.solidjs.com", what: "Fine-grained reactive UI" },
    { name: "TanStack Router & Query", url: "https://tanstack.com", what: "Routing, data fetching and caching" },
    { name: "Tailwind CSS", url: "https://tailwindcss.com", what: "Styling" },
    { name: "MapLibre GL", url: "https://maplibre.org", what: "Maps and the atlas" },
    { name: "Chart.js", url: "https://www.chartjs.org", what: "Charts" },
    { name: "Vite", url: "https://vite.dev", what: "Build tooling" },
  ] },
  { group: "Server", items: [
    { name: "Hono", url: "https://hono.dev", what: "API on Vercel Functions" },
    { name: "Better Auth", url: "https://www.better-auth.com", what: "Sign in with Foursquare, sessions" },
    { name: "Drizzle ORM", url: "https://orm.drizzle.team", what: "Schema, migrations and queries" },
    { name: "Turf", url: "https://turfjs.org", what: "Geometry: boundaries, areas, point-in-polygon" },
    { name: "TypeScript", url: "https://www.typescriptlang.org", what: "End to end" },
  ] },
  { group: "Platform", items: [
    { name: "Vercel", url: "https://vercel.com", what: "Hosting, Functions, Queues, Cron and Runtime Cache" },
    { name: "Neon Postgres", url: "https://neon.tech", what: "Database, with row-level security per member" },
    { name: "Resend", url: "https://resend.com", what: "Account emails" },
    { name: "Vitest & Playwright", url: "https://playwright.dev", what: "Server tests and end-to-end browser tests" },
  ] },
];

const DATA: Item[] = [
  { name: "Foursquare & Swarm", url: "https://foursquare.com", what: "Your checkins, lists, likes, tips, stickers and place details, through the official APIs",
    license: "Foursquare's terms; Foursquare owns the data" },
  { name: "Wikidata", url: "https://www.wikidata.org", what: "UNESCO World Heritage sites, national parks, notable museums, gardens and landmarks", license: "CC0" },
  { name: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright", what: "US state parks (Overpass) and region outlines (Nominatim)", license: "ODbL, © OpenStreetMap contributors" },
  { name: "geoBoundaries", url: "https://www.geoboundaries.org", what: "Country, region and county boundaries", license: "CC BY 4.0" },
  { name: "Natural Earth & world-atlas", url: "https://www.naturalearthdata.com", what: "The globe and country shapes", license: "Public domain" },
  { name: "National Park Service", url: "https://www.nps.gov", what: "The 63 US national parks", license: "US government work" },
  { name: "Wikipedia", url: "https://www.wikipedia.org", what: "State park lists when OpenStreetMap has gaps", license: "CC BY-SA 4.0" },
  { name: "Firecrawl", url: "https://www.firecrawl.dev", what: "A weekly, budgeted research run: the sticker catalog, checks of the curated top lists, and filling failed sources. Free sources come first" },
];

function Grid(props: { items: Item[] }) {
  return (
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <For each={props.items}>{(i) => (
        <a href={i.url} target="_blank" rel="noopener" class="rounded-2xl border p-4 transition hover:border-primary/40">
          <div class="font-semibold">{i.name}</div>
          <div class="mt-0.5 text-sm text-muted-foreground">{i.what}</div>
          {i.license && <div class="mt-2 text-[11px] uppercase tracking-wider text-muted-foreground">{i.license}</div>}
        </a>
      )}</For>
    </div>
  );
}

/** How Internet Adventurer is made: the stack, the open data it stands on (with credits), and how it was built. */
export default function BuiltWith() {
  return (
    <div class="mx-auto max-w-5xl space-y-6">
      <section class="night topo rounded-[28px] p-7 text-white ring-1 ring-white/10 md:p-10">
        <div class="eyebrow text-mint">Built with</div>
        <h1 class="font-display mt-2 text-4xl font-semibold md:text-5xl">How Internet Adventurer is made</h1>
        <p class="mt-3 max-w-2xl text-white/75">A small, non-commercial app on a modern open-source stack, standing on open data, and built in
          collaboration with Claude.</p>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Layers class="mr-1 inline h-3.5 w-3.5" />Tech stack</div>
        <div class="mt-4 space-y-5">
          <For each={STACK}>{(g) => (<div><h2 class="mb-2 font-display text-xl font-semibold">{g.group}</h2><Grid items={g.items} /></div>)}</For>
        </div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Database class="mr-1 inline h-3.5 w-3.5" />Data sources &amp; credits</div>
        <p class="mt-2 text-sm text-muted-foreground">Open and free sources by default, each credited under its license.</p>
        <div class="mt-4"><Grid items={DATA} /></div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow"><Bot class="mr-1 inline h-3.5 w-3.5" />How it was built</div>
        <div class="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>Internet Adventurer is a personal project by Dustin Whittle, designed and written together with <a class="text-primary"
            href="https://claude.ai" target="_blank" rel="noopener">Claude</a>, Anthropic's AI model. Dustin set the direction and made the
            calls; Claude wrote most of the code, the tests and the data pipelines, and researched the open data sources.</p>
          <p>Every change ships through the same loop: server tests against a fake Foursquare, browser tests with Playwright, then a
            deploy to Vercel. Your data stays yours: each member's rows are isolated in Postgres with row-level security, and only summary
            stats ever appear publicly.</p>
          <p class="flex items-center gap-1.5"><Globe2 class="h-4 w-4 text-primary" />Free, with no ads, and nothing sold.</p>
        </div>
      </section>
    </div>
  );
}
