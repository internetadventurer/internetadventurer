/**
 * On this day: any day of your life, replayed. Pick a date (or a past year of today's date), see where you were, city by
 * city and place by place in that day's local time, and press play to walk the route as the clock runs.
 */
import { useNavigate, useSearch } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { CalendarClock, ChevronLeft, ChevronRight, Pause, Play, Shuffle, Users } from "@lucide/solid";
import { PageHeader } from "~/components/Stat";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Flag } from "~/components/Flag";
import { TripMap } from "~/components/TripMap";
import { get } from "~/lib/api";
import { venueUrl } from "~/lib/fsq";

type Entry = { n: number; id: string; ts: number; time: string; local_date: string; utc: string; venue_id: string | null; venue: string | null;
  category: string | null; city: string | null; cc: string | null; lat: number | null; lng: number | null; shout: string | null;
  with: string[]; photos: number; after_min: number; km_from_prev: number };
type Day = { date: string | null; weekday?: string; entries: Entry[]; cities: { city: string | null; cc: string | null; from: string; to: string; stops: number[] }[];
  start?: string | null; end?: string | null; minutes?: number; km?: number; utc?: string | null; prev?: string | null; next?: string | null; gap_hours?: number };

const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`);
const clock = (startTs: number, startHm: string, t: number) => {   // local clock at t, from the day's first local time
  const [h, m] = startHm.split(":").map(Number), mins = h * 60 + m + Math.floor((t - startTs) / 60);
  return `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};
const SPEEDS = [[900, "15 min a second"], [3600, "an hour a second"], [14400, "4 hours a second"]] as const;

