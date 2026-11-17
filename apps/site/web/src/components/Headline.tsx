import { LOGIN } from "~/lib/session";
import { For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Link, useNavigate } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { Activity, ArrowRight, Award, Compass, Flag, Globe2, Home, Mountain, Plane, Trophy } from "@lucide/solid";
import { get } from "~/lib/api";
import { cn, compact, date, n } from "~/lib/utils";
import { CountUp } from "./CountUp";
import { Globe } from "./Globe";

// the Americas side by side, then east across the globe
const ALL_CONTINENTS = ["North America", "South America", "Europe", "Africa", "Asia", "Oceania", "Antarctica"];

/** Ring progress (0–100) drawn in SVG; green when done, blue otherwise. */
function Ring(props: { pct: number; size?: number; stroke?: number; label?: JSX.Element; tone?: "ok" | "blue" }) {
  const s = () => props.size ?? 96, w = () => props.stroke ?? 9, r = () => (s() - w()) / 2, c = () => 2 * Math.PI * r();
  return (
    <div class="relative grid shrink-0 place-items-center" style={{ width: `${s()}px`, height: `${s()}px` }}>
      <svg width={s()} height={s()} class="-rotate-90">
        <circle cx={s() / 2} cy={s() / 2} r={r()} fill="none" stroke="currentColor" class="text-muted" stroke-width={w()} />
        <circle cx={s() / 2} cy={s() / 2} r={r()} fill="none" stroke-linecap="round" stroke-width={w()}
          stroke={props.tone === "blue" ? "var(--primary)" : "var(--ok)"} stroke-dasharray={`${c()}`}
          stroke-dashoffset={`${c() * (1 - Math.min(100, Math.max(0, props.pct)) / 100)}`} style={{ transition: "stroke-dashoffset 1.2s ease-out" }} />
      </svg>
      <div class="absolute inset-0 grid place-items-center text-center">{props.label}</div>
    </div>
  );
}

function Tile(props: { title: string; icon: JSX.Element; class?: string; accent?: string; children: JSX.Element; action?: JSX.Element }) {
  return (
    <section class={cn("bento group relative overflow-hidden rounded-[22px] border bg-card p-5", props.class)}>
      <div class="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full opacity-20 blur-2xl transition group-hover:opacity-35"
        style={{ background: props.accent ?? "var(--primary)" }} />
      <header class="relative mb-4 flex items-center gap-2">
        <span class="grid h-7 w-7 place-items-center rounded-lg text-white" style={{ background: props.accent ?? "var(--primary)" }}>{props.icon}</span>
        <h2 class="text-sm font-semibold tracking-tight">{props.title}</h2>
        <div class="ml-auto">{props.action}</div>
      </header>
      <div class="relative">{props.children}</div>
    </section>
  );
}

function Big(props: { value: JSX.Element; label: JSX.Element; sub?: JSX.Element; class?: string }) {
  return (
    <div class={props.class}>
      <div class="text-3xl font-bold leading-none tracking-tight xl:text-4xl">{props.value}</div>
      <div class="mt-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{props.label}</div>
      <Show when={props.sub}><div class="mt-0.5 text-xs text-muted-foreground">{props.sub}</div></Show>
    </div>
  );
}

function Fact(props: { icon: JSX.Element; label: string; value: JSX.Element; sub?: JSX.Element }) {
  return (
    <div class="flex gap-3 rounded-2xl bg-muted/60 p-3">
      <span class="mt-0.5 text-primary">{props.icon}</span>
      <div class="min-w-0">
        <div class="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{props.label}</div>
        <div class="truncate text-sm font-semibold">{props.value}</div>
        <Show when={props.sub}><div class="truncate text-xs text-muted-foreground">{props.sub}</div></Show>
      </div>
    </div>
  );
}

