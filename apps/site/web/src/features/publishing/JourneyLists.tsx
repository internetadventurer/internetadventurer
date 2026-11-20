/**
 * Published journeys where readers find them: on a destination's page (journeys through that country or city), and on
 * the homepage (the latest, and a random day from one of them). Nothing renders until there is something published.
 */
import { useQuery } from "@tanstack/solid-query";
import { Link } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { Shuffle } from "@lucide/solid";
import { get } from "~/lib/api";
import { Flag } from "~/components/Flag";
import { Button } from "~/components/ui/button";

type Item = { slug: string; title: string; summary: string | null; author: { name: string }; start: string; end: string; countries: string[]; days: number };

function JourneyCards(props: { items: Item[] }) {
  return <ul class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><For each={props.items}>{(j) => <li>
    <Link to="/journey/$slug" params={{ slug: j.slug }} class="block h-full rounded-3xl border bg-card p-4 transition hover:border-primary/50">
      <span class="flex gap-1">{j.countries.slice(0, 4).map((cc) => <Flag cc={cc} />)}</span>
      <span class="mt-1 block font-semibold">{j.title}</span>
      <Show when={j.summary}><span class="mt-1 line-clamp-2 block text-sm text-muted-foreground">{j.summary}</span></Show>
      <span class="mt-2 block text-xs text-muted-foreground">by {j.author.name} · {j.days} day{j.days === 1 ? "" : "s"} · {j.start}</span>
    </Link></li>}</For></ul>;
}

/** Journeys through a country, or a city in it. */
export function JourneysHere(props: { cc: string; city?: string; name: string }) {
  const q = useQuery(() => ({ queryKey: ["journeys-here", props.cc, props.city ?? ""], staleTime: 120_000,
    queryFn: () => get<{ journeys: Item[] }>("/api/v1/public/journeys", { cc: props.cc, ...(props.city ? { city: props.city } : {}), limit: 6 }) }));
  return <Show when={q.data?.journeys.length}>
    <section aria-labelledby="journeys-here" data-testid="journeys-here" class="space-y-3">
      <h2 id="journeys-here" class="text-xl font-semibold">Journeys through {props.name}</h2>
      <JourneyCards items={q.data!.journeys} />
      <p class="text-sm"><Link to="/newsletter" class="text-primary hover:underline">Get new journeys by email</Link>: an editor reads every issue first, and every issue has a one-click unsubscribe.</p>
    </section>
  </Show>;
}

/** The homepage strip: the latest published journeys and a random day from one of them. */
export function LatestJourneys() {
  const q = useQuery(() => ({ queryKey: ["journeys-latest"], staleTime: 120_000, queryFn: () => get<{ journeys: Item[] }>("/api/v1/public/journeys", { limit: 6 }) }));
  const day = useQuery(() => ({ queryKey: ["journeys-random-day"], staleTime: 0, queryFn: () => get<{ day: any }>("/api/v1/public/journeys/random-day") }));
  return <Show when={q.data?.journeys.length}>
    <section aria-labelledby="latest-journeys" data-testid="latest-journeys" class="my-10 space-y-4">
      <h2 id="latest-journeys" class="text-2xl font-semibold">Journeys from our explorers</h2>
      <Show when={day.data?.day}>{(d) => <div class="rounded-3xl border bg-card p-4 text-sm" data-testid="random-day">
        <p class="text-xs font-semibold uppercase tracking-wider text-primary">A random travel day</p>
        <p class="mt-1"><b>{d().label} of {d().of}</b>{d().date ? ` · ${d().date}` : ""}{d().cities?.length ? ` · ${d().cities.join(", ")}` : ""}</p>
        <Show when={d().places?.length}><p class="text-muted-foreground">{d().places.slice(0, 6).map((p: any) => p.name).join(" · ")}</p></Show>
        <div class="mt-2 flex flex-wrap gap-2"><Link to="/journey/$slug" params={{ slug: d().slug }} class="text-primary hover:underline">From “{d().title}”</Link>
          <Button size="sm" variant="ghost" onClick={() => void day.refetch()}><Shuffle class="h-3.5 w-3.5" />Another day</Button></div>
      </div>}</Show>
      <JourneyCards items={q.data!.journeys} />
    </section>
  </Show>;
}