/** @public loaded by name from the router */
export default function DayPage() {
  const search = useSearch({ from: "/day" }) as () => { date?: string };
  const nav = useNavigate();
  const go = (date: string | null | undefined) => date && nav({ to: "/day", search: { date } as any });
  const q = useQuery(() => ({ queryKey: ["day", search().date ?? ""], queryFn: () => get("/api/v1/day", search().date ? { date: search().date } : {}) as Promise<Day> }));
  const d = () => q.data;
  const md = () => d()?.date?.slice(5);
  const years = useQuery(() => ({ queryKey: ["day-years", md() ?? ""], enabled: Boolean(md()),
    queryFn: () => get("/api/v1/day/years", { md: md()! }) as Promise<{ years: { date: string; checkins: number; city: string | null }[] }> }));

  // the replay: a clock from the first checkin to the last; the current stop is the latest one at or before it
  const entries = () => d()?.entries ?? [];
  const first = () => entries()[0]?.ts ?? 0, last = () => entries().at(-1)?.ts ?? 0;
  const [t, setT] = createSignal(0), [playing, setPlaying] = createSignal(false), [speed, setSpeed] = createSignal(3600);
  const active = createMemo(() => { const e = entries(); let i = -1; for (let k = 0; k < e.length; k++) if (e[k].ts <= t()) i = k; return i; });
  createEffect(() => d()?.date, () => { setPlaying(false); setT(last()); });   // a new day opens at its end: the whole route
  let raf = 0, prevFrame = 0;
  const loop = (now: number) => {
    if (!playing()) return;
    const dt = prevFrame ? (now - prevFrame) / 1000 : 0; prevFrame = now;
    const next = t() + dt * speed();
    if (next >= last()) { setT(last()); setPlaying(false); return; }
    setT(next); raf = requestAnimationFrame(loop);
  };
  const toggle = () => {
    if (playing()) { setPlaying(false); return; }
    if (t() >= last()) setT(first());
    prevFrame = 0; setPlaying(true); raf = requestAnimationFrame(loop);
  };
  onCleanup(() => cancelAnimationFrame(raf));
  // keep the current stop in view in the agenda while playing
  createEffect(active, (i) => { if (playing() && i >= 0) document.getElementById(`stop-${i + 1}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); });

  return (
    <>
      <PageHeader title={<>On this <span class="vibrant-text">day</span></>}
        subtitle="Any day of your life, replayed: the cities, every place you went, in that day's local time. Press play to walk it." />
      <div class="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!d()?.prev} onClick={() => go(d()?.prev)} aria-label="Previous day with checkins"><ChevronLeft class="h-4 w-4" />Previous</Button>
        <input type="date" aria-label="Day" data-testid="day-date" value={d()?.date ?? ""} onChange={(e) => go(e.currentTarget.value)}
          class="rounded-full border bg-card px-3 py-1.5 text-sm" />
        <Button variant="outline" size="sm" disabled={!d()?.next} onClick={() => go(d()?.next)} aria-label="Next day with checkins">Next<ChevronRight class="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" data-testid="day-random" onClick={async () => { const r = await get<{ date: string | null }>("/api/v1/day/random"); if (r.date) go(r.date); }}>
          <Shuffle class="h-4 w-4" />Surprise me</Button>
        <Show when={(years.data?.years.length ?? 0) > 1}>
          <span class="ml-2 text-xs text-muted-foreground">On this day:</span>
          <For each={years.data!.years}>{(y) => (
            <button type="button" onClick={() => go(y.date)} title={`${y.checkins} checkins${y.city ? ` · ${y.city}` : ""}`}
              class={`rounded-full px-2.5 py-1 text-xs ring-1 ring-border tabular-nums ${y.date === d()?.date ? "bg-primary text-primary-foreground ring-primary" : "hover:bg-muted"}`}>{y.date.slice(0, 4)}</button>)}</For>
        </Show>
      </div>

      <Show when={d()} fallback={<Card class="p-6 text-sm text-muted-foreground">Loading…</Card>}>
        <Show when={entries().length} fallback={
          <Card class="p-6 text-sm" data-testid="day-empty"><p>{d()!.date ? <>No day started on <b>{long(d()!.date!)}</b>: no checkins, or they belong to the night before.</> : "No checkins yet."}</p>
            <p class="mt-1 text-muted-foreground">Try the previous or next day with checkins.</p></Card>}>
          <Card class="mb-4" data-testid="day-summary"><CardContent class="flex flex-wrap items-end justify-between gap-4 pt-5">
            <div><div class="text-xs uppercase tracking-wide text-muted-foreground">{d()!.weekday}</div>
              <div class="font-display text-2xl font-semibold">{long(d()!.date!)}</div>
              <div class="mt-1 flex flex-wrap items-center gap-1 text-sm">
                <For each={d()!.cities}>{(c, i) => <>{i() ? <span class="text-muted-foreground">→</span> : null}<span class="inline-flex items-center gap-1"><Flag cc={c.cc} />{c.city ?? "On the road"}</span></>}</For></div></div>
            <div class="grid grid-cols-2 gap-x-6 gap-y-1 text-sm tabular-nums sm:grid-cols-4">
              <div><div class="text-xs text-muted-foreground">Awake</div>{d()!.start} – {d()!.end}</div>
              <div><div class="text-xs text-muted-foreground">Day length</div>{dur(d()!.minutes ?? 0)}</div>
              <div><div class="text-xs text-muted-foreground">Places</div>{entries().length}</div>
              <div><div class="text-xs text-muted-foreground">Travelled</div>{d()!.km} km</div>
            </div>
          </CardContent>
            <p class="px-6 pb-4 text-xs text-muted-foreground">Times are local ({d()!.utc}). A day runs from your first checkin after a sleep to your last before the next, so late nights stay with the evening they began (a sleep is {d()!.gap_hours} hours without a checkin).</p>
          </Card>

          <div class="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <Card class="overflow-hidden">
              <TripMap checkins={entries().filter((e) => e.lat != null).map((e) => ({ id: e.id, lat: e.lat!, lng: e.lng!, venue: e.venue ?? "", at: e.time, city: e.city ?? "" }))}
                active={active() >= 0 ? entries().slice(0, active() + 1).filter((e) => e.lat != null).length - 1 : null} height={460} />
              <CardContent class="space-y-2 pt-4">
                <div class="flex flex-wrap items-center gap-3">
                  <Button onClick={toggle} data-testid="day-play">{playing() ? <><Pause class="h-4 w-4" />Pause</> : <><Play class="h-4 w-4" />Replay the day</>}</Button>
                  <div class="font-display text-2xl font-semibold tabular-nums" data-testid="day-clock">{clock(first(), d()!.start!, t())}</div>
                  <div class="min-w-0 truncate text-sm text-muted-foreground">{active() >= 0 ? entries()[active()].venue : ""}</div>
                  <label class="ml-auto flex items-center gap-2 text-xs">Speed
                    <select aria-label="Replay speed" class="rounded-full border bg-card px-2 py-1" value={speed()} onChange={(e) => setSpeed(Number(e.currentTarget.value))}>
                      <For each={SPEEDS}>{([v, l]) => <option value={v}>{l}</option>}</For></select></label>
                </div>
                <input type="range" aria-label="Time of day" class="w-full" min={first()} max={last()} step={60} value={t()}
                  onInput={(e) => { setPlaying(false); setT(Number(e.currentTarget.value)); }} />
              </CardContent>
            </Card>

            <Card><CardHeader title={<span class="flex items-center gap-2"><CalendarClock class="h-4 w-4 text-primary" />The day, place by place</span>} />
              <CardContent class="max-h-[600px] overflow-y-auto" data-testid="day-agenda">
                <For each={d()!.cities}>{(c) => (
                  <section class="mb-4">
                    <h3 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Flag cc={c.cc} />{c.city ?? "On the road"}
                      <span class="font-normal normal-case tabular-nums">· {c.from}{c.to !== c.from ? `–${c.to}` : ""}</span></h3>
                    <ol class="space-y-1.5">
                      <For each={c.stops}>{(n) => { const e = () => entries()[n - 1]; const on = () => active() === n - 1;
                        return (
                          <li id={`stop-${n}`}>
                            <button type="button" onClick={() => { setPlaying(false); setT(e().ts); }}
                              class={`flex w-full gap-3 rounded-xl px-2 py-1.5 text-left text-sm transition ${on() ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted"}`}>
                              <span class="w-12 shrink-0 tabular-nums text-muted-foreground">{e().time}</span>
                              <span class="min-w-0"><span class="font-medium">{e().venue ?? "Unknown place"}</span>
                                <span class="block text-xs text-muted-foreground">{[e().category, e().after_min && n > 1 ? `${dur(e().after_min)} later` : null, e().km_from_prev >= 1 ? `${e().km_from_prev} km on` : null, e().photos ? `${e().photos} photo${e().photos > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ")}</span>
                                <Show when={e().shout}><span class="mt-0.5 block text-xs italic">“{e().shout}”</span></Show>
                                <Show when={e().with.length}><span class="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Users class="h-3 w-3" />with {e().with.join(", ")}</span></Show>
                                <Show when={e().venue_id}><a href={venueUrl(e().venue_id!)} target="_blank" rel="noopener" onClick={(ev) => ev.stopPropagation()} class="text-xs text-primary hover:underline">On Foursquare</a></Show>
                              </span>
                            </button>
                          </li>); }}</For>
                    </ol>
                  </section>)}</For>
              </CardContent></Card>
          </div>
        </Show>
      </Show>
    </>
  );
}
