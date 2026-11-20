/**
 * The platform's public pages.
 * - /platform: what we offer developers and who it's for.
 * - /platform/developers/apps: the gallery of apps and sites built on it, and how to join.
 * - /platform/developers/case-studies/$slug: how one of them was built (the first: dustinwhittle.com).
 * Server: features/devadmin.ts (gallery), features/extapi.ts and oauth.ts (the API itself).
 */
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { Link, useParams } from "@tanstack/solid-router";
import { ArrowRight, BadgeCheck, Bot, Code2, Download, Globe2, KeyRound, Lock, MapPinned, Radio, Route, Shield, Sparkles, Webhook } from "@lucide/solid";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { CASE_STUDIES } from "~/features/platform/case-studies";

const DOCS = "/platform/developers";
const DASH = "/platform/developers/dashboard";
const pill = "inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold";

const OFFER = [
  { icon: Globe2, title: "Open place data, no key", text: "Search millions of cities, regions, parks, trails and heritage sites. No sign-up, cached at the edge, free for any use that credits us." },
  { icon: MapPinned, title: "Places, visits and check-ins", text: "Read a member's places, visit counts, lists, trips and stats, and check in for them, with only the scopes they tick." },
  { icon: Route, title: "Location in and out", text: "Send points from a phone, a watch or a car, and read the trail back. Privacy zones are applied before anything leaves." },
  { icon: Download, title: "Bulk export", text: "Every check-in or place as NDJSON, streamed, so a full history comes down in one request you can pipe straight into a database." },
  { icon: Webhook, title: "Signed webhooks", text: "Hear about new check-ins, syncs and location within seconds. Standard Webhooks signatures, retries for a day, and a delivery log you can replay." },
  { icon: Bot, title: "MCP for assistants", text: "Every operation is also a Model Context Protocol tool, so Claude, ChatGPT or your own agent can search places or check in for a member." },
  { icon: KeyRound, title: "OAuth 2.1 with PKCE", text: "Members connect your app on a consent screen that says plainly what it may do, and can give less than you asked. Personal keys for your own data." },
  { icon: Code2, title: "Spec-first, with SDKs", text: "One OpenAPI 3.1 document drives the reference, the MCP tools and the Python and TypeScript SDKs, so they never disagree." },
];
const WHO = [
  { title: "Personal sites and blogs", text: "Show where you've been, a live map, your year in places, or the city you're in now, from your own data, on your own domain. Replace a Swarm or Foursquare integration with an API you own a copy of.", cta: "See dustinwhittle.com", to: "/platform/developers/case-studies/dustinwhittle-com" },
  { title: "Apps leaving Foursquare", text: "The same shapes you know (check-ins, venues, lists, trips), with cursors that don't break, webhooks instead of polling, and no per-call bill.", cta: "Read the reference", to: `${DOCS}#reference` },
  { title: "Wearables and trackers", text: "Garmin, Shortcuts, OwnTracks or your own device: post points, we turn them into days, trips and visits, and tell your app when they land.", cta: "Location API", to: `${DOCS}#reference` },
  { title: "Researchers and journalists", text: "Open place reference data with stable identifiers and Wikidata links, plus aggregate statistics members chose to publish. Bulk, documented, citable.", cta: "Open data", to: "/data" },
  { title: "AI assistants and agents", text: "Give an assistant a read-only key and it can answer \"when was I last in Lisbon?\" or plan around places you loved, without scraping anything.", cta: "Connect over MCP", to: `${DOCS}#mcp` },
  { title: "Community builders", text: "Clubs, tours, guides and travel groups: build on members' shared places with their consent, and list your app in the gallery.", cta: "Browse the gallery", to: "/platform/developers/apps" },
];
const PROMISES = [
  { icon: Lock, text: "Members own their data. Every app sees only what a member ticked, and they can disconnect in one click from their privacy center." },
  { icon: Shield, text: "Privacy zones, private homes and anything a member hid are removed on the server, before your app could ever see them." },
  { icon: Sparkles, text: "Free. No ads, no data sales, no per-call billing. A fair hourly limit per app, raised on request for apps we review." },
];

