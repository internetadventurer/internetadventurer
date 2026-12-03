/**
 * The platform section's public pages (features/platform/shell.tsx frames them all).
 * - /platform: the landing page: code that shows the API at work, what it can do (all the site does), use cases, how to
 *   get started, what we offer, our promises and the showcase.
 * - /platform/gallery: apps and sites built on it, by category, and how to join.
 * - /platform/case-studies/$slug: how one of them was built (the first: dustinwhittle.com).
 * Server: features/devadmin.ts (gallery), features/extapi.ts and oauth.ts (the API itself).
 */
import { useQuery } from "@tanstack/solid-query";
import { createSignal, For, Show } from "solid-js";
import { Link, useParams } from "@tanstack/solid-router";
import { ArrowRight, BadgeCheck, Bot, Code2, Download, Globe2, KeyRound, Lock, MapPinned, Radio, Route, Shield, Sparkles, Webhook } from "@lucide/solid";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/Stat";
import { Code, CodeTabs, type Lang } from "~/features/platform/code";
import { DocSection, P, PlatformPage } from "~/features/platform/shell";
import { CASE_STUDIES } from "~/features/platform/case-studies";

const pill = "inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold";

const HERO_CODE: { id: string; label: string; lang: Lang; code: string }[] = [
  { id: "node", label: "Node.js", lang: "javascript", code: `import { InternetAdventurer } from "./internetadventurer.mjs";

const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });

// every coffee in Lisbon last year, across every page
for await (const k of ia.listCheckinsAll({ q: "coffee", city: "Lisboa", from: "2025-01-01", to: "2025-12-31" })) {
  console.log(k.at_iso, k.place.name);
}

// the café was renamed: propose the fix; the member accepts it in one tap
await ia.proposePlaceChange(placeId, { changes: { name: "Fábrica Coffee Roasters" }, note: "New sign since May." });` },
  { id: "python", label: "Python", lang: "python", code: `import os
from internetadventurer import Client

with Client(os.environ["IA_TOKEN"]) as ia:
    # every coffee in Lisbon last year, across every page
    for k in ia.list_checkins_all(q="coffee", city="Lisboa", from_="2025-01-01", to="2025-12-31"):
        print(k["at_iso"], k["place"]["name"])

    # the café was renamed: propose the fix; the member accepts it in one tap
    ia.propose_place_change(place_id, changes={"name": "Fábrica Coffee Roasters"}, note="New sign since May.")` },
  { id: "go", label: "Go", lang: "go", code: `c := ia.New(os.Getenv("IA_TOKEN"))

// every coffee in Lisbon last year, across every page
err := c.ListCheckinsAll(ctx, ia.Params{"q": "coffee", "city": "Lisboa", "from": "2025-01-01", "to": "2025-12-31"},
	func(k ia.Object) bool { fmt.Println(k["at_iso"], k["place"].(ia.Object)["name"]); return true })

// the café was renamed: propose the fix; the member accepts it in one tap
_, err = c.ProposePlaceChange(ctx, placeID, ia.Params{"changes": ia.Object{"name": "Fábrica Coffee Roasters"}, "note": "New sign since May."})` },
  { id: "curl", label: "curl", lang: "bash", code: `curl "https://internetadventurer.com/api/external/v1/checkins?q=coffee&city=Lisboa&from=2025-01-01&to=2025-12-31" \\
  -H "Authorization: Bearer $IA_TOKEN"

curl -X POST "https://internetadventurer.com/api/external/v1/places/$PLACE_ID/proposals" \\
  -H "Authorization: Bearer $IA_TOKEN" -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" -d '{"changes":{"name":"Fábrica Coffee Roasters"},"note":"New sign since May."}'` },
];