function Mini(props: { value: JSX.Element; label: string }) {
  return (<div><div class="font-display text-3xl font-semibold leading-none">{props.value}</div>
    <div class="mt-1 text-[11px] uppercase tracking-wider text-white/55">{props.label}</div></div>);
}

/** Community preview: public explorers ranked by countries; open beta with whitelist approval. */
export function Community(props: { public?: boolean }) {
  const q = useQuery(() => ({ queryKey: ["community"], queryFn: () => get("/api/v1/community"), staleTime: 300_000 }));
  const medal = ["#ACE1AF", "#A9CCFF", "#E6F0FF"];  // celadon, soft blue, ice
  return (
    <section class="night relative overflow-hidden rounded-[24px] p-6 text-white ring-1 ring-white/10 md:p-7">
      <div class="flex items-center justify-between">
        <div class="eyebrow text-mint">Community</div>
        <span class="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/70 ring-1 ring-white/15">Beta</span>
      </div>
      <h2 class="font-display mt-2 text-3xl font-semibold">Explorer leaderboard</h2>
      <Show when={q.data} fallback={<div class="mt-6 h-40 animate-pulse rounded-2xl bg-white/5" />}>
        {(d) => (<>
          <div class="mt-3 text-sm text-white/65">
            <b class="text-white">{n(d().totals.members)}</b> {d().totals.members === 1 ? "explorer" : "explorers"} · <b class="text-white">{n(d().totals.countries)}</b> countries ·{" "}
            <b class="text-white">{compact(d().totals.checkins)}</b> checkins
          </div>
          <ol class="mt-5 space-y-2">
            <For each={d().leaders.slice(0, 5)}>{(u: any, i) => (
              <li class="flex items-center gap-3 rounded-2xl bg-white/[0.06] px-3 py-2.5 ring-1 ring-white/10">
                <span class="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-night"
                  style={{ background: medal[i()] ?? "rgb(255 255 255 / 0.25)" }}>{i() + 1}</span>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-semibold">{u.name}</div>
                  <div class="truncate text-[11px] text-white/55">{n(u.cities)} cities · {compact(u.checkins)} checkins</div>
                </div>
                <div class="text-right"><div class="font-display text-xl font-semibold text-mint">{u.countries}</div>
                  <div class="text-[10px] uppercase tracking-wider text-white/50">countries</div></div>
              </li>
            )}</For>
            <Show when={d().leaders.length < 3}>
              <li class="rounded-2xl border border-dashed border-white/20 px-3 py-3 text-center text-xs text-white/55">
                Your name here. Countries, parks, wonders and sticker boards fill up as explorers join.
              </li>
            </Show>
          </ol>
          <Show when={props.public}>
            <a href={LOGIN} class="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-mint hover:underline">
              Connect Foursquare to join the beta<ArrowRight class="h-4 w-4" /></a>
          </Show>
        </>)}
      </Show>
    </section>
  );
}

