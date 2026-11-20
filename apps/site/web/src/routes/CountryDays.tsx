/**
 * /days-per-country: how many days you spent in each country, year by year, from your check-ins and the visits found
 * in your location history, with which witness saw each day. Downloadable as CSV. Server: features/countrydays.ts.
 */
import { useQuery } from "@tanstack/solid-query";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Download } from "@lucide/solid";
import { get } from "~/lib/api";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { PageHeader, Stat } from "~/components/Stat";
import { Flag } from "~/components/Flag";

type C = { cc: string; country: string | null; days: number; checkin_days?: number; visit_days?: number; first?: string; last?: string; years?: number };
type D = { years: { year: number; days: number; countries: C[] }[]; countries: C[]; note: string };

export function CountryDays() {
  const q = useQuery(() => ({ queryKey: ["country-days"], queryFn: () => get<D>("/api/v1/stats/country-days") }));
  const [year, setYear] = createSignal<number | "all">("all");
  const list = createMemo<C[]>(() => { const d = q.data; if (!d) return []; return year() === "all" ? d.countries : d.years.find((y) => y.year === year())?.countries ?? []; });
  const max = () => Math.max(1, ...list().map((c) => c.days));
  const csv = () => {
    const d = q.data!; const lines = ["year,cc,country,days,checkin_days,visit_days,first,last"];
    for (const y of d.years) for (const c of y.countries) lines.push([y.year, c.cc, `"${(c.country ?? "").replace(/"/g, '""')}"`, c.days, c.checkin_days, c.visit_days, c.first, c.last].join(","));
    return URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/csv" }));
  };
  return (
    <div class="mx-auto max-w-5xl" data-testid="country-days">
      <PageHeader title="Days per country" subtitle="Every calendar day you were in a country, year by year, from your check-ins and the stays found in your location history. A day counts once per country." />
      <Show when={q.data} fallback={<p class="text-sm text-muted-foreground">{q.error ? "Couldn't load your days." : "Counting your days…"}</p>}>{(d) => (
        <div class="space-y-6">
          <div class="grid gap-3 sm:grid-cols-3">
            <Stat label="Countries" value={d().countries.length} />
            <Stat label="Days abroad and home, all years" value={d().countries.reduce((n, c) => n + c.days, 0).toLocaleString()} />
            <Stat label="Years" value={d().years.length} />
          </div>
          <Card><CardHeader title={year() === "all" ? "All years" : String(year())} subtitle={d().note}
            action={<div class="flex items-center gap-2">
              <select aria-label="Year" class="field field-sm" value={String(year())} onChange={(e) => setYear(e.currentTarget.value === "all" ? "all" : Number(e.currentTarget.value))} data-testid="country-days-year">
                <option value="all">All years</option><For each={d().years}>{(y) => <option value={y.year}>{y.year} · {y.days} days</option>}</For></select>
              <a href={csv()} download="days-per-country.csv" class="inline-flex h-9 items-center gap-1.5 rounded-full border border-muted-foreground/40 bg-card px-3 text-sm font-medium hover:bg-muted"><Download class="h-4 w-4" />CSV</a></div>} />
            <CardContent>
              <Show when={list().length} fallback={<p class="text-sm text-muted-foreground">No days yet. Check in, or import your location history from Account › Connections.</p>}>
                <table class="w-full text-left text-sm"><caption class="sr-only">Days per country</caption>
                  <thead><tr class="text-xs text-muted-foreground"><th scope="col" class="py-1">Country</th><th scope="col" class="w-1/2"><span class="sr-only">Share</span></th>
                    <th scope="col" class="text-right">Days</th><Show when={year() !== "all"}><th scope="col" class="text-right">Checked in</th><th scope="col" class="text-right">Seen in location</th></Show></tr></thead>
                  <tbody><For each={list()}>{(c) => (
                    <tr class="border-t" data-testid="country-days-row"><th scope="row" class="py-2 font-medium"><span class="inline-flex items-center gap-2"><Flag cc={c.cc} />{c.country ?? c.cc}</span></th>
                      <td><div class="h-2 rounded-full bg-primary" style={{ width: `${(100 * c.days) / max()}%` }} /></td>
                      <td class="text-right tabular-nums font-semibold">{c.days}</td>
                      <Show when={year() !== "all"}><td class="text-right tabular-nums text-muted-foreground">{c.checkin_days}</td><td class="text-right tabular-nums text-muted-foreground">{c.visit_days}</td></Show></tr>)}</For></tbody>
                </table>
              </Show>
            </CardContent></Card>
        </div>)}</Show>
    </div>
  );
}
