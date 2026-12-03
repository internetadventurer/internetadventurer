/**
 * Public pages: /use-cases (why people use it) and /features (every view, grouped by hub). Both are prerendered at
 * deploy time (scripts/snapshot.ts), so they load instantly and read well to search engines and link previews.
 */
import { For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { Archive, ArrowRight, Download, Gamepad2, Globe2, HandHeart, Heart, Landmark, Languages, Lock, MapPinned, Plane, Search, Share2, Shield, Sparkles, WifiOff } from "@lucide/solid";
import { HUBS } from "~/lib/hubs";

const SIGNUP = "/authentication/signup";
const Free = () => (
  <div class="night topo mt-8 rounded-[28px] p-8 text-center text-white ring-1 ring-white/10" data-testid="free-cta">
    <div class="font-display text-3xl font-semibold">Free and open data, all of it.</div>
    <p class="mx-auto mt-2 text-sm text-white/75">No subscription, no ads, nothing sold, and the code goes open source with our first public release. Create your account, connect your history, and your map fills in on its own.</p>
    <a href={SIGNUP} class="aurora mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Create your free account <ArrowRight class="h-4 w-4" /></a>
  </div>
);
const Hero = (p: { eyebrow: string; title: string; text: string }) => (
  <header class="poster mb-8 rounded-[28px] px-6 py-10 md:px-10 md:py-14">
    <div class="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{p.eyebrow}</div>
    <h1 class="mt-2 font-display text-4xl font-semibold leading-tight md:text-5xl">{p.title}</h1>
    <p class="mt-4 text-base text-muted-foreground">{p.text}</p>
    <div class="mt-6 flex flex-wrap gap-3">
      <a href={SIGNUP} class="aurora inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Create your free account</a>
      <Link to="/games" class="inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold">Play without an account</Link>
    </div>
  </header>
);

/** The use cases only an archive like this can solve (docs/vision.md), told from the member's side; each title is a promise
 * the site keeps today. */
const CASES = [
  { icon: Archive, title: "Bring your history, keep it forever", text: "Rescue a check-in history before its app changes, and bring back the years a timeline lost: check-ins, Google Timeline, GPS tracks and your photos act as witnesses, each labelled by its source, in one archive that's yours. Export it all as CSV, JSON, KML, GPX, a ZIP with your photos or a PDF.",
    points: ["Every record keeps its source", "Full export in one click", "Backed up daily to separate storage"] },
  { icon: Globe2, title: "Lifetime stats that really are lifetime", text: "Days in each country, year by year; first and last visits; an atlas that colours in countries, states and cities; and a passport with a stamp for every country, across every source and decade you bring.",
    points: ["Days per country", "Countries, regions and cities", "Shareable passport"] },
  { icon: MapPinned, title: "Measure it against the world's best", text: "National and state parks, UNESCO sites, wonders of the world and the best-of lists, each one a layer with your progress, every fact credited to its source and every guide one link away.",
    points: ["Parks, UNESCO and wonders", "Best-of lists with links out", "Your progress per country and city"] },
  { icon: Plane, title: "Remember every place, and who was there", text: "When were you last here, and with whom? Trips are found in your history on their own, with a journal, your photos, the route and who you were with, and any trip, even one from years ago, can become a published journey.",
    points: ["Your own place pages", "Trip journals with photos", "Journeys from old trips"] },
  { icon: Search, title: "Plan the next one from what's left", text: "The places you saved but never visited, and the parks and wonders you haven't seen, clustered into trips worth taking and sent to Google Maps in a tap. Day-by-day agendas that tick themselves off are next.",
    points: ["Next journeys from your gaps", "Best of by country and city", "Routes in Google Maps"] },
  { icon: Share2, title: "Share each part as precisely as you choose", text: "Circles for partner, family, friends and the public, each seeing your history at its own precision, from the exact place to just the country. Your homes and privacy zones never leave, and the community sees only totals you opt into.",
    points: ["Circles with graded precision", "Privacy zones", "Opt-in community"] },
  { icon: Lock, title: "Your archive, for the tools you choose", text: "Connect an app or an AI assistant to your own archive through our open API and MCP server, with only the scopes you tick and a one-click disconnect. Check in from our phone app, or federate your check-ins over ActivityPub, so no single app owns your map.",
    points: ["Open API and MCP", "Phone app", "ActivityPub, when you choose"] },
  { icon: Landmark, title: "Know any place before you go", text: "A guide for every state and city: who supplies power and water, who takes the trash, who collects each tax, where to register a car, vote or start a company, each with the official page and the day we checked it. For any US address, the street lookup names the utilities, the flood zone and the districts, and keeps nothing you type.",
    points: ["All 50 states and DC", "Every fact from an official page", "Open data (CC0) in five languages"] },
  { icon: Gamepad2, title: "Play with real places", text: "A daily guess-the-place round, higher or lower, live races against other explorers and challenges you can send a friend. Built from real places and landmarks.",
    points: ["Daily boards", "Live race rooms", "Challenge a friend"] },
];

/** The roadmap's Next and Later (docs/vision.md), in the member's words. */
const NEXT = [
  { title: "One event, many witnesses", text: "A check-in, a GPS stop, a workout and photos from the same hour merged into one visit, with a confidence and every source shown." },
  { title: "A portable legacy", text: "A published export format (GeoJSON and ActivityStreams) that round-trips, so a life's places can be handed to someone else and opened." },
  { title: "Answers from your own archive", text: "Ask \"when was I last in Lisbon, and with whom?\" and get an answer linked to the records behind it. No record, no answer. Off unless you turn it on." },
  { title: "Delays per circle", text: "Let family see where you are now and friends only after you've left, each circle on its own delay." },
  { title: "A quiet digest", text: "On this day and trip recaps from across your sources, and silence when there's nothing worth saying." },
  { title: "Recommendations from people you trust", text: "Places your circle has actually been near here, from real visits, with no ads." },
  { title: "Trips as shared projects", text: "Goals like every national park, tasks and owners, and nothing shared or exported without approval." },
  { title: "Giving back to open data", text: "Confirmations and closures from people who were there, published as aggregates for open place data." },
];

export function UseCases() {
  return (
    <div data-testid="use-cases">
      <Hero eyebrow="Use cases" title="What a record of your places is for."
        text="Internet Adventurer is your life in places, and the open guide to every place: one archive from every app and device you've used, shared only as precisely as you choose, beside an open guide to who runs what in every place, every fact with its source. Free, on open data, and open source from its first public release." />
      <div class="grid gap-4 md:grid-cols-2">
        <For each={CASES}>{(c, i) => (
          <section class="rounded-[24px] border bg-card p-6" id={`case-${i() + 1}`}>
            <div class="flex items-center gap-3"><div class="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><c.icon class="h-5 w-5" /></div>
              <h2 class="font-display text-xl font-semibold">{c.title}</h2></div>
            <p class="mt-3 text-sm text-muted-foreground">{c.text}</p>
            <ul class="mt-4 flex flex-wrap gap-2"><For each={c.points}>{(p) => <li class="rounded-full bg-muted px-3 py-1 text-xs">{p}</li>}</For></ul>
          </section>)}</For>
      </div>
      <section class="mt-8" data-testid="next">
        <h2 class="font-display text-2xl font-semibold">Where it's headed</h2>
        <p class="mt-1 text-sm text-muted-foreground">Built in the open, one phase at a time: intelligence only on top of a merged archive you control. <Link to="/open/vision" class="text-primary underline">The full roadmap</Link></p>
        <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <For each={NEXT}>{(x) => (
            <div class="rounded-2xl border border-dashed bg-card p-4"><div class="font-semibold">{x.title}</div>
              <p class="mt-1.5 text-sm text-muted-foreground">{x.text}</p></div>)}</For>
        </div>
      </section>
      <p class="mt-8 text-center text-sm"><Link to="/features" class="font-semibold text-primary underline">See every feature →</Link></p>
      <Free />
    </div>
  );
}

const PLATFORM = [
  { icon: Sparkles, title: "Imports itself", text: "Connect a source and your history comes in on its own in the background, refreshed on demand, with every place matched to open data and every record keeping its source." },
  { icon: Share2, title: "An open API and a phone app", text: "Everything you can do here, apps you authorize can do too: OAuth, webhooks, an MCP server and client libraries in seven languages. Our own iPhone and Android app is one of them." },
  { icon: HandHeart, title: "Contribute what you know", text: "Lawyers, accountants, utility workers and locals add who does what in a place, with its source. An editor checks each fact, and it joins the open data with your name on it." },
  { icon: Languages, title: "In your language", text: "English, Spanish, Catalan, French and German, with more on the way. Translators are contributors too." },
  { icon: Search, title: "Search everything", text: "Press ⌘K for places, neighborhoods, landmarks, explorers and lists, typos and all." },
  { icon: Download, title: "Every export", text: "CSV, JSON, KML for maps, a ZIP of photos, a full archive and a PDF of your life on the map." },
  { icon: WifiOff, title: "Works offline, stays up", text: "Save a copy on your device and browse with no connection. If the database or a source has a bad day, the site keeps showing your travels from a saved copy and says plainly what's wrong." },
  { icon: Shield, title: "Yours, and locked down", text: "Row-level security keeps your data yours. You start private; if you make your page public, only your totals show." },
  { icon: Heart, title: "Free, and going open source", text: "No paid tiers, no paywall, no ads. Open map and places data keeps it that way, and the code opens up with our first public release." },
];

export function Features() {
  return (
    <div data-testid="features">
      <Hero eyebrow="Features" title="Everything Internet Adventurer does, and it's all free."
        text="One archive of your places from every source, the views that make sense of it, the controls that keep it yours, and the open API that lets your other tools use it. Every page below, explained, all free." />
      <For each={HUBS.filter((h) => h.pages.length)}>{(h) => (
        <section class="mb-8" id={h.id}>
          <div class="mb-3 flex items-end justify-between gap-4">
            <div><h2 class="font-display text-2xl font-semibold">{h.label}</h2><p class="text-sm text-muted-foreground">{h.blurb}</p></div>
            <Link to={h.to as any} class="hidden shrink-0 text-sm font-semibold text-primary sm:block">Open {h.short} →</Link>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <For each={h.pages.filter((p) => !["/features", "/use-cases"].includes(p.to))}>{(p) => (
              <Link to={p.to as any} class="rounded-3xl border bg-card p-4 transition hover:border-primary/40">
                <div class="flex items-center gap-2 font-semibold"><p.icon class="h-4 w-4 text-primary" />{p.label}
                  <Show when={!p.public}><Lock class="ml-auto h-3.5 w-3.5 text-muted-foreground" aria-label="with a free account" /></Show></div>
                <p class="mt-1.5 text-sm text-muted-foreground">{p.blurb}</p>
              </Link>)}</For>
          </div>
        </section>)}</For>
      <section class="mb-4">
        <h2 class="mb-3 font-display text-2xl font-semibold">Under the hood</h2>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <For each={PLATFORM}>{(f) => (
            <div class="rounded-3xl border bg-card p-4"><div class="flex items-center gap-2 font-semibold"><f.icon class="h-4 w-4 text-primary" />{f.title}</div>
              <p class="mt-1.5 text-sm text-muted-foreground">{f.text}</p></div>)}</For>
        </div>
        <p class="mt-3 text-xs text-muted-foreground"><Lock class="inline h-3 w-3" /> marks views that fill in from your own history once you sign in, free.</p>
      </section>
      <Free />
    </div>
  );
}