/** Who builds on it, what they use, and where to start: the landing page's first section. */
const USE_CASES = [
  { title: "Personal sites and blogs", uses: "OAuth · GET /checkins?after= · webhooks", text: "Countries, cities, a live map and the city you're in now, from your own history, on your own domain.", cta: "The dustinwhittle.com case study", to: "/platform/case-studies/dustinwhittle-com" },
  { title: "Apps moving off another check-in service", uses: "GET /checkins · /places · /lists · export", text: "Familiar shapes (check-ins, places, lists, trips), cursors that don't break, webhooks instead of polling, no per-call bill.", cta: "API reference", to: P.reference },
  { title: "Trackers and wearables", uses: "POST /location/points · location.added", text: "Send points from a watch, phone or car; we turn them into days, trips and visits and tell your app when they land.", cta: "Location examples", to: `${P.examples}#location` },
  { title: "AI assistants and agents", uses: "MCP · a read-only key", text: "\"When was I last in Lisbon?\" answered from the member's own data, with only the scopes they chose.", cta: "Connect over MCP", to: `${P.docs}#mcp` },
  { title: "A check-in button", uses: "GET /checkins/places · POST /checkins", text: "Your app, a Shortcut or a home-screen widget checks in for a member, with a note and who they were with.", cta: "Check-in example", to: `${P.examples}#check-in` },
  { title: "Research on open places", uses: "/open/search · /open/places/{slug}", text: "No key: cities, parks, trails and heritage sites with Wikidata ids, every fact with its source.", cta: "Open data", to: "/data" },
  { title: "Corrections and clean-up tools", uses: "POST /places/{id}/proposals · proposal.decided", text: "Spot a renamed café or a check-in logged at the wrong time and propose the fix; the member accepts it in one tap.", cta: "Proposals example", to: `${P.examples}#proposals` },
  { title: "Journals, maps and year-in-review", uses: "GET /checkins?q=&from=&to= · /trips · /stats/countries", text: "Search and filter a whole history, then build the trip journal, the travel map or the days-per-country report.", cta: "Search example", to: `${P.examples}#search` },
  { title: "Companion apps", uses: "lists.write · trips.write · privacy", text: "Everything the site does, the API does: lists, trips, privacy zones, circles and journeys, behind scopes the member picks.", cta: "Mirror the site", to: `${P.examples}#mirror` },
];
/** What a member can do in the site, and the API that does it. */
const PARITY: [string, string][] = [
  ["Search and filter check-ins", "GET /checkins?q=&city=&from=&near="], ["Check in, edit, remove", "POST · PATCH · DELETE /checkins"],
  ["Correct a place", "POST /places/{id}/proposals"], ["Lists", "POST · PATCH · DELETE /lists"], ["Trips", "GET · PATCH /trips/{id}"],
  ["Days per country", "GET /stats/countries"], ["Visits", "GET /visits?month="], ["Privacy zones", "GET · POST · DELETE /privacy-zones"],
  ["Circles", "GET /circles"], ["Journeys", "GET /journeys"], ["Location trail", "GET · POST /location/points"], ["Export everything", "GET /export/*.ndjson"],
];
const OFFER = [
  { icon: Globe2, title: "Open place data, no key", text: "Search cities, regions, parks, trails and heritage sites. No sign-up, cached at the edge." },
  { icon: MapPinned, title: "Places, visits and check-ins", text: "A member's places, lists, trips and stats, and check-ins on their behalf, with only the scopes they tick." },
  { icon: Route, title: "Location in and out", text: "Points in from any device, the trail out, with privacy zones applied before anything leaves." },
  { icon: Download, title: "Bulk export", text: "Every check-in or place as streamed NDJSON: a whole history in one request." },
  { icon: Webhook, title: "Signed webhooks", text: "Standard Webhooks signatures, retries for a day, a delivery log you can replay, and app.disconnected." },
  { icon: Bot, title: "MCP for assistants", text: "Every operation is also a Model Context Protocol tool." },
  { icon: KeyRound, title: "OAuth 2.1 with PKCE", text: "A consent screen that says plainly what an app may do, refresh-token rotation, and personal keys for your own data." },
  { icon: Code2, title: "Spec-first, seven languages", text: "One OpenAPI 3.1 document drives the reference, the MCP tools, the Postman collection and client libraries for Node, TypeScript, Python, PHP, Go and Ruby." },
];
const PROMISES = [
  { icon: Lock, text: "Members own their data. An app sees only what a member ticked, and they disconnect in one click from Account; the app hears about it." },
  { icon: Shield, text: "Privacy zones, private homes and anything a member hid are removed on the server, before your app could ever see them." },
  { icon: Sparkles, text: "Free: no ads, no data sales, no per-call billing. A fair hourly limit per credential, raised on request." },
];
const STEPS: [string, string, string, string][] = [
  ["Try it with no key", "One curl to the open search answers in milliseconds.", "Quick start", P.quickstart],
  ["Create an app", "A short wizard: name, logo, category, links and a redirect address. You can use it with your own account at once.", "New app", P.newApp],
  ["Connect members", "Send them to the consent screen (OAuth 2.1 with PKCE); they choose what you see.", "OAuth guide", `${P.docs}#oauth`],
  ["Subscribe to events", "Add a webhook, press Send test and read the signed request in the delivery log.", "Webhooks", P.webhooks],
  ["Go public", "Accept the app guidelines and request review. We check the privacy policy and terms; approved apps work for every member and can join the gallery.", "Guidelines", P.guidelines],
];

