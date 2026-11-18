/** /people/$handle: a connection's travels, exactly as much as their circles for you allow. */
import { useQuery } from "@tanstack/solid-query";
import { Link, useParams } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader, Stat } from "~/components/Stat";

const SHARES: Record<string, string> = { none: "no travel history", country: "the countries they've been to", city: "their countries and cities", place: "the places they've been" };

export default function Person() {
  const params = useParams({ strict: false }) as () => { handle: string };
  const q = useQuery(() => ({ queryKey: ["person", params().handle], queryFn: () => get(`/api/v1/people/${encodeURIComponent(params().handle)}`), retry: false }));
  const d = () => q.data;
  return (
    <Show when={!q.isError} fallback={<Card><CardContent class="py-8 text-sm">You're not connected with this member. <Link to="/circles" class="text-primary hover:underline">Your circles →</Link></CardContent></Card>}>
      <Show when={d()} fallback={<Skeleton class="h-96" />}>
        <PageHeader title={d().member.name} subtitle={<>They share {SHARES[d().grant.precision]}{d().grant.lists ? ", their lists" : ""}{d().grant.trips ? ", their trips" : ""} with you.
          {d().member.home_city ? ` Home: ${d().member.home_city}.` : ""}</>} />
        <div class="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4" data-testid="person-stats">
          <Show when={d().countries}><Stat big label="Countries" value={n(d().countries.length)} /></Show>
          <Show when={d().cities}><Stat big label="Cities" value={n(d().cities.length)} /></Show>
          <Show when={d().places}><Stat big label="Places" value={n(d().places.length)} /></Show>
          <Show when={d().trips}><Stat big label="Trips" value={n(d().trips.length)} /></Show>
        </div>
        <Show when={d().latest}><Card class="mb-6"><CardContent class="py-4 text-sm">Latest check-in: <b>{[d().latest.name, d().latest.city, d().latest.cc].filter(Boolean).join(", ")}</b> · {date(d().latest.at)}</CardContent></Card></Show>
        <div class="grid gap-6 lg:grid-cols-2">
          <Show when={d().countries?.length}><Card><CardHeader title="Countries" />
            <CardContent><ul class="grid grid-cols-2 gap-1 text-sm"><For each={d().countries}>{(c: any) => <li>{c.country ?? c.cc} <span class="text-xs text-muted-foreground">{n(c.checkins)}</span></li>}</For></ul></CardContent></Card></Show>
          <Show when={d().cities?.length}><Card><CardHeader title="Cities" />
            <CardContent><ul class="grid max-h-96 grid-cols-2 gap-1 overflow-auto text-sm"><For each={d().cities}>{(c: any) => <li>{c.city} <span class="text-xs text-muted-foreground">{c.cc}</span></li>}</For></ul></CardContent></Card></Show>
          <Show when={d().places?.length}><Card><CardHeader title="Recent places" subtitle="Never inside their privacy zones" />
            <CardContent><ul class="max-h-96 space-y-1 overflow-auto text-sm"><For each={d().places.slice(0, 100)}>{(p: any) => <li>{p.name} <span class="text-xs text-muted-foreground">{[p.city, p.cc].filter(Boolean).join(", ")} · {date(p.last)}</span></li>}</For></ul></CardContent></Card></Show>
          <Show when={d().trips?.length}><Card><CardHeader title="Trips" />
            <CardContent><ul class="max-h-96 space-y-1 overflow-auto text-sm"><For each={d().trips}>{(t: any) => <li>{t.name} <span class="text-xs text-muted-foreground">{t.start} · {t.days} days · {t.countries.join(", ")}</span></li>}</For></ul></CardContent></Card></Show>
          <Show when={d().lists?.length}><Card><CardHeader title="Lists" />
            <CardContent><ul class="space-y-1 text-sm"><For each={d().lists}>{(l: any) => <li>{l.name} <span class="text-xs text-muted-foreground">{n(l.item_count ?? 0)} places</span></li>}</For></ul></CardContent></Card></Show>
        </div>
      </Show>
    </Show>
  );
}
