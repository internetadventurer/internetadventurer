/**
 * Public pages: /use-cases (why people use it) and /features (every view, grouped by hub). Both are prerendered at
 * deploy time (scripts/snapshot.ts), so they load instantly and read well to search engines and link previews.
 */
import { For, Show } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { Archive, ArrowRight, Download, Gamepad2, Globe2, Heart, Lock, MapPinned, Plane, Search, Share2, Shield, Sparkles, WifiOff } from "@lucide/solid";
import { HUBS } from "~/lib/hubs";

const LOGIN = "/authentication/login";
const Free = () => (
  <div class="night topo mt-10 rounded-[28px] p-8 text-center text-white ring-1 ring-white/10" data-testid="free-cta">
    <div class="font-display text-3xl font-semibold">All of it is free.</div>
    <p class="mx-auto mt-2 max-w-xl text-sm text-white/75">No subscription, no ads, no selling your data. Sign in with your Foursquare account and your history fills in on its own.</p>
    <a href={LOGIN} class="aurora mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Start free with Foursquare <ArrowRight class="h-4 w-4" /></a>
  </div>
);
const Hero = (p: { eyebrow: string; title: string; text: string }) => (
  <header class="poster mb-8 rounded-[28px] px-6 py-10 md:px-10 md:py-14">
    <div class="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{p.eyebrow}</div>
    <h1 class="mt-2 max-w-3xl font-display text-4xl font-semibold leading-tight md:text-5xl">{p.title}</h1>
    <p class="mt-4 max-w-2xl text-base text-muted-foreground">{p.text}</p>
    <div class="mt-6 flex flex-wrap gap-3">
      <a href={LOGIN} class="aurora inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold">Sign in free</a>
      <Link to="/games" class="inline-flex items-center gap-2 rounded-full border bg-card px-5 py-2.5 text-sm font-semibold">Play without an account</Link>
    </div>
  </header>
);

const CASES = [
  { icon: Archive, title: "Never lose a decade of travel", text: "Every checkin, photo, list and tip you ever made on Foursquare and Swarm, kept in a complete archive you can download any time: CSV, JSON, a ZIP with your photos, and a PDF of your life on Foursquare. If services go away, a magic link still gets you in to your copy.",
    points: ["Full export in one click", "Photos in your download, archived on request", "Backed up daily to separate storage"] },
  { icon: Globe2, title: "See your whole world at once", text: "One map of everywhere you've been and everywhere you've saved. An atlas that colours in countries, states and cities. A passport with a stamp for every country, and the numbers behind it all.",
    points: ["Visited vs still-to-go map", "Countries, regions and cities", "Shareable passport"] },
  { icon: Plane, title: "Relive trips, automatically", text: "Trips are found in your history on their own, from the day you left home to the day you got back, with a written journal, your photos (labelled with the landmark and neighborhood), the route and who you were with.",
    points: ["Trip journals with photos", "Year in review for every year", "Time machine: this day, years ago"] },
  { icon: MapPinned, title: "Plan the next one from what you saved", text: "The places you saved but never visited are clustered into trips worth taking, ranked with your best-of lists, and sent to Google Maps as a route in a tap.",
    points: ["Next journeys from saved places", "Best of by country and city", "Routes in Google Maps"] },
  { icon: Gamepad2, title: "Play with real places", text: "A daily guess-the-place round, higher or lower, live races against other explorers and challenges you can send a friend. Built from real venues and landmarks.",
    points: ["Daily boards", "Live race rooms", "Challenge a friend"] },
  { icon: Share2, title: "Share as much or as little as you like", text: "An explorer page with your totals for the leaderboards, a story to compare with a friend, unlisted links for single trip journals. Your checkins, times and homes are never public, and one switch makes your page private.",
    points: ["Checkins never public", "One-switch private page", "Unlisted journal links"] },
];

export function UseCases() {
  return (
    <div data-testid="use-cases">
      <Hero eyebrow="Use cases" title="Your travel history, finally doing something for you."
        text="Internet Adventurer turns years of Foursquare and Swarm checkins into a map, a story, an archive and a game. Here's what explorers use it for." />
      <div class="grid gap-4 md:grid-cols-2">
        <For each={CASES}>{(c, i) => (
          <section class="rounded-[24px] border bg-card p-6" id={`case-${i() + 1}`}>
            <div class="flex items-center gap-3"><div class="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><c.icon class="h-5 w-5" /></div>
              <h2 class="font-display text-xl font-semibold">{c.title}</h2></div>
            <p class="mt-3 text-sm text-muted-foreground">{c.text}</p>
            <ul class="mt-4 flex flex-wrap gap-2"><For each={c.points}>{(p) => <li class="rounded-full bg-muted px-3 py-1 text-xs">{p}</li>}</For></ul>
          </section>)}</For>
      </div>
      <p class="mt-8 text-center text-sm"><Link to="/features" class="font-semibold text-primary underline">See every feature →</Link></p>
      <Free />
    </div>
  );
}

const PLATFORM = [
  { icon: Sparkles, title: "Syncs itself", text: "Your history downloads in the background and stays current as you check in, with real-time updates from Foursquare." },
  { icon: Search, title: "Search everything", text: "Press ⌘K for places, neighborhoods, landmarks, explorers and lists, typos and all." },
  { icon: Download, title: "Every export", text: "CSV, JSON, KML for maps, a ZIP of photos, a full archive and a PDF overview of your life on Foursquare." },
  { icon: WifiOff, title: "Works offline, stays up", text: "Save a copy on your device and browse with no connection. If the database or Foursquare has a bad day, the site keeps showing your travels from a saved copy and says plainly what's wrong." },
  { icon: Shield, title: "Yours, and locked down", text: "Row-level security keeps your data yours. Only totals ever go public, and you can switch even those off." },
  { icon: Heart, title: "Free", text: "No plans, no paywall, no ads. Open map and places data keeps it that way." },
];

export function Features() {
  return (
    <div data-testid="features">
      <Hero eyebrow="Features" title="Everything Internet Adventurer does, and it's all free."
        text="Five hubs, more than twenty views, and the plumbing that keeps your history safe. Every page below, explained." />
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