export function Platform() {
  return (
    <PlatformPage testid="platform" title="Build on Internet Adventurer"
      subtitle="Build on your members' life in places and the open guide to every place: check-ins, places, trails, trips, and who runs what in every US state and city, with each member deciding exactly what your app sees. Open data needs no key; members' data comes with their consent. Free."
      actions={<Link to={P.quickstart as any} class={`border border-white/25 bg-white/10 text-white hover:bg-white/15 ${pill}`}>Quick start <ArrowRight class="h-4 w-4" /></Link>}>
      <div class="space-y-8">
        <section aria-labelledby="hero-code-h" class="grid items-center gap-4 lg:grid-cols-[1fr_1.15fr]" data-testid="platform-hero-code">
          <div class="space-y-4">
            <h2 id="hero-code-h" class="font-display text-3xl font-semibold tracking-tight md:text-4xl">A few lines to a whole travel history</h2>
            <p class="text-[15px] leading-relaxed text-muted-foreground">Search years of check-ins, correct a place, build a list or a trip journal. Our client libraries follow pages, retry safely and turn problems into errors, in the language you already use.</p>
            <ul class="space-y-2 text-sm">
              <li class="flex gap-2"><BadgeCheck class="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />Everything the site can do, the API can do</li>
              <li class="flex gap-2"><BadgeCheck class="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />Node, TypeScript, Python, PHP, Go, Ruby, curl and Postman</li>
              <li class="flex gap-2"><BadgeCheck class="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />Run any operation live from the reference</li>
            </ul>
            <div class="flex flex-wrap gap-2">
              <Link to={P.reference as any} class={`bg-primary text-primary-foreground ${pill}`}>API reference <ArrowRight class="h-4 w-4" /></Link>
              <a href={`${P.docs}#sdks`} class={`border ${pill} hover:bg-muted`}>Client libraries</a>
            </div>
          </div>
          <CodeTabs tone="dark" title="Search, then fix" tabs={HERO_CODE} />
        </section>

        <DocSection id="parity" title="Everything the site can do" lead="Each member action has an endpoint, behind a scope the member picks on the consent screen.">
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="platform-parity">
            <For each={PARITY}>{([what, how]) => (
              <li class="flex flex-col rounded-2xl border bg-card px-4 py-3"><span class="font-semibold">{what}</span><code class="mt-0.5 text-[11px] text-open">{how}</code></li>)}</For>
          </ul>
        </DocSection>

        <DocSection id="use-cases" title="What people build" lead="Each one names the parts of the API it uses, and where to start.">
          <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <For each={USE_CASES}>{(u) => (
              <Card class="flex flex-col p-5" data-testid="use-case"><h3 class="font-semibold">{u.title}</h3>
                <p class="mt-1 font-mono text-[11px] text-open">{u.uses}</p>
                <p class="mt-2 flex-1 text-sm text-muted-foreground">{u.text}</p>
                <Link to={u.to as any} class="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">{u.cta} <ArrowRight class="h-3.5 w-3.5" /></Link></Card>)}</For>
          </div>
        </DocSection>

        <DocSection id="get-started" title="Get started" lead="From nothing to an app members can connect, in an afternoon.">
          <div class="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <ol class="space-y-3">
              <For each={STEPS}>{([t, d, cta, to], i) => (
                <li class="flex gap-3 rounded-3xl border bg-card p-4">
                  <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ice text-sm font-semibold text-primary">{i() + 1}</span>
                  <div class="min-w-0 flex-1"><div class="font-semibold">{t}</div><p class="text-sm text-muted-foreground">{d}</p></div>
                  <Link to={to as any} class="self-center whitespace-nowrap text-sm font-medium text-primary hover:underline">{cta}</Link>
                </li>)}</For>
            </ol>
            <div class="space-y-3">
              <Code lang="bash" title="Your first request" code={'curl "https://internetadventurer.com/api/external/v1/open/search?q=lisbon&kind=city"'} />
              <Card class="p-5"><h3 class="mb-2 font-semibold">Our promises to members</h3>
                <ul class="space-y-3 text-sm"><For each={PROMISES}>{(p) => <li class="flex gap-2"><p.icon class="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span>{p.text}</span></li>}</For></ul></Card>
            </div>
          </div>
        </DocSection>

        <DocSection id="offer" title="Everything in the platform">
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <For each={OFFER}>{(o) => (
              <Card class="p-4"><o.icon class="h-5 w-5 text-open" aria-hidden="true" />
                <h3 class="mt-2 font-semibold">{o.title}</h3><p class="mt-1 text-sm text-muted-foreground">{o.text}</p></Card>)}</For>
          </div>
        </DocSection>

        <Showcase />

        <div class="night topo rounded-[28px] p-8 text-center text-white ring-1 ring-white/10">
          <div class="font-display text-3xl font-semibold">Build something people will want to connect.</div>
          <p class="mx-auto mt-2 text-sm text-white/75">Every member with an app gets the Developer badge. Approved apps can join the gallery, and we'll write up the best ones.</p>
          <Link to={P.newApp as any} class={`mt-5 bg-primary text-primary-foreground ${pill}`}>Create your first app <ArrowRight class="h-4 w-4" /></Link>
        </div>
      </div>
    </PlatformPage>
  );
}

/** Approved apps that chose to be listed. */
export function Showcase(props: { title?: string; all?: boolean; category?: string }) {
  const q = useQuery(() => ({ queryKey: ["public-apps"], queryFn: () => get<{ apps: any[] }>("/api/v1/public/apps"), staleTime: 300_000 }));
  const apps = () => { const all = (q.data?.apps ?? []).filter((a: any) => !props.category || a.category === props.category); return props.all ? all : all.slice(0, 6); };
  return (
    <section aria-labelledby="showcase-h" data-testid="app-showcase">
      <div class="mb-4 flex flex-wrap items-baseline gap-3">
        <h2 id="showcase-h" class="font-display text-2xl font-semibold">{props.title ?? "Built on Internet Adventurer"}</h2>
        <Show when={!props.all}><Link to={P.gallery as any} class="text-sm text-primary hover:underline">The whole gallery</Link></Show>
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
                <Show when={a.privacy_url}><a href={a.privacy_url} target="_blank" rel="noopener" class="text-muted-foreground hover:underline">Privacy</a></Show>
                <Show when={a.case_study}><Link to="/platform/case-studies/$slug" params={{ slug: a.case_study }} class="text-primary hover:underline">Case study</Link></Show>
                <Show when={a.members}><span class="ml-auto text-xs text-muted-foreground">{a.members} members connected</span></Show>
              </div>
            </Card>)}</For>
        </div>
      </Show>
    </section>
  );
}

