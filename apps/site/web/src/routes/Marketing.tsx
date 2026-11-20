/**
 * Public pages: /use-cases (why people use it) and /features (every view, grouped by hub). Both are prerendered at
 * deploy time (scripts/snapshot.ts), so they load instantly and read well to search engines and link previews.
 */
import { For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { Archive, ArrowRight, Download, Gamepad2, Globe2, Heart, Lock, MapPinned, Plane, Search, Share2, Shield, Sparkles, WifiOff } from "@lucide/solid";
import { HUBS } from "~/lib/hubs";

const SIGNUP = "/authentication/signup";
const Free = () => (
  <div class="night topo mt-10 rounded-[28px] p-8 text-center text-white ring-1 ring-white/10" data-testid="free-cta">
    <div class="font-display text-3xl font-semibold">Free and open data, all of it.</div>
    <p class="mx-auto mt-2 max-w-xl text-sm text-white/75">No subscription, no ads, nothing sold, and the code goes open source with our first public release. Create your account, connect your history, and your map fills in on its own.</p>
    <a href={SIGNUP} class="aurora mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Create your free account <ArrowRight class="h-4 w-4" /></a>
  </div>
);
const Hero = (p: { eyebrow: string; title: string; text: string }) => (
  <header class="poster mb-8 rounded-[28px] px-6 py-10 md:px-10 md:py-14">
    <div class="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{p.eyebrow}</div>
    <h1 class="mt-2 max-w-3xl font-display text-4xl font-semibold leading-tight md:text-5xl">{p.title}</h1>
    <p class="mt-4 max-w-2xl text-base text-muted-foreground">{p.text}</p>
    <div class="mt-6 flex flex-wrap gap-3">
      <a href={SIGNUP} class="aurora inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Create your free account</a>
      <Link to="/games" class="inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold">Play without an account</Link>
    </div>
  </header>
);

const CASES = [
  { icon: Archive, title: "Bring your history, keep it forever", text: "Your check-ins, location history, photos, lists and tips from the apps and devices you've used: Google Timeline, check-in apps like Swarm, GPX, KML, GeoJSON and your photo library, merged into one timeline that's yours: export it as CSV, JSON, KML, GPX, a ZIP with your photos or a PDF of your life on the map.",
    points: ["Full export in one click", "Photos in your download", "Backed up daily to separate storage"] },
  { icon: Globe2, title: "See your whole world at once", text: "One map of everywhere you've been and everywhere you've saved. An atlas that colours in countries, states and cities. A passport with a stamp for every country, and the numbers behind it all.",
    points: ["Visited vs still-to-go map", "Countries, regions and cities", "Shareable passport"] },
  { icon: MapPinned, title: "Measure it against the world's best", text: "National and state parks, UNESCO sites, wonders of the world and the best-of lists, each one a layer with your progress, every fact credited to its source and every guide one link away.",
    points: ["Parks, UNESCO and wonders", "Best-of lists with links out", "Your progress per country and city"] },
  { icon: Plane, title: "Relive trips, automatically", text: "Trips are found in your history on their own, from the day you left home to the day you got back, with a written journal, your photos, the route and who you were with.",
    points: ["Trip journals with photos", "Year in review for every year", "Time machine: this day, years ago"] },
  { icon: Search, title: "Plan the next one from what's left", text: "The places you saved but never visited, and the parks and wonders you haven't seen, clustered into trips worth taking and sent to Google Maps in a tap. Day-by-day agendas that tick themselves off are next.",
    points: ["Next journeys from your gaps", "Best of by country and city", "Routes in Google Maps"] },
  { icon: Share2, title: "A community you choose to join", text: "Leaderboards, explorer pages and the community's best places, made only from totals. Your checkins, times and homes are never public, one switch makes your page private, and circles for friends, close friends and family are on the way.",
    points: ["Checkins never public", "One-switch private page", "Unlisted journal links"] },
  { icon: Gamepad2, title: "Play with real places", text: "A daily guess-the-place round, higher or lower, live races against other explorers and challenges you can send a friend. Built from real places and landmarks.",
    points: ["Daily boards", "Live race rooms", "Challenge a friend"] },
];

const NEXT = [
  { title: "Every import, one timeline", text: "Google Timeline, Arc, GPX from any tracker, KML, GeoJSON and your photo library, merged into real places." },
  { title: "Place pages, globe to street", text: "Every country, region and city: its parks, trails, landmarks, best-of lists and community bests, with every source credited." },
  { title: "Circles", text: "Friends, close friends and family each see exactly as much of your history and whereabouts as you choose." },
  { title: "Our own check-ins", text: "Check in from our own apps, federated over ActivityPub, so your map never depends on one company again." },
  { title: "Tours and trips with friends", text: "Themed tours you can finish (every battlefield and fort in America, national parks of the world), the best places this weekend for you, and trips planned with friends from your shared profiles." },
  { title: "Seasons and vacations", text: "Where people from your region go each month, when everyone visits a place, and the best time to go, from the community, climate and holidays." },
  { title: "Open data, given back", text: "Everything we resolve from open data, published as a free API and archive with every source and license." },
  { title: "AI that cites its work", text: "Ask your history, plan from your gaps, write your recaps, on open models where possible, with every answer linked to the visits behind it." },
];

export function UseCases() {
  return (
    <div data-testid="use-cases">
      <Hero eyebrow="Use cases" title="Everywhere you've been, everything worth seeing."
        text="Internet Adventurer is a free, open-data home for your location history, going open source with its first public release. Bring years of checkins, see them as one map of real places, and compare them with the world's parks, wonders and best-of lists, and with explorers who chose to share." />
      <div class="grid gap-4 md:grid-cols-2">
        <For each={CASES}>{(c, i) => (
          <section class="rounded-[24px] border bg-card p-6" id={`case-${i() + 1}`}>
            <div class="flex items-center gap-3"><div class="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><c.icon class="h-5 w-5" /></div>
              <h2 class="font-display text-xl font-semibold">{c.title}</h2></div>
            <p class="mt-3 text-sm text-muted-foreground">{c.text}</p>
            <ul class="mt-4 flex flex-wrap gap-2"><For each={c.points}>{(p) => <li class="rounded-full bg-muted px-3 py-1 text-xs">{p}</li>}</For></ul>
          </section>)}</For>
      </div>
      <section class="mt-10" data-testid="next">
        <h2 class="font-display text-2xl font-semibold">Where it's headed</h2>
        <p class="mt-1 text-sm text-muted-foreground">Built in the open, one phase at a time.</p>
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
  { icon: Sparkles, title: "Imports itself", text: "Connect a source and your history comes in on its own in the background, refreshed on demand, with every place matched to open data." },
  { icon: Search, title: "Search everything", text: "Press ⌘K for places, neighborhoods, landmarks, explorers and lists, typos and all." },
  { icon: Download, title: "Every export", text: "CSV, JSON, KML for maps, a ZIP of photos, a full archive and a PDF of your life on the map." },
  { icon: WifiOff, title: "Works offline, stays up", text: "Save a copy on your device and browse with no connection. If the database or a source has a bad day, the site keeps showing your travels from a saved copy and says plainly what's wrong." },
  { icon: Shield, title: "Yours, and locked down", text: "Row-level security keeps your data yours. Only totals ever go public, and you can switch even those off." },
  { icon: Heart, title: "Free, and going open source", text: "No plans, no paywall, no ads. Open map and places data keeps it that way, and the code opens up with our first public release." },
];

export function Features() {
  return (
    <div data-testid="features">
      <Hero eyebrow="Features" title="Everything Internet Adventurer does, and it's all free."
        text="Five hubs, more than twenty views, and the plumbing that keeps your history safe. Every page below, explained, all free." />
      <For each={HUBS.filter((h) => h.pages.length)}>{(h) => (
        <section class="mb-10" id={h.id}>
          <div class="mb-3 flex items-end justify-between gap-4">
            <div><h2 class="font-display text-2xl font-semibold">{h.label}</h2><p class="text-sm text-muted-foreground">{h.blurb}</p></div>
            <Link to={h.to as any} class="hidden shrink-0 text-sm font-semibold text-primary sm:block">Open {h.short} →</Link>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <For each={h.pages.filter((p) => !["/features", "/use-cases"].includes(p.to))}>{(p) => (
              <Link to={p.to as any} class="rounded-2xl border bg-card p-4 transition hover:border-primary/40">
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
            <div class="rounded-2xl border bg-card p-4"><div class="flex items-center gap-2 font-semibold"><f.icon class="h-4 w-4 text-primary" />{f.title}</div>
              <p class="mt-1.5 text-sm text-muted-foreground">{f.text}</p></div>)}</For>
        </div>
        <p class="mt-3 text-xs text-muted-foreground"><Lock class="inline h-3 w-3" /> marks views that fill in from your own history once you sign in, free.</p>
      </section>
      <Free />
    </div>
  );
}