/** Landing page: globe hero + four bento groups (reach, activity, bucket list, records & firsts). */
export function Headline(props: { h: any; name?: string; globe?: any[]; public?: boolean }) {
  const navigate = useNavigate();
  const globe = useQuery(() => ({ queryKey: ["globe"], queryFn: () => get("/api/v1/globe"), staleTime: 300_000, enabled: !props.globe }));
  const countries = () => props.globe ?? globe.data?.countries;
  const name = () => props.name || "Dustin Whittle";
  const first = () => name().split(" ")[0];
  const r = () => props.h.reach, a = () => props.h.activity, b = () => props.h.bucket, rec = () => props.h.records;
  const years = () => a().first ? `${date(a().first, 4)} – ${date(a().last, 4)}` : `${a().years} ${a().years === 1 ? "year" : "years"}`;
  return (
    <>
      {/* split hero: introduce Internet Adventurer, then Dustin's travels beside the community */}
      <section class="night topo star-field relative mb-5 grid overflow-hidden rounded-[28px] text-white shadow-2xl shadow-emerald/10 ring-1 ring-white/10 lg:grid-cols-[1.1fr_1fr]">
        <div class="relative z-10 flex flex-col justify-center p-8 md:p-12">
          <div class="eyebrow inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-white/80 ring-1 ring-white/15 backdrop-blur">
            <Compass class="h-3.5 w-3.5 text-mint" />Travel Insights · Beta
          </div>
          <h1 class="font-display mt-6 text-5xl font-semibold leading-[0.98] md:text-[64px]">
            Map everywhere<br />you've <em class="text-aurora not-italic md:italic">ever been.</em>
          </h1>
          <p class="mt-5 max-w-xl text-[15px] leading-relaxed text-white/75">
            Connect Foursquare and years of Swarm checkins become your travel story: every country and city on a living globe, the
            places you've lived and loved, the world's wonders you've ticked off, and your next great trip planned day by day.
            Free, your checkins never public, and nothing is ever sold.
          </p>
          <div class="mt-7 flex flex-wrap items-center gap-3 text-sm">
            <Show when={props.public} fallback={
              <Link to="/atlas" class="aurora inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 font-semibold shadow-lg shadow-emerald/30 transition hover:brightness-110">
                Open your atlas<ArrowRight class="h-4 w-4" /></Link>}>
              <a href={LOGIN} class="aurora inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 font-semibold shadow-lg shadow-emerald/30 transition hover:brightness-110">
                Join the beta with Foursquare<ArrowRight class="h-4 w-4" /></a>
            </Show>
            <a href="#dustin" class="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-medium text-white/85 ring-1 ring-white/25 transition hover:bg-white/10">
              {props.public ? `Explore ${first()}'s travels` : "Your highlights"}</a>
          </div>
          <div class="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5">
            <Mini value={<CountUp value={r().countries} />} label="countries" />
            <Mini value={<CountUp value={r().cities} compact />} label="cities" />
            <Mini value={<CountUp value={a().checkins} compact />} label="checkins" />
            <Mini value={<>{r().earth_laps}×</>} label="around the Earth" />
          </div>
        </div>
        <div class="relative h-[360px] lg:h-[560px]">
          <Globe countries={countries()} onPick={(cc) => !props.public && navigate({ to: "/atlas", search: { cc } as any })} />
          <div class="pointer-events-none absolute bottom-4 right-5 flex items-center gap-3 text-[10px] text-white/50">
            <span class="inline-flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-ok" />been there</span>
            <span class="inline-flex items-center gap-1"><span class="h-2 w-2 rounded-full bg-azure" />best places waiting</span>
            <span>· drag to spin</span>
          </div>
        </div>
      </section>

      <div class="mb-8 grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section id="dustin" class="topo topo-ink relative scroll-mt-6 overflow-hidden rounded-[24px] border bg-card p-6 md:p-7">
          <div class="eyebrow text-glow">{props.public ? "Featured explorer" : "Your travels"}</div>
          <div class="mt-2 flex flex-wrap items-end justify-between gap-3">
            <h2 class="font-display text-3xl font-semibold">{name()}</h2>
            <span class="text-xs text-muted-foreground">{years()} · {a().years} {a().years === 1 ? "year" : "years"} on the road</span>
          </div>
          <p class="font-display mt-4 text-[26px] leading-snug md:text-[30px]">
            <span class="text-glow font-semibold"><CountUp value={r().countries} /></span> countries across{" "}
            <span class="font-semibold"><CountUp value={r().continents.length} /></span> continents,{" "}
            <span class="font-semibold"><CountUp value={a().places} /></span> places and{" "}
            <span class="font-semibold"><CountUp value={a().checkins} /></span> checkins.
          </p>
          <p class="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {compact(r().km ?? 0)} km travelled through <b class="text-foreground"><CountUp value={r().cities} /></b> cities and{" "}
            <b class="text-foreground"><CountUp value={r().regions} /></b> states &amp; regions — <b class="text-foreground">{b().best_seen ?? 0}</b> of the world's best-rated places seen so far.
          </p>
          <div class={props.public ? "hidden" : "mt-5 flex flex-wrap gap-2 text-xs"}>
            <Link to="/atlas" class="inline-flex items-center gap-1 rounded-full bg-foreground px-3.5 py-1.5 font-semibold text-background hover:opacity-90">Open the atlas<ArrowRight class="h-3.5 w-3.5" /></Link>
            <Link to="/best" class="rounded-full px-3.5 py-1.5 font-medium ring-1 ring-border hover:bg-muted">Best of</Link>
            <Link to="/best" search={{ view: "leaderboard" } as any} class="rounded-full px-3.5 py-1.5 font-medium ring-1 ring-border hover:bg-muted">Top places</Link>
          </div>
        </section>
        <Community public={props.public} />
      </div>

      <div class="mb-4 flex items-end justify-between">
        <h2 class="font-display text-2xl font-semibold">{props.public ? `${first()}'s travels in numbers` : "Your travels in numbers"}</h2>
      </div>
      {/* bento */}
      <div class="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Tile title="Reach" icon={<Globe2 class="h-4 w-4" />} class="xl:col-span-2" accent="#0A5CFF">
          <div class="flex flex-wrap items-center gap-6">
            <Ring pct={(100 * r().countries) / r().countries_world} size={108} tone="blue"
              label={<div><div class="text-2xl font-bold"><CountUp value={r().countries} /></div><div class="text-[10px] text-muted-foreground">of {r().countries_world}</div></div>} />
            <div class="grid flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <Big value={<CountUp value={r().regions} />} label="States & regions" />
              <Big value={<CountUp value={r().provinces} />} label="Provinces & counties" />
              <Big value={<CountUp value={r().cities} compact />} label="Cities" />
              <Big value={<CountUp value={r().km ?? 0} compact />} label="Kilometres" sub={`${r().earth_laps}× around the Earth`} />
              <Big value={<CountUp value={r().moon_trips ?? 0} decimals={1} />} label="Trips to the Moon" />
              <Big value={<CountUp value={r().continents.length} />} label="Continents" />
            </div>
          </div>
          <div class="mt-4 flex flex-wrap gap-1.5">
            <For each={ALL_CONTINENTS}>{(c) => (
              <span class={cn("rounded-full px-2.5 py-1 text-[11px] font-medium", r().continents.includes(c) ? "bg-ok/15 text-ok ring-1 ring-ok/30" : "bg-muted text-muted-foreground")}>{c}</span>
            )}</For>
          </div>
        </Tile>

        <Tile title="Activity" icon={<Activity class="h-4 w-4" />} class="xl:col-span-2" accent="#0B1F4D">
          <div class="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Big value={<CountUp value={a().checkins} compact />} label="Checkins" sub={`${a().per_active_day} per active day`} />
            <Big value={<CountUp value={a().places} compact />} label="Unique places" sub={`${a().new_place_share}% were new`} />
            <Big value={<CountUp value={a().years} />} label="Years active" sub={years()} />
            <Big value={<CountUp value={a().days} compact />} label="Days with a checkin" />
          </div>
          <div class="mt-4 grid gap-2 sm:grid-cols-3">
            <Fact icon={<Flame16 />} label="Longest streak" value={`${n(a().streak?.days)} days`} sub={a().streak?.start ? `${a().streak.start} → ${a().streak.end}` : ""} />
            <Show when={a().busiest_day}><Fact icon={<Trophy class="h-4 w-4" />} label="Busiest day" value={`${a().busiest_day?.n} checkins`} sub={a().busiest_day ? `${a().busiest_day?.d}${a().busiest_day?.where ? ` · ${a().busiest_day.where}` : ""}` : ""} /></Show>
            <Fact icon={<Award class="h-4 w-4" />} label="Busiest year" value={a().busiest_year?.y} sub={`${n(a().busiest_year?.n)} checkins`} />
          </div>
        </Tile>

        <Tile title="Bucket list" icon={<Flag class="h-4 w-4" />} class="xl:col-span-2" accent="#12B76A"
          action={<Link to="/atlas" class="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Atlas<ArrowRight class="h-3 w-3" /></Link>}>
          <div class="flex flex-wrap items-center gap-6">
            <Ring pct={b().best_pct} size={108}
              label={<div><div class="text-2xl font-bold"><CountUp value={b().best_pct} decimals={1} suffix="%" /></div><div class="text-[10px] text-muted-foreground">best seen</div></div>} />
            <div class="grid flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <Big value={<CountUp value={b().best_total - b().best_seen} compact />} label="Best places left" sub={`of ${n(b().best_total)} rated 8.8+`} />
              <Big value={<CountUp value={b().saved_left} compact />} label="Saved, not yet" sub={`of ${n(b().saved)} saved`} />
              <Big value={<CountUp value={b().regions_left} />} label="Regions left" sub={`of ${n(b().regions_total)} in your countries`} />
            </div>
          </div>
          <Show when={b().next_regions?.length}>
            <div class="mt-4 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Next up — unvisited regions with the most best places</div>
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              <For each={b().next_regions.slice(0, 4)}>{(x: any) => (
                <Link to="/atlas" search={{ cc: x.cc } as any} class="flex items-center gap-3 rounded-2xl bg-muted/60 p-3 transition hover:bg-primary/10">
                  <span class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-xs font-bold text-primary-foreground">{x.best}</span>
                  <div class="min-w-0"><div class="truncate text-sm font-semibold">{x.region}</div>
                    <div class="truncate text-xs text-muted-foreground">{x.country}{x.top_place ? ` · ${x.top_place}` : ""}</div></div>
                </Link>
              )}</For>
            </div>
          </Show>
        </Tile>

        <Show when={props.h.records}>
        <Tile title="Records & firsts" icon={<Mountain class="h-4 w-4" />} class="xl:col-span-2" accent="#3D8BFF">
          <div class="grid gap-2 sm:grid-cols-2">
            <Show when={rec().first}>{(f) => <Fact icon={<Flag class="h-4 w-4" />} label="First checkin" value={f().name} sub={`${date(f().t)} · ${f().city ? f().city + ", " : ""}${f().country}`} />}</Show>
            <Show when={rec().most_visited}>{(m) => <Fact icon={<Trophy class="h-4 w-4" />} label="Most visited" value={m().name} sub={`${n(m().n)} checkins · ${m().city ?? ""}`} />}</Show>
            <Show when={rec().furthest}>{(f) => <Fact icon={<Home class="h-4 w-4" />} label={`Furthest from ${rec().home?.city ?? "home"}`} value={`${n(f().km)} km`} sub={`${f().name} · ${f().country}`} />}</Show>
            <Show when={rec().longest_hop}>{(h) => <Fact icon={<Plane class="h-4 w-4" />} label="Longest hop" value={`${n(h().km)} km`} sub={`${h().from} → ${h().to}`} />}</Show>
          </div>
          <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <For each={Object.entries(rec().extremes ?? {})}>{([k, v]: [string, any]) => (
              <div class="rounded-2xl border p-3">
                <div class="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"><Compass class="h-3 w-3" />{k.replace("most", "")}</div>
                <div class="mt-0.5 truncate text-sm font-semibold">{v.city || v.name}</div>
                <div class="truncate text-xs text-muted-foreground">{v.country ?? v.cc} · {Math.abs(v.lat).toFixed(1)}°{v.lat >= 0 ? "N" : "S"}</div>
              </div>
            )}</For>
          </div>
        </Tile>
        </Show>
      </div>
    </>
  );
}

const Flame16 = () => <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>;