/** The categories apps can choose (server: extapi.ts CATEGORIES); the gallery filters by them. */
export const CATEGORIES = ["Personal sites and blogs", "Travel journals", "Maps and visualisation", "Trackers and wearables", "Check-in apps",
  "Trip planning", "AI assistants", "Photos and media", "Games", "Community and clubs", "Research and data", "Productivity and automation", "Developer tools"];

export function AppGallery() {
  const [cat, setCat] = createSignal("");
  return (
    <PlatformPage testid="app-gallery" title="The app gallery" crumbs={[{ to: P.gallery, label: "Gallery" }]}
      subtitle="Personal sites, tools and communities built on the Internet Adventurer API. Every one was reviewed, publishes a privacy policy and terms, and asks members before it sees anything.">
      <div class="space-y-8">
        <label class="flex flex-wrap items-center gap-2 text-sm"><span class="font-medium">Category</span>
          <select class="h-9 rounded-xl border bg-card px-3" value={cat()} onChange={(e) => setCat(e.currentTarget.value)} data-testid="gallery-category">
            <option value="">All categories</option><For each={CATEGORIES}>{(c) => <option value={c}>{c}</option>}</For></select></label>
        <Showcase title="Apps" all category={cat() || undefined} />
        <section aria-labelledby="join-h" class="grid gap-4 md:grid-cols-3">
          <h2 id="join-h" class="sr-only">Join the gallery</h2>
          <Card><CardHeader title="List your app" subtitle="Accept the app guidelines and request review from your app's page. Once approved, turn on the gallery listing." />
            <CardContent class="flex gap-3 text-sm"><Link to={P.guidelines as any} class="text-primary hover:underline">Guidelines</Link><Link to={P.dashboard as any} class="text-primary hover:underline">Dashboard</Link></CardContent></Card>
          <Card><CardHeader title="Share what you learn" subtitle="Questions, recipes and show-and-tell: write to us and we'll feature it." />
            <CardContent class="flex gap-3 text-sm"><Link to="/community" class="text-primary hover:underline">Community</Link><Link to="/contact" class="text-primary hover:underline">Contact</Link></CardContent></Card>
          <Card><CardHeader title="Contribute" subtitle="The OpenAPI document, SDKs and MCP server are open now; the code follows with the first public release." />
            <CardContent class="flex gap-3 text-sm"><a href="/api/external/v1/openapi.json" class="text-primary hover:underline">OpenAPI</a><Link to={P.docs as any} hash="sdks" class="text-primary hover:underline">SDKs</Link></CardContent></Card>
        </section>
      </div>
    </PlatformPage>
  );
}

