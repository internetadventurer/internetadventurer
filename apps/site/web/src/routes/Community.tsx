import { ExportLinks, viewOf } from "~/components/ExportLinks";
import { GmapsLink } from "~/components/GmapsLink";
import { Reveal } from "~/components/Reveal";
import { Flag } from "~/components/Flag";
import { CommunityStickers } from "~/components/Stickers";
import { useQuery } from "@tanstack/solid-query";
import { venueUrl } from "~/lib/fsq";
import { Link } from "@tanstack/solid-router";
import { createSignal, For, Show } from "solid-js";
import { ArrowRight, Check, Compass, Globe2, Lock, LogIn, Map as MapIcon, Trophy, Users } from "@lucide/solid";
import { get } from "~/lib/api";
import { approved, LOGIN, useSession } from "~/lib/session";
import { Globe } from "~/components/Globe";
import { compact, n } from "~/lib/utils";

const METRICS: { key: string; label: string; unit: string }[] = [
  { key: "countries", label: "Countries", unit: "countries" },
  { key: "continents", label: "Continents", unit: "continents" },
  { key: "regions", label: "States & regions", unit: "regions" },
  { key: "cities", label: "Cities", unit: "cities" },
  { key: "checkins", label: "Checkins", unit: "checkins" },
  { key: "places", label: "Places", unit: "places" },
  { key: "km", label: "Distance", unit: "km" },
  { key: "checkins_year", label: "Active this year", unit: "checkins this year" },
  { key: "new_places_month", label: "New places (30 days)", unit: "new places" },
  { key: "category_count", label: "Variety", unit: "kinds of places" },
  { key: "streak", label: "Longest streak", unit: "days" },
  { key: "years", label: "Years exploring", unit: "years" },
  { key: "us_parks", label: "US national parks", unit: "of 63 parks" },
  { key: "state_parks", label: "State parks", unit: "state parks" },
  { key: "world_parks", label: "National parks", unit: "parks worldwide" },
  { key: "unesco", label: "UNESCO sites", unit: "World Heritage sites" },
  { key: "wonders", label: "Greatest wonders", unit: "of 50 wonders" },
  { key: "stickers", label: "Most stickers", unit: "stickers" },
  { key: "trips", label: "Trips", unit: "trips" },
  { key: "provinces", label: "Provinces & counties", unit: "provinces" },
];
/** One board per continent: countries explored there. */
const CONTINENTS: [string, string][] = [["EU", "Europe"], ["AS", "Asia"], ["NA", "North America"], ["SA", "South America"],
  ["AF", "Africa"], ["OC", "Oceania"], ["AN", "Antarctica"]];

export function Avatar(props: { photo?: string | null; name?: string; size?: number }) {
  const s = () => props.size ?? 36;
  return (
    <Show when={props.photo} fallback={
      <div class="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-mint to-primary font-semibold text-night"
        style={{ width: `${s()}px`, height: `${s()}px`, "font-size": `${s() / 2.6}px` }}>{(props.name || "?").slice(0, 1)}</div>}>
      <img src={props.photo!} alt="" referrerpolicy="no-referrer" class="shrink-0 rounded-full object-cover ring-2 ring-white/10"
        style={{ width: `${s()}px`, height: `${s()}px` }} />
    </Show>
  );
}