export function Platform() {
  return (
    <div class="mx-auto max-w-5xl" data-testid="platform">
      <header class="poster mb-8 rounded-[28px] px-6 py-10 md:px-10 md:py-14">
        <div class="text-xs font-semibold uppercase tracking-[0.18em] text-primary">The Internet Adventurer platform</div>
        <h1 class="mt-2 max-w-3xl font-display text-4xl font-semibold leading-tight md:text-5xl">An open location API you can build a life's map on.</h1>
        <p class="mt-4 max-w-2xl text-base text-muted-foreground">Places, check-ins, trails and trips, with the member in charge of every byte. Open data without a key, members' data with their consent, webhooks, bulk export and MCP, free.</p>
        <div class="mt-6 flex flex-wrap gap-3">
          <Link to={DOCS} class={`aurora ${pill}`}>Start building <ArrowRight class="h-4 w-4" /></Link>
          <Link to={DASH} class={`border bg-card ${pill}`}>Open your dashboard</Link>
          <Link to="/platform/developers/apps" class={`border bg-card ${pill}`}>See what's built</Link>
        </div>
      </header>

      <section aria-labelledby="offer-h" class="mb-10">
        <h2 id="offer-h" class="mb-4 font-display text-2xl font-semibold">Everything we offer</h2>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <For each={OFFER}>{(o) => (
            <Card class="p-4"><o.icon class="h-5 w-5 text-primary" aria-hidden="true" />
              <h3 class="mt-2 font-semibold">{o.title}</h3><p class="mt-1 text-sm text-muted-foreground">{o.text}</p></Card>)}</For>
        </div>
      </section>

      <section aria-labelledby="who-h" class="mb-10">
        <h2 id="who-h" class="mb-4 font-display text-2xl font-semibold">Who it's for</h2>
        <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <For each={WHO}>{(w) => (
            <Card class="flex flex-col p-5"><h3 class="font-semibold">{w.title}</h3><p class="mt-1 flex-1 text-sm text-muted-foreground">{w.text}</p>
              <a href={w.to} class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">{w.cta} <ArrowRight class="h-3.5 w-3.5" /></a></Card>)}</For>
        </div>
      </section>

      <section aria-labelledby="how-h" class="mb-10 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <h2 id="how-h" class="mb-3 font-display text-2xl font-semibold">From zero to live in an afternoon</h2>
          <ol class="space-y-3 text-sm">
            <For each={[
              ["Try it with no key", "curl the open search endpoint; it answers in milliseconds from the edge."],
              ["Make an app", "In the dashboard: a name, a website and a redirect address. You can use it with your own account straight away."],
              ["Connect members", "Send them to our consent screen (OAuth 2.1 with PKCE). They choose what you see; you get a token."],
              ["Subscribe to events", "Add a webhook, press Send test, and watch the signed request arrive in the delivery log."],
              ["Ask for review", "When you're ready for other members, request review. Approved apps can join the gallery and get the Developer badge's verified tick."],
            ]}>{([t, d], i) => (
              <li class="flex gap-3"><span class="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{i() + 1}</span>
                <span><b>{t}.</b> <span class="text-muted-foreground">{d}</span></span></li>)}</For>
          </ol>
        </div>
        <Card class="p-5">
          <h3 class="mb-2 font-semibold">Our promises to members</h3>
          <ul class="space-y-3 text-sm">
            <For each={PROMISES}>{(p) => <li class="flex gap-2"><p.icon class="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span>{p.text}</span></li>}</For>
          </ul>
        </Card>
      </section>

      <Showcase />

      <div class="night topo mt-10 rounded-[28px] p-8 text-center text-white ring-1 ring-white/10">
        <div class="font-display text-3xl font-semibold">Build something people will want to connect.</div>
        <p class="mx-auto mt-2 max-w-xl text-sm text-white/75">Every member with an app gets the Developer badge. Approved apps are listed in the gallery, and we'll write up the best ones.</p>
        <Link to={DASH} class={`aurora mt-5 ${pill}`}>Make your first app <ArrowRight class="h-4 w-4" /></Link>
      </div>
    </div>
  );
}

/** Approved apps that chose to be listed. */
export function Showcase(props: { title?: string; all?: boolean }) {
  const q = useQuery(() => ({ queryKey: ["public-apps"], queryFn: () => get<{ apps: any[] }>("/api/v1/public/apps"), staleTime: 300_000 }));
  const apps = () => (props.all ? q.data?.apps ?? [] : (q.data?.apps ?? []).slice(0, 6));
  return (
    <section aria-labelledby="showcase-h" data-testid="app-showcase">
      <div class="mb-4 flex flex-wrap items-baseline gap-3">
        <h2 id="showcase-h" class="font-display text-2xl font-semibold">{props.title ?? "Built on Internet Adventurer"}</h2>
        <Show when={!props.all}><Link to="/platform/developers/apps" class="text-sm text-primary hover:underline">The whole gallery</Link></Show>
      </div>
      <Show when={apps().length} fallback={<p class="text-sm text-muted-foreground">{q.isLoading ? "Loading…" : "Nothing listed yet. Yours could be first."}</p>}>
        <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <For each={apps()}>{(a: any) => (
            <Card class="flex flex-col p-5" data-testid="gallery-app">
              <div class="flex items-center gap-3">
                <Show when={a.logo_url} fallback={<span class="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 font-display text-lg font-semibold text-primary" aria-hidden="true">{a.name.slice(0, 1)}</span>}>
                  <img src={a.logo_url} alt="" width="40" height="40" class="h-10 w-10 rounded-xl object-cover" loading="lazy" /></Show>
                <div class="min-w-0"><h3 class="flex items-center gap-1 font-semibold">{a.name}<Show when={a.verified}><BadgeCheck class="h-4 w-4 text-primary" aria-label="Verified" /></Show></h3>
                  <p class="text-xs text-muted-foreground">{a.category ?? "App"} · by {a.developer}</p></div>
              </div>
              <p class="mt-3 flex-1 text-sm text-muted-foreground">{a.tagline ?? a.description}</p>
              <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <Show when={a.website}><a href={a.website} target="_blank" rel="noopener" class="text-primary hover:underline">Visit</a></Show>
                <Show when={a.case_study}><Link to="/platform/developers/case-studies/$slug" params={{ slug: a.case_study }} class="text-primary hover:underline">Case study</Link></Show>
                <Show when={a.members}><span class="ml-auto text-xs text-muted-foreground">{a.members} members connected</span></Show>
              </div>
            </Card>)}</For>
        </div>
      </Show>
    </section>
  );
}

export function AppGallery() {
  return (
    <div class="mx-auto max-w-5xl space-y-8" data-testid="app-gallery">
      <PageHeader eyebrow="Platform" title="Apps and sites we power" subtitle="Personal sites, tools and communities built on the Internet Adventurer API. Every one asks members before it sees anything." />
      <Showcase title="The gallery" all />
      <section aria-labelledby="join-h" class="grid gap-4 md:grid-cols-3">
        <h2 id="join-h" class="sr-only">Join the community</h2>
        <Card><CardHeader title="List your app" subtitle="Approved apps can turn on the gallery listing in the dashboard. We review for honesty about what an app does with data, nothing else." />
          <CardContent><Link to={DASH} class="text-sm text-primary hover:underline">Open your dashboard</Link></CardContent></Card>
        <Card><CardHeader title="Share what you learn" subtitle="Questions, recipes and show-and-tell: post a Developer badge story, or write to us and we'll feature it." />
          <CardContent class="flex gap-3 text-sm"><Link to="/community" class="text-primary hover:underline">Community</Link><Link to="/contact" class="text-primary hover:underline">Contact</Link></CardContent></Card>
        <Card><CardHeader title="Contribute" subtitle="The code goes open source with the first public release. The OpenAPI document, SDKs and MCP server are open now." />
          <CardContent class="flex gap-3 text-sm"><a href="/api/external/v1/openapi.json" class="text-primary hover:underline">OpenAPI</a><Link to={DOCS} hash="sdks" class="text-primary hover:underline">SDKs</Link></CardContent></Card>
      </section>
    </div>
  );
}

export function CaseStudy() {
  const params = useParams({ strict: false }) as () => { slug?: string };
  const s = () => CASE_STUDIES[params().slug ?? ""];
  return (
    <Show when={s()} fallback={<div class="mx-auto max-w-3xl"><PageHeader title="No such case study" /><Link to="/platform/developers/apps" class="text-primary hover:underline">The gallery</Link></div>}>
      {(c) => (
        <article class="mx-auto max-w-3xl space-y-6" data-testid="case-study">
          <PageHeader eyebrow="Case study" title={c().title} subtitle={c().summary}
            crumbs={<Link to="/platform/developers/apps" class="hover:underline">Gallery</Link>} />
          <div class="grid gap-3 sm:grid-cols-3">
            <For each={c().facts}>{(f) => <Card class="p-4"><div class="text-xs uppercase tracking-wider text-muted-foreground">{f[0]}</div><div class="mt-1 font-semibold">{f[1]}</div></Card>}</For>
          </div>
          <For each={c().sections}>{(sec) => (
            <section class="space-y-2">
              <h2 class="font-display text-xl font-semibold">{sec.title}</h2>
              <For each={sec.body}>{(p) => <p class="text-sm leading-relaxed">{p}</p>}</For>
              <Show when={sec.code}><pre class="overflow-x-auto rounded-lg bg-muted p-3 text-xs leading-relaxed"><code>{sec.code}</code></pre></Show>
            </section>)}</For>
          <Card class="p-5"><div class="flex flex-wrap items-center gap-3">
            <Radio class="h-5 w-5 text-primary" aria-hidden="true" />
            <span class="flex-1 text-sm">Uses: <For each={c().uses}>{(u, i) => <><Badge variant="outline">{u}</Badge>{i() < c().uses.length - 1 ? " " : ""}</>}</For></span>
            <a href={c().site} target="_blank" rel="noopener" class="text-sm text-primary hover:underline">Visit {new URL(c().site).host}</a>
          </div></Card>
        </article>)}
    </Show>
  );
}
