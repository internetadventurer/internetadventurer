/**
 * Home: visitors get the light public page (PublicHome); members get their dashboard, a separate chunk (HomeDashboard.tsx)
 * that loads only for them, so a visitor never downloads its charts, tables and maps.
 */
import { LatestJourneys } from "~/features/publishing/JourneyLists";
import { useQuery } from "@tanstack/solid-query";
import { PlaceOfTheDay, SpinTheGlobe } from "~/components/Play";
import { Safe } from "~/components/Safe";
import { NearView } from "~/components/NearView";
import { Link } from "@tanstack/solid-router";
import { For, lazy, Show } from "solid-js";
import { get } from "~/lib/api";
import { compact, n } from "~/lib/utils";
import { Community } from "~/components/Headline";
import { approved, LOGIN, SIGNUP, useSession } from "~/lib/session";
import { ArrowRight } from "@lucide/solid";

const Dashboard = lazy(() => import("./HomeDashboard"));

export default function Overview() {
  const ses = useSession();
  return (
    <Show when={ses.data} fallback={<div class="h-[520px] animate-pulse rounded-[28px] band-navy opacity-60" />}>
      <Show when={approved(ses.data)} fallback={<PublicHome />}><Dashboard /></Show>
    </Show>
  );
}

/** Visitors (and members waiting for approval): the new home. What Internet Adventurer is, how it works, the community,
 * and the open foundations, then a taste of Play. */
function PublicHome() {
  const ses = useSession();
  return (
    <>
      <Show when={ses.data?.user?.status === "pending"}>
        <div class="mb-5 rounded-3xl border bg-paper p-4 text-sm">
          <b>Thanks for joining, {ses.data!.user.name}!</b> Your account is waiting for approval. Meanwhile, connect your history
          from your <Link to="/account" class="font-semibold text-sky-ink underline">Account</Link> page, so it's ready the moment you're in.
        </div>
      </Show>
      <Welcome />
      <NearView minHeight={320} margin="150px 0px" testid="latest-journeys-slot"><LatestJourneys /></NearView>
      <NearView minHeight={420} margin="150px 0px"><PlayStrip /></NearView>
    </>
  );
}

/** A taste of Play on Home: today's mystery place and the globe to spin. */
export function PlayStrip() {
  return (
    <div class="my-6 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" data-testid="play-strip">
      <div class="space-y-3"><Safe label="Place of the day"><PlaceOfTheDay /></Safe>
        <Link to="/games" class="block rounded-2xl border p-4 text-sm hover:bg-surface"><b>More games →</b> Guess where, Higher or lower, and live races with friends.</Link></div>
      <Safe label="Spin the globe"><SpinTheGlobe compact /></Safe>
    </div>
  );
}

const PILLARS = [
  { t: "One archive, every source", d: "Check-in apps, Google Timeline, GPS tracks and your photos merged into one record of your places that outlives any app, exportable in full." },
  { t: "Every fact credited", d: "Each visit keeps where it came from and each place fact its source, so you can trust what you see and show others why." },
  { t: "Shared on your terms", d: "Private by default. Circles for partner, family and friends, each at the precision you choose, and the public only when you opt in." },
  { t: "Open to your tools", d: "An open API, an MCP server and our phone app: any app or assistant you authorize reads exactly what you allowed, and you can take it back." },
];
// the second pillar: the open guide to every place (server/features/guide.ts, street.ts, contribute.ts)
const PLACES = [
  { t: "Who does what, in every state", d: "Power, water, trash, taxes, licences, courts and voting for all 50 states and DC, each with the official page that says so.", to: "/place/florida-q812/guide" },
  { t: "Any US address, answered", d: "Type a street address: who supplies power, gas and water, the flood zone and the districts. We keep nothing you type.", to: "/places/street" },
  { t: "Open data anyone can use", d: "Every fact we research is CC0, with its source and the day we checked it. Download it, or use the API.", to: "/open/data" },
  { t: "Built by people who know", d: "Lawyers, accountants, utility workers and locals add what they know, with a source. An editor checks every fact.", to: "/open/contribute" },
];
const STEPS = [
  { t: "Create your account", d: "Email and password. You start private." },
  { t: "Bring your history", d: "Connect a check-in app, or add timelines, GPS tracks and photos. Every record keeps its source." },
  { t: "See it, share it, use it", d: "Your map, trips and lifetime stats; circles when you want them; and the apps you choose to connect." },
];

