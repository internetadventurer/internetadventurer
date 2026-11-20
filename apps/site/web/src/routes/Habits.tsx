import { GmapsLink } from "~/components/GmapsLink";
import { Flag } from "~/components/Flag";
import { useQuery } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { StoryTeaser } from "~/components/StoryTeaser";
import { For, Show } from "solid-js";
import { Crown } from "@lucide/solid";
import { get } from "~/lib/api";
import { date, n } from "~/lib/utils";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { PageHeader } from "~/components/Stat";
import { DataTable, type Col } from "~/components/DataTable";

const hour = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;

/** How you use places: loyalty, regulars, places you've stopped going to, firsts and habits. */
export default function Habits() {
  const q = useQuery(() => ({ queryKey: ["breakdown"], queryFn: () => get("/api/v1/places/breakdown") }));
  const d = () => q.data;
  const venueCols = (extra: Col[]): Col[] => [
    { accessorKey: "name", header: "Place", cell: (c) => <><GmapsLink id={c.row.original.id} name={c.row.original.name} class="mr-1 align-[-2px]" /><a href={venueUrl(c.row.original.id)} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a></> },
    { accessorKey: "city", header: "City", cell: (c) => <span>{c.getValue() ?? ""}{c.row.original.cc ? ` · ${c.row.original.cc}` : ""}</span> },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "visits", header: "Visits", cell: (c) => n(c.getValue()), meta: { class: "text-right tabular-nums" } },
    ...extra,
  ];
  const loyaltyMax = () => Math.max(1, ...(d()?.loyalty ?? []).map((b: any) => b.checkins));
  const yearMax = () => Math.max(1, ...(d()?.new_vs_repeat ?? []).map((y: any) => y.new + y.repeat));
  return (
    <Show when={d()} fallback={<Skeleton class="h-96" />}>
      <PageHeader title={<>Your <span class="vibrant-text">habits</span></>} subtitle="The places you're loyal to, your regular haunts, your firsts in every country and city, and the routines behind them" />
      <div class="mb-6 grid gap-4 lg:grid-cols-2">
        <StoryTeaser show="places" title="Your favourite places, all-time" />
        <StoryTeaser show="eras" />
      </div>
      <div class="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Loyalty" subtitle="Places by how often you've been back" />
          <CardContent class="space-y-2 text-sm">
            <For each={d().loyalty}>{(b: any) => (
              <div class="flex items-center gap-3">
                <span class="w-14 text-xs text-muted-foreground">{b.bucket === "once" ? "once" : `${b.bucket}×`}</span>
                <div class="h-4 flex-1 rounded bg-muted"><div class="h-4 rounded bg-primary/80" style={{ width: `${(100 * b.checkins) / loyaltyMax()}%` }} /></div>
                <span class="w-40 text-right text-xs tabular-nums">{n(b.places)} places · {n(b.checkins)} checkins</span>
              </div>
            )}</For>
          </CardContent></Card>
        <Card><CardHeader title="New places vs old favourites" subtitle="Checkins at a place for the first time, by year" />
          <CardContent>
            <div class="flex h-40 items-end gap-1" role="img" aria-label="New and repeat checkins per year">
              <For each={d().new_vs_repeat}>{(y: any) => (
                <div class="flex h-full flex-1 flex-col justify-end" title={`${y.year}: ${y.new} new, ${y.repeat} repeat`}>
                  <div class="bg-muted-foreground/40" style={{ height: `${(100 * y.repeat) / yearMax()}%` }} />
                  <div class="bg-primary" style={{ height: `${(100 * y.new) / yearMax()}%` }} />
                </div>
              )}</For>
            </div>
            <div class="mt-1 flex justify-between text-[10px] text-muted-foreground"><span>{d().new_vs_repeat[0]?.year}</span>
              <span><span class="mr-1 inline-block h-2 w-2 bg-primary" />new <span class="ml-2 mr-1 inline-block h-2 w-2 bg-muted-foreground/40" />repeat</span>
              <span>{d().new_vs_repeat.at(-1)?.year}</span></div>
          </CardContent></Card>
      </div>
      <Card class="mt-6"><CardHeader title="Routines" subtitle="Your top kinds of places, with the day and hour you usually go (local time)" />
        <CardContent>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <For each={d().habits}>{(h: any) => (
              <div class="rounded-xl bg-muted/50 p-3 text-sm">
                <div class="font-semibold">{h.category}</div>
                <div class="text-xs text-muted-foreground">{n(h.checkins)} checkins</div>
                <div class="mt-1 text-xs">Mostly {h.peak_day}s around {hour(h.peak_hour)}</div>
              </div>
            )}</For>
          </div>
        </CardContent></Card>
      <div class="mt-6 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Your regulars" subtitle="Places you've been 10 times or more" />
          <CardContent><DataTable data={d().regulars} columns={venueCols([{ accessorKey: "last_at", header: "Last visit", cell: (c) => date(c.getValue()) }])} maxHeight={480} search={false} /></CardContent></Card>
        <Card><CardHeader title="Old haunts" subtitle="Places you went to 5+ times but not in the last 3 years" />
          <CardContent><DataTable data={d().lapsed} columns={venueCols([{ accessorKey: "last_at", header: "Last visit", cell: (c) => date(c.getValue()) }])} maxHeight={480} search={false} /></CardContent></Card>
      </div>
      <div class="mt-6 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Firsts: countries" subtitle="Your first checkin in each country" />
          <CardContent class="max-h-96 overflow-auto">
            <ul class="divide-y text-sm"><For each={[...d().first_countries].sort((a: any, b: any) => a.at - b.at)}>{(f: any) => (
              <li class="flex justify-between gap-3 py-1.5"><span class="inline-flex items-center gap-2 font-medium"><Flag cc={f.cc} country={f.country} />{f.country ?? f.cc}</span>
                <span class="text-right text-xs text-muted-foreground">{date(f.at)} · {f.venue}{f.city ? `, ${f.city}` : ""}</span></li>
            )}</For></ul>
          </CardContent></Card>
        <Card><CardHeader title="Firsts: recent new cities" subtitle="The latest cities you checked into for the first time" />
          <CardContent class="max-h-96 overflow-auto">
            <ul class="divide-y text-sm"><For each={d().first_cities}>{(f: any) => (
              <li class="flex justify-between gap-3 py-1.5"><span class="inline-flex items-center gap-2 font-medium"><Flag cc={f.cc} />{f.city}<span class="text-xs text-muted-foreground">{f.cc}</span></span>
                <span class="text-right text-xs text-muted-foreground">{date(f.at)} · {f.venue}</span></li>
            )}</For></ul>
          </CardContent></Card>
      </div>
      <div class="mt-6 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title={<><Crown class="mr-1.5 inline h-4 w-4" />Mayorships</>} subtitle={`${n(d().mayorships.length)} places`} />
          <CardContent>
            <Show when={d().mayorships.length} fallback={<p class="text-sm text-muted-foreground">No mayorships right now.</p>}>
              <ul class="divide-y text-sm"><For each={d().mayorships}>{(m: any) => (
                <li class="flex justify-between gap-3 py-1.5"><span class="font-medium">{m.name}</span><span class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">{m.city ?? ""}<Flag cc={m.cc} /></span></li>
              )}</For></ul>
            </Show>
          </CardContent></Card>
        <Card><CardHeader title="Your tips" subtitle={`${n(d().tips.length)} tips`} />
          <CardContent class="max-h-96 overflow-auto">
            <Show when={d().tips.length} fallback={<p class="text-sm text-muted-foreground">You haven't left any tips.</p>}>
              <ul class="divide-y text-sm"><For each={d().tips}>{(t: any) => (
                <li class="py-2"><div>{t.text}</div>
                  <div class="text-xs text-muted-foreground">{t.venue ?? ""}{t.city ? `, ${t.city}` : ""} · {date(t.created_at)}{t.agrees ? ` · ${n(t.agrees)} agree` : ""}</div></li>
              )}</For></ul>
            </Show>
          </CardContent></Card>
      </div>
    </Show>
  );
}
