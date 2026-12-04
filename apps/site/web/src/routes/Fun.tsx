/** Passport, Year in review, Time machine, Bingo & quests, and Labs (travel twin, antipode & extremes, postcard maker). */
import { Link, useNavigate, useSearch } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import type * as maplibregl from "maplibre-gl";
import { Award, Download, FlaskConical, Pause, Play, Share2 } from "@lucide/solid";
import { PageHeader } from "~/components/Stat";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader } from "~/components/ui/card";
import { Flag } from "~/components/Flag";
import { GameGlobe } from "~/components/GameGlobe";
import { loadShapes } from "~/components/Globe";
import { earth } from "~/components/Play";
import { get } from "~/lib/api";
import { whenConnected } from "~/lib/dom";
import { loadMapLibre } from "~/lib/maplibre";
import { useSession } from "~/lib/session";
import { date, n, brand, night } from "~/lib/utils";

/** Each continent's stamp ink: brand text colours, so the stamps read in both themes (the name is on every stamp too). */
const CONT_COLOR: Record<string, string> = { "North America": "var(--beacon-ink)", "South America": "var(--sea-ink)", Europe: "var(--sky-ink)",
  Africa: "var(--lime-ink)", Asia: "var(--navy-ink)", Oceania: "var(--danger)", Antarctica: "var(--muted)" };
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: number) => new Date(d * 86400000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// --------------------------------------------------------------------------------------------- Passport ---
/** Your passport: a stamp for every country, in the order you first got there, and a residence page per home. */
export default function Passport() {
  const s = useSession();
  const q = useQuery(() => ({ queryKey: ["passport"], queryFn: () => get("/api/v1/passport") }));
  const tilt = (i: number) => ((i * 37) % 17) - 8;
  return (
    <>
      <PageHeader title={<>Your <span class="text-beacon-ink">passport</span></>}
        subtitle="Every country you've checked in, stamped on the day you first arrived. The pages at the back are the places you've called home." />
      <Show when={q.data}>{(d) => (
        <div class="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div class="band-navy relative h-fit overflow-hidden rounded-[28px] p-7 text-center ring-1 ring-white/10" data-testid="passport-cover">
            <div class="t-label">Internet Adventurer</div>
            <div class="font-display mt-6 text-4xl font-semibold">Passport</div>
            <div class="mx-auto mt-6 grid h-24 w-24 place-items-center rounded-full ring-2 ring-beacon"><span class="text-4xl">🌍</span></div>
            <div class="mt-6 text-sm text-white/80">{s.data?.user?.name}</div>
            <div class="mt-1 text-xs text-white/50">Issued {date(d().issued)} · {d().stamps.length} countries · {d().continents.length} continents</div>
          </div>
          <div class="space-y-6">
            <div class="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5" data-testid="stamps">
              <For each={d().stamps} fallback={<p class="text-sm text-muted">No stamps yet: your first checkin abroad gets one.</p>}>{(st: any) => (
                <div class="grid aspect-square place-items-center rounded-full border-[3px] border-dashed p-3 text-center"
                  style={{ "border-color": CONT_COLOR[st.continent] ?? "var(--sky-ink)", color: CONT_COLOR[st.continent] ?? "var(--sky-ink)", transform: `rotate(${tilt(st.n)}deg)` }}
                  title={`${st.checkins} checkins · ${st.trips} trips${st.first_place ? ` · first: ${st.first_place}` : ""}`}>
                  <div>
                    <Flag country={st.cc} class="text-2xl" />
                    <div class="mt-1 text-[11px] font-bold leading-tight">{st.country}</div>
                    <div class="text-[10px] font-semibold">{date(st.first)}</div>
                    <div class="line-clamp-1 text-[9px] opacity-80">{st.first_city ?? ""}</div>
                  </div>
                </div>)}</For>
            </div>
            <Show when={d().homes.length}>
              <Card><CardHeader title="Residence pages" subtitle="Where you lived, as far as your checkins can tell" /><CardContent class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <For each={d().homes}>{(h: any) => (
                  <div class="rounded-xl border-2 border-dashed border-beacon-ink/50 bg-beacon-soft p-3 text-ink">
                    <div class="t-label text-beacon-ink">Residence</div>
                    <div class="font-display text-lg font-semibold"><Flag country={h.cc} class="mr-1" />{h.name}</div>
                    <div class="text-xs">{monthName(h.from)} – {monthName(h.to)}</div>
                  </div>)}</For>
              </CardContent></Card>
            </Show>
          </div>
        </div>)}</Show>
    </>
  );
}

// --------------------------------------------------------------------------------------- Year in review ---
/** @public loaded by name from the router */
export function YearInReview() {
  const search = useSearch({ strict: false }) as () => { year?: string };
  const nav = useNavigate();
  const q = useQuery(() => ({ queryKey: ["wrapped", search().year ?? ""], queryFn: () => get("/api/v1/wrapped", { year: search().year }) }));
  const [copied, setCopied] = createSignal(false);
  const share = (d: any) => `My ${d.year} on Internet Adventurer: ${n(d.totals.checkins)} checkins, ${n(d.totals.places)} places, ${n(d.totals.countries)} countries`
    + `${d.new_countries.length ? ` (${d.new_countries.length} new)` : ""}, ${n(d.totals.trips)} trips.${d.farthest ? ` Farthest: ${d.farthest.name}, ${d.farthest.country}.` : ""}`;
  const Slide = (p: { title: string; children: any }) => (
    <section class="band-navy min-w-[85%] snap-center rounded-[28px] p-7 sm:min-w-[420px]">
      <div class="stamp">{p.title}</div><div class="mt-4">{p.children}</div>
    </section>
  );
  return (
    <>
      <PageHeader title={<>Your year in <span class="text-beacon-ink">review</span></>}
        subtitle="Swipe through a year of your travels: the numbers, the firsts, the farthest you got and the places you kept going back to."
        actions={<Show when={q.data?.year}><Button variant="outline" onClick={async () => { await navigator.clipboard?.writeText(share(q.data)); setCopied(true); }}>
          <Share2 class="h-4 w-4" />{copied() ? "Copied" : "Copy summary"}</Button></Show>} />
      <Show when={q.data}>{(d) => (
        <Show when={d().year} fallback={<p class="text-sm text-muted">Your first year appears here after your first checkins sync.</p>}>
          <div class="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Year">
            <For each={d().years}>{(y: number) => <button role="tab" aria-selected={y === d().year ? "true" : "false"} onClick={() => nav({ to: "/year", search: { year: String(y) } as any })}
              class={`rounded-full px-3 py-1.5 text-xs font-medium ${y === d().year ? "bg-action text-on-action shadow-lift-hover" : "ring-1 ring-line text-muted hover:bg-surface"}`}>{y}</button>}</For>
          </div>
          <div class="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4" data-testid="wrapped">
            <Slide title={`Your ${d().year}`}>
              <div class="font-display text-6xl font-bold">{n(d().totals.checkins)}</div><div class="text-white/80">checkins on {n(d().totals.days)} days</div>
              <div class="mt-5 grid grid-cols-3 gap-3 text-center">
                <div><div class="text-3xl font-bold">{n(d().totals.places)}</div><div class="text-xs text-white/70">places</div></div>
                <div><div class="text-3xl font-bold">{n(d().totals.cities)}</div><div class="text-xs text-white/70">cities</div></div>
                <div><div class="text-3xl font-bold">{n(d().totals.countries)}</div><div class="text-xs text-white/70">countries</div></div>
              </div>
              <Show when={d().vs_last_year != null}><p class="mt-4 text-sm text-white/80">{d().vs_last_year >= 0 ? `${d().vs_last_year}% more` : `${-d().vs_last_year}% fewer`} checkins than the year before.</p></Show>
            </Slide>
            <Slide title="Firsts">
              <div class="font-display text-5xl font-bold">{n(d().totals.new_places)}</div><div class="text-white/80">places you'd never been before</div>
              <Show when={d().new_countries.length} fallback={<p class="mt-4 text-sm text-white/80">No new countries this year: home turf.</p>}>
                <p class="mt-4 text-sm">New countries:</p>
                <div class="mt-2 flex flex-wrap gap-1.5"><For each={d().new_countries}>{(c: any) => <span class="rounded-full bg-white/15 px-2.5 py-1 text-sm"><Flag country={c.cc} class="mr-1" />{c.country}</span>}</For></div>
              </Show>
            </Slide>
            <Show when={d().farthest}><Slide title="Farthest from home">
              <div class="font-display text-4xl font-bold">{d().farthest.name}</div>
              <div class="text-white/80"><Flag country={d().farthest.cc} class="mr-1" />{[d().farthest.city, d().farthest.country].filter(Boolean).join(", ")}</div>
              <div class="mt-4 text-5xl font-bold">{n(d().farthest.km)} km</div><div class="text-sm text-white/70">from {d().home?.name}</div>
              <a href={earth(d().farthest)} target="_blank" rel="noopener" class="mt-4 inline-block text-sm underline">Fly there in Google Earth</a>
            </Slide></Show>
            <Slide title="Where you kept going back">
              <ol class="space-y-2"><For each={d().top_places}>{(p: any, i) => <li class="flex justify-between gap-2"><span class="truncate"><b>{i() + 1}.</b> {p.name}</span><span class="text-white/70">{n(p.n)}×</span></li>}</For></ol>
              <p class="mt-4 text-sm text-white/70">Top cities: {d().top_cities.map((c: any) => c.city).join(" · ")}</p>
            </Slide>
            <Slide title="Your rhythm">
              <div class="flex h-36 items-end gap-1.5">
                <For each={d().months}>{(m: number, i) => { const max = Math.max(1, ...d().months);
                  return <div class="flex flex-1 flex-col items-center gap-1"><div class="w-full rounded-t bg-white/80" style={{ height: `${(100 * m) / max}%` }} title={`${m} checkins`} />
                    <span class="text-[10px] text-white/70">{"JFMAMJJASOND"[i()]}</span></div>; }}</For>
              </div>
              <p class="mt-3 text-sm">Favourite kinds of places: {d().top_categories.slice(0, 3).map((c: any) => c.category).join(", ")}</p>
            </Slide>
            <Slide title="On the road">
              <div class="font-display text-5xl font-bold">{n(d().totals.trips)}</div><div class="text-white/80">trips · {n(d().totals.trip_days)} days away · {n(d().totals.km)} km</div>
              <Show when={d().longest_trip}><p class="mt-4">Longest: <b>{d().longest_trip.name}</b>, {d().longest_trip.days} days from {d().longest_trip.start}.</p></Show>
              <Show when={d().sticker}><div class="mt-4 flex items-center gap-3"><Show when={d().sticker.image}><img src={d().sticker.image} alt="" class="h-12 w-12" /></Show>
                <span>Sticker of the year: <b>{d().sticker.name}</b> ({d().sticker.n}×)</span></div></Show>
            </Slide>
          </div>
        </Show>)}</Show>
    </>
  );
}

// ----------------------------------------------------------------------------------------- Time machine ---
/** @public loaded by name from the router */
export function TimeMachine() {
  const q = useQuery(() => ({ queryKey: ["timemachine"], queryFn: () => get("/api/v1/timemachine"), staleTime: 600_000 }));
  const pts = () => (q.data?.points ?? []) as [number, number, number][];
  const first = () => pts()[0]?.[0] ?? 0, last = () => pts().at(-1)?.[0] ?? 0;
  const [day, setDay] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [speed, setSpeed] = createSignal(30);   // days per second
  let el!: HTMLDivElement, map: maplibregl.Map | undefined, raf = 0, prev = 0, disposed = false, cancel: (() => void) | undefined;
  const homeAt = () => { const m = new Date(day() * 86400000).toISOString().slice(0, 7); return (q.data?.homes ?? []).find((h: any) => h.from <= m && h.to >= m); };
  const tripAt = () => { const d = new Date(day() * 86400000).toISOString().slice(0, 10); return (q.data?.trips ?? []).find((t: any) => t.start <= d && t.end >= d); };
  const fc = createMemo(() => ({ type: "FeatureCollection", features: pts().map(([d, lat, lng]) => ({ type: "Feature", properties: { d }, geometry: { type: "Point", coordinates: [lng, lat] } })) }));
  const loop = (t: number) => {
    if (!playing()) return;
    const dt = prev ? (t - prev) / 1000 : 0; prev = t;
    const next = day() + dt * speed();
    if (next >= last()) { setDay(last()); setPlaying(false); return; }
    setDay(next); raf = requestAnimationFrame(loop);
  };
  const toggle = () => { if (playing()) { setPlaying(false); return; } if (day() >= last()) setDay(first()); prev = 0; setPlaying(true); raf = requestAnimationFrame(loop); };
  onSettled(() => {
    cancel = whenConnected(el, async () => {
      const [ml, shapes] = await Promise.all([loadMapLibre(), loadShapes()]);
      if (disposed) return;
      map = new ml.Map({ container: el, attributionControl: false, center: [10, 30], zoom: 1.3, style: { version: 8,
        sources: { land: { type: "geojson", data: shapes }, pts: { type: "geojson", data: { type: "FeatureCollection", features: [] } as any } },
        layers: [{ id: "bg", type: "background", paint: { "background-color": night("paper") } },
          { id: "land", type: "fill", source: "land", paint: { "fill-color": night("contour") } },
          { id: "b", type: "line", source: "land", paint: { "line-color": "rgba(255,255,255,.15)", "line-width": 0.5 } },
          { id: "old", type: "circle", source: "pts", paint: { "circle-radius": 2.2, "circle-color": brand("sky"), "circle-opacity": 0.45 } },
          { id: "new", type: "circle", source: "pts", paint: { "circle-radius": 5, "circle-color": night("beacon"), "circle-blur": 0.4 } }] } as any });
      map.on("load", () => { (map!.getSource("pts") as any)?.setData(fc()); setDay(last()); });
    });
    createEffect(() => q.data, () => { (map?.getSource("pts") as any)?.setData(fc()); if (!day()) setDay(last()); });
    createEffect(day, (d) => {
      if (!map?.isStyleLoaded()) return;
      map.setFilter("old", ["<=", ["get", "d"], d]);
      map.setFilter("new", ["all", ["<=", ["get", "d"], d], [">", ["get", "d"], d - 21]]);
    });
  });
  onCleanup(() => { disposed = true; cancelAnimationFrame(raf); cancel?.(); map?.remove(); });
  return (
    <>
      <PageHeader title={<>Time <span class="text-beacon-ink">machine</span></>} subtitle="Press play and watch your life on the map, day by day: every new place lights up as you get there." />
      <Card class="overflow-hidden"><div ref={el} class="h-[520px] w-full" data-testid="timemachine-map" />
        <CardContent class="space-y-3">
          <div class="flex flex-wrap items-center gap-3">
            <Button onClick={toggle} disabled={!pts().length} data-testid="tm-play">{playing() ? <><Pause class="h-4 w-4" />Pause</> : <><Play class="h-4 w-4" />Play</>}</Button>
            <div class="font-display text-2xl font-semibold tabular-nums" data-testid="tm-date">{pts().length ? dayLabel(Math.floor(day())) : "—"}</div>
            <div class="text-sm text-muted">{homeAt() ? `Home: ${homeAt().name}` : ""}{tripAt() ? ` · on a trip: ${tripAt().name}` : ""}</div>
            <Show when={pts().length}><Link to="/day" search={{ date: new Date(Math.floor(day()) * 86400000).toISOString().slice(0, 10) } as any}
              class="text-sm text-sky-ink hover:underline" data-testid="tm-replay-day">Replay this day</Link></Show>
            <label class="ml-auto flex items-center gap-2 text-xs">Speed
              <select aria-label="Speed" class="rounded-full border bg-paper px-2 py-1" value={speed()} onChange={(e) => setSpeed(Number(e.currentTarget.value))}>
                <For each={[[7, "a week a second"], [30, "a month a second"], [120, "4 months a second"], [365, "a year a second"]] as const}>{([v, l]) => <option value={v}>{l}</option>}</For></select></label>
          </div>
          <input type="range" aria-label="Date" class="w-full" min={first()} max={last()} step={1} value={day()} onInput={(e) => { setPlaying(false); setDay(Number(e.currentTarget.value)); }} />
        </CardContent></Card>
    </>
  );
}

// ------------------------------------------------------------------------------------------ Bingo ---
/** @public loaded by name from the router */
export function Bingo() {
  const q = useQuery(() => ({ queryKey: ["bingo"], queryFn: () => get("/api/v1/bingo") }));
  return (
    <>
      <PageHeader title={<>Bingo &amp; <span class="text-beacon-ink">quests</span></>}
        subtitle="Your own travel bingo card (it fills itself in from your checkins) and a quest for every collection, from bronze to platinum."
        actions={<Show when={q.data}><span class="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm"><Award class="h-4 w-4" />{q.data.bingos} bingo{q.data.bingos === 1 ? "" : "s"} · {q.data.badges} badges</span></Show>} />
      <Show when={q.data}>{(d) => (
        <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div class="grid grid-cols-5 gap-2" data-testid="bingo-card">
            <For each={d().card}>{(sq: any) => (
              <div class={`relative grid aspect-square place-items-center rounded-2xl p-2 text-center text-[11px] font-semibold leading-tight sm:text-xs ${sq.done ? "bg-action text-on-action shadow-lift-hover text-white" : "border bg-paper text-muted"}`}
                data-done={sq.done ? "yes" : "no"}>
                {sq.label}<Show when={sq.done}><span class="absolute right-1.5 top-1 text-base">✓</span></Show>
              </div>)}</For>
          </div>
          <Card><CardHeader title="Quests" subtitle="Bronze at 1, silver at 5, gold at 20, platinum at 50 (or the whole collection)" />
            <CardContent class="max-h-[640px] space-y-2 overflow-auto">
              <For each={d().quests}>{(qq: any) => (
                <Link to={qq.section === "tastes" ? "/tastes" : "/wonders"} search={{ c: qq.key } as any} class="block rounded-xl border p-3 hover:bg-surface">
                  <div class="flex items-center justify-between gap-2 text-sm"><span class="font-semibold">{qq.title}</span>
                    <span class="text-xs">{qq.badge ? `🏅 ${qq.badge}` : ""} {n(qq.visited)}/{n(qq.total)}</span></div>
                  <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface"><div class="h-full rounded-full bg-action text-on-action shadow-lift-hover" style={{ width: `${Math.min(100, (100 * qq.visited) / Math.max(1, qq.next ?? qq.total))}%` }} /></div>
                  <Show when={qq.next}><div class="mt-1 text-[11px] text-muted">{qq.next - qq.visited} more to the next badge</div></Show>
                </Link>)}</For>
            </CardContent></Card>
        </div>)}</Show>
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Labs ---
/** @public loaded by name from the router */
export function Labs() {
  return (
    <>
      <PageHeader title={<><span class="text-beacon-ink">Labs</span></>} eyebrow="Experiments"
        subtitle="Half-baked, fun and still changing: try them out and tell us what you'd keep." />
      <div class="space-y-6">
        <TravelTwin />
        <Extremes />
        <Postcard />
      </div>
    </>
  );
}

function TravelTwin() {
  const q = useQuery(() => ({ queryKey: ["labs-twin"], queryFn: () => get("/api/v1/labs/twin") }));
  return (
    <Card data-testid="lab-twin"><CardHeader title={<span class="flex items-center gap-2"><FlaskConical class="h-4 w-4 text-sky-ink" />Travel twin</span>}
      subtitle="The public explorer whose wonders and countries overlap yours most, and the places they've been that you haven't." />
      <CardContent>
        <Show when={q.data?.twin} fallback={<p class="text-sm text-muted">{q.data ? "No twin yet: as more explorers join and make their profile public, your match will show up here." : "Looking for your twin…"}</p>}>{(t) => (
          <div class="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
            <div class="text-center">
              <Show when={t().photo}><img src={t().photo} alt="" class="mx-auto h-20 w-20 rounded-full" /></Show>
              <div class="font-display mt-2 text-2xl font-semibold"><Link to="/users/$handle" params={{ handle: t().handle }} class="hover:underline">{t().name}</Link></div>
              <div class="text-4xl font-bold text-beacon-ink">{t().match}% match</div>
              <div class="text-xs text-muted">{t().shared_sites} places in common · {t().shared_countries.length} countries</div>
              <Link to="/story/compare/$handle" params={{ handle: t().handle }} class="mt-2 inline-block text-xs text-sky-ink underline">Compare side by side</Link>
            </div>
            <div><div class="mb-2 text-sm font-semibold">They've been, you haven't</div>
              <ul class="grid gap-1.5 sm:grid-cols-2"><For each={q.data.their_places}>{(p: any) => (
                <li class="text-sm"><a href={earth(p)} target="_blank" rel="noopener" class="hover:underline"><Flag country={p.cc} class="mr-1" />{p.name}</a>
                  <span class="text-xs text-muted"> · {p.collection}</span></li>)}</For></ul></div>
          </div>)}</Show>
      </CardContent></Card>
  );
}

function Extremes() {
  const q = useQuery(() => ({ queryKey: ["labs-extremes"], queryFn: () => get("/api/v1/labs/extremes") }));
  const marks = () => { const d = q.data; if (!d) return [];
    return [["north", "Northernmost", night("sky")], ["south", "Southernmost", night("beacon")], ["east", "Easternmost", night("sea")], ["west", "Westernmost", night("lime")]]
      .filter(([k]) => d[k]).map(([k, l, c]) => ({ lat: d[k].lat, lng: d[k].lng, label: `${l}: ${d[k].name}`, color: c })); };
  return (
    <Card data-testid="lab-extremes"><CardHeader title={<span class="flex items-center gap-2"><FlaskConical class="h-4 w-4 text-sky-ink" />Antipode &amp; extremes</span>}
      subtitle="Your four corners of the world, and the spot on the exact opposite side of the Earth from home." />
      <CardContent class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <GameGlobe height={380} others={[...marks(), ...(q.data?.antipode ? [{ ...q.data.antipode.point, label: "Your antipode", color: night("ink") }] : [])]}
          answer={q.data?.antipode ? { ...q.data.antipode.home, name: `Home: ${q.data.antipode.home.name}` } : null} />
        <Show when={q.data?.north} fallback={<p class="text-sm text-muted">Your extremes appear once your checkins have synced.</p>}>
          <div class="space-y-3 text-sm">
            <For each={[["north", "Northernmost"], ["south", "Southernmost"], ["east", "Easternmost"], ["west", "Westernmost"]] as const}>{([k, l]) => (
              <div><div class="text-xs text-muted">{l}</div>
                <a href={earth(q.data[k])} target="_blank" rel="noopener" class="font-semibold hover:underline"><Flag country={q.data[k].cc} class="mr-1" />{q.data[k].name}</a>
                <span class="text-xs text-muted"> · {q.data[k].lat.toFixed(2)}°, {q.data[k].lng.toFixed(2)}° · {date(q.data[k].first)}</span></div>)}</For>
            <Show when={q.data.north_south_km}><p class="text-xs text-muted">{n(q.data.north_south_km)} km from your northernmost to your southernmost point.</p></Show>
            <Show when={q.data.antipode}>{(a) => (
              <div class="rounded-xl bg-surface p-3"><b>Your antipode</b> ({a().point.lat.toFixed(1)}°, {a().point.lng.toFixed(1)}°) is the exact opposite of {a().home.name}.
                <Show when={a().closest}> The closest you've come is <b>{a().closest.name}</b>{a().closest.country ? `, ${a().closest.country}` : ""}: {n(a().closest.km)} km away.</Show>
                <a href={earth({ name: "", ...a().point })} target="_blank" rel="noopener" class="ml-1 underline">See it in Google Earth</a></div>)}</Show>
          </div>
        </Show>
      </CardContent></Card>
  );
}

/** A shareable postcard of any trip, drawn on a canvas (nothing leaves your browser until you share it). */
function Postcard() {
  const t = useQuery(() => ({ queryKey: ["trips"], queryFn: () => get("/api/v1/trips"), staleTime: 300_000 }));
  const list = () => ((t.data?.trips ?? []) as any[]).filter((x) => !x.hidden).slice().reverse();
  const [id, setId] = createSignal("");
  const [caption, setCaption] = createSignal("Wish you were here!");
  const [style, setStyle] = createSignal(0);
  let canvas!: HTMLCanvasElement;
  // postcard grounds: navy into a brand ink, each dark enough for white type end to end
  const STYLES = [[night("paper"), brand("navy")], [brand("navy"), brand("sky-ink")], [brand("navy"), brand("beacon-ink")], [brand("sea-ink"), brand("navy")]];
  const trip = () => list().find((x) => x.id === id()) ?? list()[0];
  const draw = () => {
    const tr = trip(); if (!canvas || !tr) return;
    const c = canvas.getContext("2d")!, W = canvas.width, H = canvas.height, [a, b] = STYLES[style()];
    const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, a); g.addColorStop(1, b);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = "rgba(255,255,255,.08)"; for (let i = 0; i < 40; i++) { c.beginPath(); c.arc((i * 997) % W, (i * 613) % H, 30 + (i % 5) * 18, 0, 7); c.fill(); }
    c.fillStyle = brand("on-navy"); c.font = "600 28px 'Atkinson Hyperlegible Next Variable', sans-serif"; c.fillText("Greetings from", 60, 110);
    c.font = "700 84px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif";
    const name = String(tr.name); const words = name.split(" "); let line = "", y = 210;
    for (const w of words) { if (c.measureText(`${line} ${w}`).width > W - 340 && line) { c.fillText(line, 60, y); line = w; y += 92; } else line = line ? `${line} ${w}` : w; }
    c.fillText(line, 60, y);
    c.font = "500 26px 'Atkinson Hyperlegible Next Variable', sans-serif"; c.fillStyle = "rgba(255,255,255,.85)";
    c.fillText(`${tr.start}${tr.end !== tr.start ? ` – ${tr.end}` : ""} · ${tr.days} day${tr.days === 1 ? "" : "s"} · ${(tr.countries ?? []).join(", ")}`, 60, y + 60);
    c.fillText((tr.cities ?? []).slice(0, 6).join(" · "), 60, y + 100);
    c.font = "500 40px 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif"; c.fillStyle = brand("on-navy"); c.fillText(caption().slice(0, 60), 60, H - 80);
    // the stamp
    c.save(); c.translate(W - 170, 150); c.rotate(-0.18); c.strokeStyle = brand("on-navy"); c.lineWidth = 5; c.setLineDash([10, 6]);
    c.beginPath(); c.arc(0, 0, 105, 0, 7); c.stroke(); c.setLineDash([]); c.textAlign = "center"; c.fillStyle = brand("on-navy");
    c.font = "700 20px 'Atkinson Hyperlegible Next Variable', sans-serif"; c.fillText("Internet", 0, -30); c.fillText("Adventurer", 0, -6);
    c.font = "800 30px 'Atkinson Hyperlegible Next Variable', sans-serif"; c.fillText(String(tr.year), 0, 32); c.font = "600 16px 'Atkinson Hyperlegible Next Variable', sans-serif"; c.fillText(`${n(tr.km)} km`, 0, 58); c.restore();
  };
  createEffect(() => [id(), caption(), style(), t.data], () => draw());
  const png = () => new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  const download = async () => {
    const b = await png(); if (!b) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(b);
    a.download = `${String(trip()?.name ?? "postcard").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "postcard"}.png`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const share = async () => { const b = await png(); if (!b) return; const f = new File([b], "postcard.png", { type: "image/png" });
    if ((navigator as any).canShare?.({ files: [f] })) await navigator.share({ files: [f], title: trip()?.name }).catch(() => {}); else download(); };
  return (
    <Card data-testid="lab-postcard"><CardHeader title={<span class="flex items-center gap-2"><FlaskConical class="h-4 w-4 text-sky-ink" />Postcard maker</span>}
      subtitle="Turn any trip into a postcard to send or post. Made in your browser." />
      <CardContent class="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <canvas ref={canvas} width={1200} height={800} class="w-full rounded-xl shadow-(--shadow-lift)" aria-label="Postcard preview" />
        <div class="space-y-3 text-sm">
          <Show when={list().length} fallback={<p class="text-muted">Your trips appear here once they've synced.</p>}>
            <label class="block">Trip<select aria-label="Trip" class="mt-1 w-full rounded-xl border bg-paper px-3 py-2" value={trip()?.id} onChange={(e) => setId(e.currentTarget.value)}>
              <For each={list()}>{(x: any) => <option value={x.id}>{x.name} ({x.start})</option>}</For></select></label>
            <label class="block">Caption<input aria-label="Caption" class="mt-1 w-full rounded-xl border bg-paper px-3 py-2" value={caption()} maxlength={60} onInput={(e) => setCaption(e.currentTarget.value)} /></label>
            <div class="flex gap-2" aria-label="Style"><For each={STYLES}>{([a, b], i) => <button aria-label={`Style ${i() + 1}`} onClick={() => setStyle(i())}
              class={`h-8 w-8 rounded-full ${style() === i() ? "ring-2 ring-action ring-offset-2" : ""}`} style={{ background: `linear-gradient(135deg,${a},${b})` }} />}</For></div>
            <div class="flex gap-2"><Button onClick={download}><Download class="h-4 w-4" />Download PNG</Button><Button variant="outline" onClick={share}><Share2 class="h-4 w-4" />Share</Button></div>
          </Show>
        </div>
      </CardContent></Card>
  );
}