function Welcome() {
  const nums = useQuery(() => ({ queryKey: ["numbers"], queryFn: () => get("/api/v1/public/numbers"), staleTime: 600_000 }));
  return (
    <div class="space-y-14 pb-6" data-testid="home">
      <section class="grid items-center gap-10 pt-6 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <div class="inline-flex items-center gap-2 rounded-full border bg-paper px-3 py-1 text-xs font-medium text-muted">
            <span class="h-1.5 w-1.5 rounded-full bg-sea-ink" />Free · open data · private by default</div>
          <h1 class="mt-5 text-5xl font-extrabold leading-[1.0] tracking-tight md:text-7xl">Everywhere you've been.<br />
            <span class="text-beacon-ink">Everything worth seeing.</span></h1>
          <p class="mt-5 text-lg leading-relaxed text-muted">Internet Adventurer keeps the record of your places, and opens up every
            place on the map. Bring your past from every app into one archive that's yours for good. Then look up any state, city or US street to see
            who runs what, from official sources.</p>
          <div class="mt-7 flex flex-wrap gap-3">
            <a href={SIGNUP} class="inline-flex items-center gap-2 rounded-xl bg-action px-5 py-3 text-sm font-semibold text-on-action hover:opacity-90">
              Create your free account<ArrowRight class="h-4 w-4" /></a>
            <Link to="/community" class="inline-flex items-center gap-2 rounded-xl border bg-paper px-5 py-3 text-sm font-semibold hover:bg-surface">Explore the community</Link>
          </div>
          <p class="mt-4 text-sm text-muted">Already a member? <a href={LOGIN} class="font-semibold text-sky-ink hover:underline">Sign in</a></p>
          <Show when={nums.data}>{(d) => (
            <dl class="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t pt-6" data-testid="home-numbers">
              <For each={[[d().countries, "Countries"], [d().places, "Places"], [d().sites, "Wonders and sites"]] as [number, string][]}>{([v, l]) => (
                <div><dt class="text-xs text-muted">{l}</dt><dd class="mt-1 text-2xl font-semibold tabular-nums">{v >= 10_000 ? compact(v) : n(v)}</dd></div>)}</For>
            </dl>)}</Show>
        </div>
        <Community public />
      </section>

      <section>
        <h2 class="text-2xl font-semibold tracking-tight">A record of your places that's yours for good</h2>
        <div class="mt-5 grid gap-px overflow-hidden rounded-2xl border bg-line sm:grid-cols-2 lg:grid-cols-4">
          <For each={PILLARS}>{(p, i) => (
            <div class="bg-paper p-6"><div class="text-xs font-semibold text-sky-ink">0{i() + 1}</div>
              <div class="mt-2 font-semibold">{p.t}</div><p class="mt-1.5 text-sm text-muted">{p.d}</p></div>)}</For>
        </div>
      </section>

      <section data-testid="home-places">
        <h2 class="text-2xl font-semibold tracking-tight">And the open guide to every place</h2>
        <p class="mt-1 text-sm text-muted">Moving, visiting or just curious: the most complete open view of a place, free for everyone.</p>
        <div class="mt-5 grid gap-px overflow-hidden rounded-2xl border bg-line sm:grid-cols-2 lg:grid-cols-4">
          <For each={PLACES}>{(p) => (
            <a href={p.to} class="group bg-paper p-6 hover:bg-surface/40"><div class="font-semibold group-hover:text-sky-ink">{p.t} →</div>
              <p class="mt-1.5 text-sm text-muted">{p.d}</p></a>)}</For>
        </div>
      </section>

      <section class="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 class="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol class="mt-5 space-y-4">
            <For each={STEPS}>{(s, i) => (
              <li class="flex gap-4"><span class="grid h-8 w-8 shrink-0 place-items-center rounded-full border text-sm font-semibold">{i() + 1}</span>
                <div><div class="font-semibold">{s.t}</div><p class="text-sm text-muted">{s.d}</p></div></li>)}</For>
          </ol>
        </div>
        <div class="rounded-3xl border bg-paper p-6">
          <h2 class="text-2xl font-semibold tracking-tight">Open by design</h2>
          <p class="mt-2 text-sm text-muted">Like a library, not a bookshop: free, kept for the long term, and better the more people care
            for it. Built on open data with every source credited, private until you opt in, federated over ActivityPub, and open source.</p>
          <div class="mt-4 flex flex-wrap gap-2 text-sm">
            <For each={[["/open", "About"], ["/open/vision", "The vision"], ["/open/data", "Open data"], ["/open/contribute", "Contribute"], ["/open/governance", "Governance"], ["/platform", "Build on it"], ["/legal", "Data flows and terms"]] as const}>{([to, l]) => (
              <Link to={to} class="rounded-full border px-3 py-1.5 hover:bg-surface">{l} →</Link>)}</For>
          </div>
        </div>
      </section>
    </div>
  );
}