/** Public community: leaderboards, the combined globe, countries, and how to join. Aggregates only. */
export default function Community() {
  const ses = useSession();
  const [by, setBy] = createSignal("countries");
  const totals = useQuery(() => ({ queryKey: ["community"], queryFn: () => get("/api/v1/community"), staleTime: 300_000 }));
  const continent = () => (by().startsWith("continent:") ? by().slice(10) : null);
  const board = useQuery(() => ({ queryKey: ["board", by()], staleTime: 300_000,
    queryFn: () => continent() ? get(`/api/v1/community/leaderboard/continent/${continent()}`) : get("/api/v1/community/leaderboard", { by: by() }) }));
  const globe = useQuery(() => ({ queryKey: ["community-globe"], queryFn: () => get("/api/v1/community/globe"), staleTime: 300_000 }));
  const metric = () => METRICS.find((m) => m.key === by())
    ?? { key: "countries", label: `Countries in ${CONTINENTS.find(([c]) => c === continent())?.[1] ?? ""}`, unit: "countries" };
  const value = (r: any) => (continent() ? r.countries : r[by()]) ?? 0;
  const signedOut = () => !ses.data?.user;
  return (
    <div class="space-y-6">
      <section class="night topo star-field relative grid overflow-hidden rounded-[28px] text-white ring-1 ring-white/10 lg:grid-cols-[1fr_1.1fr]">
        <div class="relative z-10 flex flex-col justify-center p-8 md:p-12">
          <div class="eyebrow inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-white/80 ring-1 ring-white/15">
            <Users class="h-3.5 w-3.5 text-mint" />Community · Beta</div>
          <h1 class="font-display mt-6 text-5xl font-semibold leading-[0.98] md:text-6xl">Explorers,<br /><em class="text-aurora">together.</em></h1>
          <p class="mt-5 max-w-lg text-[15px] leading-relaxed text-white/75">
            Every explorer's footprint on one globe, and leaderboards for the most-travelled. Only summary stats are ever shared —
            never individual checkins, times or locations.
          </p>
          <Show when={totals.data}>
            {(t) => (
              <div class="mt-7 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-5">
                <Big value={n(t().totals.members)} label={t().totals.members === 1 ? "explorer" : "explorers"} />
                <Big value={n(t().totals.countries)} label="countries" />
                <Big value={compact(t().totals.checkins || 0)} label="checkins" />
              </div>
            )}
          </Show>
          <Show when={signedOut()}>
            <a href={LOGIN} class="aurora mt-7 inline-flex w-fit items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold shadow-lg shadow-emerald/30">
              Join the beta with Foursquare<ArrowRight class="h-4 w-4" /></a>
          </Show>
        </div>
        <div class="relative h-[340px] lg:h-[480px]">
          <Globe countries={globe.data?.countries ?? []} />
          <div class="pointer-events-none absolute bottom-4 right-5 text-[10px] text-white/50">countries explored by the community · drag to spin</div>
        </div>
      </section>

      <section class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div class="eyebrow text-glow">Leaderboards</div>
            <h2 class="font-display mt-1 text-3xl font-semibold">{continent() ? metric().label : `Most ${metric().label.toLowerCase()}`}</h2>
          </div>
          <div class="flex flex-wrap gap-1.5" role="tablist" aria-label="Leaderboard metric">
            <For each={METRICS}>{(m) => (
              <button role="tab" aria-selected={by() === m.key ? "true" : "false"} onClick={() => setBy(m.key)}
                class={`rounded-full px-3 py-1.5 text-xs font-medium transition ${by() === m.key ? "aurora" : "ring-1 ring-border text-muted-foreground hover:bg-muted"}`}>{m.label}</button>
            )}</For>
            <select aria-label="Countries by continent" value={continent() ? by() : ""} onChange={(e) => e.currentTarget.value && setBy(e.currentTarget.value)}
              class={`rounded-full px-3 py-1.5 text-xs font-medium ${continent() ? "aurora" : "ring-1 ring-border text-muted-foreground"} bg-transparent`}>
              <option value="">By continent…</option>
              <For each={CONTINENTS}>{([c, name]) => <option value={`continent:${c}`}>{name}</option>}</For>
            </select>
          </div>
        </div>
        <Reveal on={[by(), continent()]} testid="board-reveal">
        <Show when={board.data} fallback={<div class="mt-5 h-48 animate-pulse rounded-2xl bg-muted" />}>
          {(b) => (
            <ol class="mt-5 divide-y">
              <For each={b().rows} fallback={<li class="py-8 text-center text-sm text-muted-foreground">No public explorers yet — be the first.</li>}>{(r: any) => (
                <li class="flex items-center gap-3 py-3">
                  <span class={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${r.rank === 1 ? "bg-mint text-night" : r.rank === 2 ? "bg-sky text-night" : r.rank === 3 ? "bg-ice text-primary" : "bg-muted text-muted-foreground"}`}>{r.rank}</span>
                  <Avatar photo={r.photo} name={r.name} />
                  <Link to="/u/$handle" params={{ handle: r.handle }} class="min-w-0 flex-1 group">
                    <div class="truncate font-semibold group-hover:text-primary">{r.name}</div>
                    <div class="truncate text-xs text-muted-foreground">{[r.home_city, `${n(r.countries)} countries`, r.cities != null ? `${n(r.cities)} cities` : null, `${compact(r.checkins || 0)} checkins`].filter(Boolean).join(" · ")}</div>
                  </Link>
                  <div class="text-right">
                    <div class="font-display text-2xl font-semibold text-glow">{by() === "km" ? compact(r.km || 0) : n(value(r))}</div>
                    <div class="text-[10px] uppercase tracking-wider text-muted-foreground">{metric().unit}</div>
                  </div>
                </li>
              )}</For>
            </ol>
          )}
        </Show>
        </Reveal>
      </section>

      <Show when={approved(ses.data)}>
        <Link to="/story" class="flex items-center justify-between gap-3 rounded-[24px] border bg-card p-5 transition hover:border-primary/40">
          <div><div class="font-semibold">How do you compare?</div>
            <div class="text-sm text-muted-foreground">Your percentile on every board, your cities through the community's eyes, and explorers who share them.</div></div>
          <span class="text-sm font-medium text-primary">Your story →</span>
        </Link>
      </Show>
      <CommunityBest />
      <CommunityStickers />

      <Show when={(globe.data?.countries ?? []).length}>
        <section class="rounded-[24px] border bg-card p-5 md:p-6">
          <div class="eyebrow text-glow">Where we've been</div>
          <h2 class="font-display mt-1 text-3xl font-semibold">Countries explored</h2>
          <div class="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <For each={globe.data!.countries}>{(c: any) => (
              <div class="flex items-center gap-3 rounded-2xl border px-3 py-2.5">
                <Flag cc={c.cc} class="text-lg" />
                <div class="min-w-0 flex-1"><div class="truncate text-sm font-medium">{c.name}</div>
                  <div class="text-xs text-muted-foreground">{compact(c.checkins)} checkins · {compact(c.places)} places</div></div>
                <span class="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-semibold text-ok-fg">{c.explorers}</span>
              </div>
            )}</For>
          </div>
        </section>
      </Show>

      <HowItWorks signedOut={signedOut()} />
    </div>
  );
}

function Big(props: { value: string; label: string }) {
  return (<div><div class="font-display text-3xl font-semibold leading-none">{props.value}</div>
    <div class="mt-1 text-[11px] uppercase tracking-wider text-white/55">{props.label}</div></div>);
}

function HowItWorks(props: { signedOut: boolean }) {
  const steps = [
    { icon: LogIn, title: "Connect Foursquare", body: "Sign in with your Foursquare / Swarm account. We only ever get read access to your own history." },
    { icon: Compass, title: "We map your history", body: "Your checkins become a living atlas: countries, regions, cities, best places seen and still waiting." },
    { icon: Trophy, title: "Join the boards", body: "Your summary stats join the community leaderboards. Prefer privacy? Switch your profile off anytime." },
  ];
  return (
    <section class="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div class="rounded-[24px] border bg-card p-5 md:p-6">
        <div class="eyebrow text-glow">How it works</div>
        <h2 class="font-display mt-1 text-3xl font-semibold">Three steps to your atlas</h2>
        <div class="mt-5 grid gap-3 md:grid-cols-3">
          <For each={steps}>{(s, i) => (
            <div class="rounded-2xl border p-4">
              <div class="flex items-center gap-2"><span class="grid h-8 w-8 place-items-center rounded-full bg-ok-soft text-ok-fg"><s.icon class="h-4 w-4" /></span>
                <span class="text-xs font-semibold text-muted-foreground">Step {i() + 1}</span></div>
              <div class="mt-3 font-semibold">{s.title}</div>
              <p class="mt-1 text-sm text-muted-foreground">{s.body}</p>
            </div>
          )}</For>
        </div>
      </div>
      <div class="night rounded-[24px] p-5 text-white ring-1 ring-white/10 md:p-6">
        <div class="eyebrow text-mint">Privacy first</div>
        <ul class="mt-3 space-y-2.5 text-sm text-white/80">
          <For each={["Free and strictly non-commercial — no ads, nothing sold", "Only summary stats are public, never checkins or locations",
            "Foursquare owns your data; we just show it to you", "Private profile or full deletion anytime"]}>{(t) => (
            <li class="flex gap-2"><Check class="mt-0.5 h-4 w-4 shrink-0 text-mint" />{t}</li>
          )}</For>
        </ul>
        <div class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <Link to="/privacy-policy" class="text-mint hover:underline"><Lock class="mr-1 inline h-3 w-3" />Privacy Policy</Link>
          <Link to="/terms-of-use" class="text-mint hover:underline"><MapIcon class="mr-1 inline h-3 w-3" />Terms of Use</Link>
        </div>
        <Show when={props.signedOut}>
          <a href={LOGIN} class="aurora mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-semibold">
            Join the beta<ArrowRight class="h-4 w-4" /></a>
          <p class="mt-2 text-xs text-white/55">Beta accounts are approved individually.</p>
        </Show>
      </div>
    </section>
  );
}

/** The community's best places: every explorer's favorites (likes, curated-list endorsements, repeat visits) pooled,
 * drillable World → country → region. Only aggregates — never who saved what. */
function CommunityBest() {
  const [scope, setScope] = createSignal<{ cc?: string; state?: string }>({});
  const q = useQuery(() => ({ queryKey: ["community-places", scope()], staleTime: 300_000,
    queryFn: () => get("/api/v1/community/places", { ...scope(), limit: 50 }) }));
  const title = () => scope().state ? `${scope().state}` : scope().cc ? (q.data?.rows?.[0]?.country ?? scope().cc) : "the world";
  return (
    <section class="rounded-[24px] border bg-card p-5 md:p-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div><div class="eyebrow text-glow">Community favorites</div>
          <h2 class="font-display mt-1 text-3xl font-semibold">Best places in {title()}</h2>
          <div class="mt-2"><ExportLinks href={(f) => `/community/export.${f}?${new URLSearchParams(Object.entries({ cc: scope().cc, state: scope().state }).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString()}`}
            name={`Community best - ${title()}`} view={viewOf(q.data?.rows ?? [])} /></div>
          <p class="mt-1 text-xs text-muted-foreground">Pooled from every explorer's likes, the curated lists they follow and the places they return to.</p></div>
        <div class="flex flex-wrap items-center gap-1.5 text-xs">
          <button class="rounded-full px-3 py-1.5 ring-1 ring-border hover:bg-muted" onClick={() => setScope({})}>World</button>
          <Show when={scope().cc}><button class="rounded-full px-3 py-1.5 ring-1 ring-border hover:bg-muted" onClick={() => setScope({ cc: scope().cc })}><Flag cc={scope().cc} class="mr-1" />{scope().cc}</button></Show>
          <Show when={!scope().state && (q.data?.scopes ?? []).length}>
            <select aria-label={scope().cc ? "Region" : "Country"} class="rounded-full bg-transparent px-3 py-1.5 ring-1 ring-border"
              onChange={(e) => { const v = e.currentTarget.value; if (v) setScope(scope().cc ? { cc: scope().cc, state: v } : { cc: v }); }}>
              <option value="">{scope().cc ? "Region…" : "Country…"}</option>
              <For each={q.data?.scopes ?? []}>{(x: any) => <option value={x.key}>{x.name} · {n(x.places)}</option>}</For>
            </select>
          </Show>
        </div>
      </div>
      <Show when={q.data} fallback={<div class="mt-5 h-48 animate-pulse rounded-2xl bg-muted" />}>
        <ol class="mt-5 grid gap-2 md:grid-cols-2">
          <For each={q.data!.rows} fallback={<li class="py-8 text-center text-sm text-muted-foreground md:col-span-2">No favorites published here yet.</li>}>{(r: any) => (
            <li class="relative"><GmapsLink id={r.id} name={r.name} public class="absolute right-2 top-2 z-10" /><a href={venueUrl(r.id)} target="_blank" rel="noopener" class="flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition hover:border-primary/40 hover:bg-muted/50">
              <span class={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${r.rank <= 3 ? "bg-mint text-night" : "bg-muted text-muted-foreground"}`}>{r.rank}</span>
              <div class="min-w-0 flex-1"><div class="truncate text-sm font-semibold">{r.name}</div>
                <div class="flex items-center gap-1.5 truncate text-xs text-muted-foreground"><Flag cc={r.cc} country={r.country} />{[r.category, r.city, r.state, scope().cc ? null : r.country].filter(Boolean).join(" · ")}</div></div>
              <div class="text-right text-[11px] text-muted-foreground tabular-nums">
                <div class="font-display text-lg font-semibold text-glow">{r.score}</div>
                {r.members > 1 ? `${r.members} explorers` : r.endorsements ? `${r.endorsements} lists` : r.likes ? "liked" : "favorite"}</div>
            </a></li>)}</For>
        </ol>
      </Show>
    </section>
  );
}