export function CaseStudy() {
  const params = useParams({ strict: false }) as () => { slug?: string };
  const s = () => CASE_STUDIES[params().slug ?? ""];
  return (
    <Show when={s()} fallback={<div><PageHeader title="No such case study" /><Link to={P.gallery as any} class="text-primary hover:underline">The gallery</Link></div>}>
      {(c) => (
        <PlatformPage testid="case-study" title={c().title} subtitle={c().summary} crumbs={[{ to: P.gallery, label: "Gallery" }, { to: P.gallery, label: "Case study" }]}>
        <article class="space-y-6">
          <div class="grid gap-3 sm:grid-cols-3">
            <For each={c().facts}>{(f) => <Card class="p-4"><div class="text-xs uppercase tracking-wider text-muted-foreground">{f[0]}</div><div class="mt-1 font-semibold">{f[1]}</div></Card>}</For>
          </div>
          <For each={c().sections}>{(sec) => (
            <section class="space-y-2">
              <h2 class="font-display text-xl font-semibold">{sec.title}</h2>
              <For each={sec.body}>{(p) => <p class="text-sm leading-relaxed">{p}</p>}</For>
              <Show when={sec.code}><Code code={sec.code!} lang={sec.lang ?? "typescript"} /></Show>
            </section>)}</For>
          <Card class="p-5"><div class="flex flex-wrap items-center gap-3">
            <Radio class="h-5 w-5 text-primary" aria-hidden="true" />
            <span class="flex-1 text-sm">Uses: <For each={c().uses}>{(u, i) => <><Badge variant="outline">{u}</Badge>{i() < c().uses.length - 1 ? " " : ""}</>}</For></span>
            <a href={c().site} target="_blank" rel="noopener" class="text-sm text-primary hover:underline">Visit {new URL(c().site).host}</a>
          </div></Card>
        </article>
        </PlatformPage>)}
    </Show>
  );
}
