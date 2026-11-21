import { useQuery } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { Link, useParams } from "@tanstack/solid-router";
import { For, Show } from "solid-js";
import { ArrowLeft } from "@lucide/solid";
import { get } from "~/lib/api";
import { compact, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { DataTable, type Col } from "~/components/DataTable";

const ROWS: [string, string][] = [["countries", "Countries"], ["continents", "Continents"], ["cities", "Cities"], ["places", "Places"],
  ["checkins", "Checkins"], ["trips", "Trips"], ["years", "Years active"], ["km", "Distance (km)"]];

/** You and another (public) explorer, side by side: stats, shared countries and cities, favourites you both have. */
export default function StoryCompare() {
  const params = useParams({ from: "/story/compare/$handle" }) as () => { handle: string };
  const q = useQuery(() => ({ queryKey: ["compare", params().handle], queryFn: () => get(`/api/v1/story/compare/${params().handle}`), retry: false }));
  const d = () => q.data;
  const cityCols: Col[] = [
    { accessorKey: "city", header: "City", cell: (c) => <div><span class="font-medium">{c.getValue()}</span><div class="text-xs text-muted-foreground">{c.row.original.country}</div></div> },
    { accessorKey: "you", header: "You", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    { accessorKey: "them", header: "Them", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
  ];
  return (
    <div>
      <Link to="/story" class="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="h-4 w-4" />Your story</Link>
      <Show when={!q.isError} fallback={<Card class="p-10 text-center"><p class="font-semibold">No public explorer called @{params().handle}</p>
        <p class="mt-1 text-sm text-muted-foreground">Only explorers with a public profile can be compared.</p></Card>}>
        <Show when={d()} fallback={<Skeleton class="h-96" />}>
          <PageHeader title={<>You <span class="text-muted-foreground">&</span> <span class="vibrant-text">{d().them.name ?? d().them.handle}</span></>}
            subtitle={<>{d().countries.shared.length} countries and {n(d().cities.shared_total)} cities in common · <Link to="/users/$handle" params={{ handle: d().them.handle }} class="text-primary">@{d().them.handle}</Link></>} />
          <div class="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader title="Side by side" />
              <CardContent class="space-y-3">
                <For each={ROWS}>{([k, label]) => {
                  const a = () => Number(d().stats.you?.[k] ?? 0), b = () => Number(d().stats.them?.[k] ?? 0);
                  const max = () => Math.max(1, a(), b());
                  return (
                    <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
                      <div class="flex items-center justify-end gap-2"><span class="tabular-nums">{compact(a())}</span>
                        <div class="h-2.5 w-full max-w-40 rounded-full bg-muted"><div class="ml-auto h-2.5 rounded-full vibrant" style={{ width: `${(100 * a()) / max()}%` }} /></div></div>
                      <span class="w-24 text-center text-xs text-muted-foreground">{label}</span>
                      <div class="flex items-center gap-2"><div class="h-2.5 w-full max-w-40 rounded-full bg-muted"><div class="h-2.5 rounded-full bg-primary/50" style={{ width: `${(100 * b()) / max()}%` }} /></div>
                        <span class="tabular-nums">{compact(b())}</span></div>
                    </div>);
                }}</For>
                <div class="grid grid-cols-[1fr_auto_1fr] text-xs text-muted-foreground"><span class="text-right">you</span><span class="w-24" /><span>them</span></div>
              </CardContent></Card>
            <Card><CardHeader title={`Countries in common · ${d().countries.shared.length}`}
                subtitle={`${d().countries.you_only} only you · ${d().countries.them_only} only them`} />
              <CardContent class="flex flex-wrap gap-1.5">
                <For each={d().countries.shared}>{(c: any) => <span class="rounded-full bg-muted px-2.5 py-1 text-xs">{c.country}</span>}</For>
              </CardContent></Card>
            <Card><CardHeader title={`Cities in common · ${n(d().cities.shared_total)}`}
                subtitle={`${n(d().cities.you_only)} only you · ${n(d().cities.them_only)} only them`} />
              <CardContent><DataTable data={d().cities.shared} columns={cityCols} maxHeight={420} /></CardContent></Card>
            <Card><CardHeader title="Favourites you both have" subtitle="Places on both your favourites" />
              <CardContent>
                <Show when={d().favourites.length} fallback={<p class="text-sm text-muted-foreground">None in common yet.</p>}>
                  <ol class="space-y-1.5 text-sm"><For each={d().favourites}>{(f: any) => (
                    <li><a href={venueUrl(f.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary">{f.name}</a>
                      <span class="text-xs text-muted-foreground"> · {f.city ?? ""}{f.country ? `, ${f.country}` : ""}</span></li>)}</For></ol>
                </Show>
              </CardContent></Card>
          </div>
        </Show>
      </Show>
    </div>
  );
}
