/**
 * /places/world and /place/$slug: the place reference. Every value shows where it came from (open "How we know" on any
 * fact), every outside source is a reference card with a deep link, fun facts carry their comparison, and anything
 * missing or stale is listed with where to fix it.
 */
import { Link, useParams } from "@tanstack/solid-router";
import { JourneysHere } from "~/features/publishing/JourneyLists";
import { useQuery } from "@tanstack/solid-query";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { ArrowUpRight, BadgeCheck, BookOpen, ChevronRight, Globe2, Info, Link2, Sparkles, Trophy, Users } from "@lucide/solid";
import { get } from "~/lib/api";
import { useSession } from "~/lib/session";
import { compact, n } from "~/lib/utils";
import { Flag } from "~/components/Flag";
import { BestTime } from "~/components/BestTime";
import { Awards, PlaceLocal } from "~/components/PlaceLocal";
import { PlaceWorld } from "~/components/PlaceWorld";
import { DeepDiscover, HowItWorks, PlaceAtlas, PlaceRanks, ResearchFacts, WhoDoesWhat } from "~/components/PlaceResearch";

type Cite = { value: any; unit: string | null; as_of: string | null; source: string; source_name: string; record: string | null; revision: string | null;
  retrieved_at: number; license: string | null; url: string | null; qualifiers: any; superseded_at: number | null };
type Fact = { value: any; unit: string | null; as_of: string | null; claims: Cite[]; history: Cite[] };

const LABELS: Record<string, string> = {
  population: "Population", area_km2: "Area", capital: "Capital", continent: "Continent", hdi: "Human Development Index", gdp_per_capita: "GDP per person",
  life_expectancy: "Life expectancy", internet_users_pct: "People online", tourist_arrivals: "International visitors", urban_pct: "Living in cities",
  forest_pct: "Forest cover", density_per_km2: "Population density", elevation_m: "Elevation", inception: "Founded", coastline_km: "Coastline",
  highest_point: "Highest point", lowest_point: "Lowest point", mean_elevation: "Mean elevation", climate: "Climate", terrain: "Terrain",
  natural_resources: "Natural resources", natural_hazards: "Natural hazards", languages: "Languages", median_age: "Median age",
  national_symbols: "National symbols", national_anthem: "National anthem", independence: "Independence", area_comparative: "Size, compared",
  world_heritage_sites: "World Heritage sites", national_parks: "National parks", botanical_gardens: "Botanical gardens",
  unesco_cultural_sites: "Cultural World Heritage", unesco_natural_sites: "Natural World Heritage", unesco_mixed_sites: "Mixed World Heritage",
  unesco_in_danger: "World Heritage in danger", unesco_tentative_sites: "On the Tentative List", biosphere_reserves: "Biosphere Reserves", global_geoparks: "Global Geoparks",
  long_distance_trails: "Long-distance trails", length_km: "Length (km)", route_type: "Kind of route", iucn_category: "IUCN category",
  type: "Type", heritage: "Heritage status", visitors_per_year: "Visitors a year", height_m: "Height", website: "Official website", official_name: "Official name",
  local_tip: "Local tip", known_for: "Known for", best_time_to_visit: "Best time to visit", nickname: "Nickname", pronunciation: "Pronunciation", fun_fact: "Fun fact",
  length_m: "Length", named_after: "Named after", michelin_stars: "Michelin stars", notability: "Wikipedia articles about it",
  electricity_access_pct: "Access to electricity", safe_water_pct: "Safe drinking water", airports: "Airports", railways_km: "Railways", roadways_km: "Roads",
  broadband_per_100: "Home broadband", mobile_per_100: "Mobile subscriptions", internet_code: "Internet domain",
  physicians_per_1000: "Doctors", hospital_beds_per_1000: "Hospital beds", infant_mortality_per_1000: "Infant mortality",
  renewable_energy_pct: "Renewable energy", pm25: "Air pollution (PM2.5)", environmental_issues: "Environmental issues", homicides_per_100k: "Homicide rate",
};
const KEY = ["type", "route_type", "length_km", "iucn_category", "michelin_stars", "heritage", "length_m", "named_after", "notability", "inception", "height_m", "visitors_per_year", "website", "official_name", "population", "area_km2", "capital", "continent", "gdp_per_capita", "life_expectancy", "hdi", "density_per_km2", "urban_pct", "internet_users_pct", "tourist_arrivals", "elevation_m", "inception"];
const LAND = ["area_comparative", "coastline_km", "highest_point", "lowest_point", "mean_elevation", "climate", "terrain", "natural_resources", "natural_hazards", "forest_pct"];
const CULTURE = ["languages", "median_age", "national_symbols", "national_anthem", "independence"];
const NATURE = ["world_heritage_sites", "national_parks", "botanical_gardens", "unesco_cultural_sites", "unesco_natural_sites", "unesco_mixed_sites", "unesco_in_danger",
  "unesco_tentative_sites", "biosphere_reserves", "global_geoparks", "long_distance_trails"];
const COMMUNITY = ["known_for", "best_time_to_visit", "local_tip", "nickname", "pronunciation", "fun_fact"];
/** Countries: life there, by theme (World Bank and the Factbook), each figure with its year and source. */
const LIFE: [string, string[]][] = [["Infrastructure", ["electricity_access_pct", "safe_water_pct", "airports", "railways_km", "roadways_km"]],
  ["Internet", ["broadband_per_100", "mobile_per_100", "internet_code"]], ["Health", ["physicians_per_1000", "hospital_beds_per_1000", "infant_mortality_per_1000"]],
  ["Environment", ["renewable_energy_pct", "pm25", "environmental_issues"]], ["Safety", ["homicides_per_100k"]]];
const CONTINENT_SLUG = (c: string) => c.toLowerCase().replace(/\s+/g, "-");
const RANKS: Record<string, string> = { "rank.world_happiness": "World Happiness Report", "rank.happy_city": "Happy City Index", "rank.eiu_liveability": "EIU Global Liveability",
  "rank.monocle_qol": "Monocle Quality of Life", "rank.oxford_cities": "Oxford Economics Global Cities", "rank.usnews_states": "U.S. News Best States",
  "rank.wallethub_happiest": "WalletHub Happiest States", "rank.usnews_places": "U.S. News Best Places to Live" };

function show(prop: string, v: any, unit: string | null) {
  if (v == null) return "—";
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === "object" ? `${x.name ?? ""}${x.year ? ` (${x.year})` : ""}` : String(x))).join(", ");
  if (typeof v === "object" && "name" in v) return v.name;
  if (prop === "michelin_stars" && typeof v === "object") return `${v.stars ? "★".repeat(Math.min(3, v.stars)) : "Starred"}${v.year ? ` (${v.year})` : ""}`;
  if (prop === "length_m" && typeof v === "number") return v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)} km` : `${n(Math.round(v))} m`;
  if (prop === "notability" && typeof v === "number") return `${n(v)} Wikipedias`;
  if (prop === "height_m" && typeof v === "number") return `${n(Math.round(v))} m`;
  if (prop === "visitors_per_year" && typeof v === "number") return v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : n(v);
  if (typeof v === "number") {
    if (prop === "population" || prop === "tourist_arrivals") return v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)} million` : n(v);
    if (prop === "gdp_per_capita") return `$${n(Math.round(v))}`;
    if (prop === "hdi") return v.toFixed(3);
    if (unit === "%") return `${v.toFixed(1)}%`;
    if (prop === "area_km2") return `${n(Math.round(v))} km²`;
    return `${n(Math.round(v * 10) / 10)}${unit && unit !== "%" ? ` ${unit}` : ""}`;
  }
  return String(v);
}
const when = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

/** One fact with its sources: the best value, and "How we know" listing every source that states it. */
function FactRow(p: { prop: string; f: Fact; wide?: boolean }) {
  const top = () => p.f.claims[0];
  return (
    <div class={`rounded-3xl border bg-paper p-4 ${p.wide ? "sm:col-span-2" : ""}`} data-testid={`fact-${p.prop}`}>
      <div class="text-xs font-medium text-muted">{LABELS[p.prop] ?? p.prop.replace(/_/g, " ")}</div>
      <div class={`mt-1 ${typeof p.f.value === "string" && p.f.value.length > 40 ? "text-sm leading-relaxed" : "text-xl font-semibold tracking-tight"}`}>
        <Show when={p.prop === "website" && typeof p.f.value === "string"} fallback={show(p.prop, p.f.value, p.f.unit)}>
          <a href={p.f.value} target="_blank" rel="noopener" class="text-base text-sky-ink hover:underline">{String(p.f.value).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")} ↗</a></Show></div>
      <details class="group mt-2 text-xs">
        <summary class="inline-flex cursor-pointer list-none items-center gap-1 text-muted hover:text-sky-ink">
          <BadgeCheck class="h-3.5 w-3.5 text-navy-ink" /><span class="font-medium text-navy-ink">{top().source_name}</span>{top().as_of ? ` · ${top().as_of}` : ""}<span class="text-sky-ink group-open:hidden">· How we know</span></summary>
        <ul class="mt-2 space-y-2 border-t pt-2">
          <For each={p.f.claims}>{(c, i) => (
            <li class="space-y-0.5">
              <div class="font-medium text-ink">{i() === 0 ? "Shown: " : "Also stated: "}{show(p.prop, c.value, c.unit)} <span class="font-normal text-muted">by {c.source_name}</span></div>
              <div class="text-muted">{c.as_of ? `Describes ${c.as_of}. ` : ""}Retrieved {when(c.retrieved_at)}{c.revision ? `, revision ${c.revision}` : ""}. Licence: {c.license ?? "see source"}.</div>
              <Show when={c.qualifiers?.method}><div class="text-muted">Method: {c.qualifiers.method}</div></Show>
              <Show when={c.qualifiers?.reference_url}><a href={c.qualifiers.reference_url} target="_blank" rel="noopener" class="text-sky-ink hover:underline">Reference ↗</a> </Show>
              <Show when={c.url}><a href={c.url!} target="_blank" rel="noopener" class="text-sky-ink hover:underline">See the record ↗</a></Show>
            </li>)}</For>
          <Show when={p.f.history.length}>
            <li class="text-muted">Earlier values: <For each={p.f.history}>{(h, i) => <>{i() ? "; " : ""}{show(p.prop, h.value, h.unit)} ({h.source_name}, until {when(h.superseded_at!)})</>}</For></li></Show>
        </ul>
      </details>
    </div>
  );
}

/** A US national park's visit essentials from the National Park Service: fees, passes, hours and today's alerts. */
function Visiting(p: { facts: Record<string, Fact> }) {
  const unit = () => p.facts.nps_unit.value as { code: string; name: string; url: string };
  const fees = () => (p.facts.entrance_fees?.value ?? []) as { title: string; cost: number | null; description: string | null }[];
  const passes = () => (p.facts.entrance_passes?.value ?? []) as { title: string; cost: number | null; description: string | null }[];
  const hours = () => (p.facts.operating_hours?.value ?? []) as { name: string; description: string | null }[];
  const alerts = () => (p.facts.nps_alerts?.value?.items ?? []) as { title: string; category: string; description: string | null; url: string | null; date: string | null }[];
  const cost = (c: number | null) => (c == null ? "" : c === 0 ? "Free" : `$${c % 1 ? c.toFixed(2) : c}`);
  const seen = () => p.facts.nps_unit.claims[0]?.retrieved_at;
  return (
    <Section title="Visiting" id="visiting" note="From the National Park Service">
      <div class="grid gap-3 lg:grid-cols-2" data-testid="visiting">
        <div class="space-y-2 rounded-3xl border bg-paper p-4">
          <h3 class="text-sm font-semibold">Entrance fees</h3>
          <Show when={fees().length} fallback={<p class="text-sm text-muted">No entrance fee listed.</p>}>
            <ul class="space-y-2 text-sm"><For each={fees()}>{(f) => <li><div class="flex justify-between gap-3 font-medium"><span>{f.title}</span><span class="tabular-nums">{cost(f.cost)}</span></div>
              <Show when={f.description}><p class="text-xs text-muted">{f.description}</p></Show></li>}</For></ul></Show>
          <Show when={passes().length}><h3 class="pt-2 text-sm font-semibold">Passes</h3>
            <ul class="space-y-1 text-sm"><For each={passes()}>{(f) => <li class="flex justify-between gap-3"><span>{f.title}</span><span class="tabular-nums">{cost(f.cost)}</span></li>}</For></ul></Show>
        </div>
        <div class="space-y-3">
          <div class={`rounded-3xl border p-4 ${alerts().length ? "border-warning/40 bg-surface" : "bg-paper"}`} data-testid="nps-alerts">
            <h3 class="text-sm font-semibold">{alerts().length ? `Alerts (${alerts().length})` : "Alerts"}</h3>
            <Show when={alerts().length} fallback={<p class="mt-1 text-sm text-muted">No alerts posted.</p>}>
              <ul class="mt-2 space-y-2 text-sm"><For each={alerts()}>{(a) => <li><span class="font-medium">{a.category}: </span>{a.title}
                <Show when={a.url}> <a href={a.url!} target="_blank" rel="noopener" class="text-sky-ink hover:underline">More ↗</a></Show></li>}</For></ul></Show>
          </div>
          <Show when={hours().length}><div class="rounded-3xl border bg-paper p-4"><h3 class="text-sm font-semibold">Hours</h3>
            <ul class="mt-1 space-y-1 text-sm"><For each={hours().slice(0, 4)}>{(h) => <li><span class="font-medium">{h.name}</span><Show when={h.description}><span class="text-muted">: {h.description}</span></Show></li>}</For></ul></div></Show>
        </div>
      </div>
      <p class="text-xs text-muted">From the <a href={unit().url} target="_blank" rel="noopener" class="text-sky-ink hover:underline">National Park Service page for {unit().name} ↗</a>
        {seen() ? `, checked ${when(seen())}` : ""}. Fees and rules change: check there before you go. A ticket inside a national park is handled by the federal Central Violations Bureau.</p>
    </Section>
  );
}

type BestRow = { id: string; name: string; slug: string; why: string | null };
type Best = { total: number; method: string; rows: BestRow[] };
const BEST_TITLES: [key: "sights" | "parks" | "eat", title: string, empty: string][] = [
  ["sights", "Sights", "No sights recorded here yet."], ["parks", "Parks and gardens", "No parks or gardens recorded here yet."],
  ["eat", "Places to eat", "No starred restaurants recorded here yet. Community favourites appear once enough explorers have been."]];

/** The best of here: top 10 sights, parks and gardens, and places to eat, each opening to the top 100 and beyond. */
function BestHere(p: { best: Record<string, Best>; slug: string; name: string }) {
  const any = () => BEST_TITLES.some(([k]) => p.best[k]?.total);
  return (
    <Show when={any()}>
      <Section title={`The best of ${p.name}`} id="best-here" note="Ranked from open data; open a list for its method">
        <div class="grid gap-3 lg:grid-cols-3" data-testid="best-here">
          <For each={BEST_TITLES}>{([key, title, empty]) => <BestColumn list={key} title={title} empty={empty} first={p.best[key]} slug={p.slug} />}</For>
        </div>
      </Section>
    </Show>
  );
}

function BestColumn(p: { list: string; title: string; empty: string; first: Best | undefined; slug: string }) {
  const [more, setMore] = createSignal<BestRow[]>([]), [loading, setLoading] = createSignal(false);
  const rows = () => [...(p.first?.rows ?? []), ...more()];
  const total = () => p.first?.total ?? 0;
  const load = async () => {
    setLoading(true);
    try { const r = await get(`/api/v1/public/place/${p.slug}/best/${p.list}`, { offset: rows().length, limit: rows().length < 100 ? 100 - rows().length : 100 }); setMore([...more(), ...r.rows]); }
    finally { setLoading(false); }
  };
  return (
    <div class="rounded-3xl border bg-paper p-4" data-testid={`best-${p.list}`}>
      <h3 class="text-sm font-semibold">{p.title}<Show when={total()}><span class="font-normal text-muted"> · top {Math.min(rows().length, total())} of {n(total())}</span></Show></h3>
      <Show when={rows().length} fallback={<p class="mt-2 text-sm text-muted">{p.empty}</p>}>
        <ol class="mt-2 space-y-1.5 text-sm"><For each={rows()}>{(r, i) => (
          <li class="flex gap-2"><span class="w-6 shrink-0 text-right tabular-nums text-muted">{i() + 1}.</span>
            <span><Link to="/place/$slug" params={{ slug: r.slug }} class="font-medium hover:underline">{r.name}</Link>
              <Show when={r.why}><span class="block text-xs text-muted">{r.why}</span></Show></span></li>)}</For></ol>
        <Show when={rows().length < Math.min(total(), 2000)}>
          <button type="button" class="mt-3 text-sm font-medium text-sky-ink hover:underline disabled:opacity-50" disabled={loading()} onClick={load}>
            {loading() ? "Loading…" : rows().length < 100 ? `Show the top ${Math.min(100, total())}` : "Show the next 100"}</button></Show>
        <Show when={p.first?.method}><p class="mt-2 text-xs text-muted">{p.first!.method}.</p></Show>
      </Show>
    </div>
  );
}

const Section = (p: { title: string; icon?: any; children: any; id?: string; note?: string }) => (
  <section id={p.id} class="space-y-3">
    <div class="flex items-baseline gap-2"><h2 class="text-lg font-semibold tracking-tight">{p.title}</h2><Show when={p.note}><span class="text-xs text-muted">{p.note}</span></Show></div>
    {p.children}
  </section>
);

export default function PlacePage() {
  const params = useParams({ strict: false }) as () => { slug: string };
  const ses = useSession();
  const q = useQuery(() => ({ queryKey: ["place", params().slug], queryFn: () => get(`/api/v1/public/place/${params().slug}`) }));
  const season = useQuery(() => ({ queryKey: ["place-season", params().slug], queryFn: () => get(`/api/v1/public/place/${params().slug}/season`) }));
  const facts = createMemo(() => (q.data?.facts ?? {}) as Record<string, Fact>);
  const have = (keys: string[]) => keys.filter((k) => facts()[k]);
  const ranks = () => Object.keys(facts()).filter((k) => k.startsWith("rank."));
  const missing = () => ({ country: [...KEY.filter((k) => !["type", "heritage", "height_m", "visitors_per_year", "website", "official_name", "inception", "elevation_m"].includes(k)), ...LAND],
    region: ["population", "area_km2", "capital"], city: ["population", "area_km2", "elevation_m", "inception"], neighbourhood: ["population"], street: ["length_m", "inception"],
    place: ["type", "inception", "website"] } as Record<string, string[]>)[q.data?.place.kind ?? "place"]?.filter((k) => !facts()[k]) ?? [];
  const img = () => typeof facts().image?.value === "string" ? facts().image.value : null;
  return (
    <Show when={q.data} fallback={<div class="py-16 text-center text-muted">{q.isError ? "We don't have a page for that place yet." : "Loading…"}</div>}>
      {(d) => (
        <article class="space-y-8" data-testid="place-page">
          <header class="space-y-4">
            <nav aria-label="Breadcrumb" class="flex flex-wrap items-center gap-1 text-sm text-muted">
              <Link to="/places/world" class="hover:text-sky-ink">World</Link>
              <Show when={d().place.kind === "country" && Array.isArray(facts().continent?.value) && facts().continent.value[0]}>
                <ChevronRight class="h-3.5 w-3.5" /><Link to="/places/world/$continent" params={{ continent: CONTINENT_SLUG(facts().continent.value[0]) }} class="hover:text-sky-ink">{facts().continent.value[0]}</Link></Show>
              <For each={d().chain}>{(c: any) => <><ChevronRight class="h-3.5 w-3.5" /><Link to="/place/$slug" params={{ slug: c.slug }} class="hover:text-sky-ink">{c.name}</Link></>}</For>
            </nav>
            <div class="flex flex-wrap items-end gap-4">
              <Show when={d().place.kind === "country" && d().place.cc}><span class="text-5xl leading-none"><Flag cc={d().place.cc} /></span></Show>
              <div>
                <div class="text-xs font-semibold text-sky-ink">{facts().type?.value ?? d().place.kind}{d().place.code ? ` · ${d().place.code}` : ""}</div>
                <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">{d().place.name}</h1>
              </div>
            </div>
            <Show when={facts().background}><p class="w-full text-base leading-relaxed text-muted">{String(facts().background.value).slice(0, 600)}{String(facts().background.value).length > 600 ? "…" : ""}
              <span class="ml-1.5 inline-flex h-5 items-center rounded-full bg-navy-soft px-2 align-[2px] text-[11px] font-semibold text-navy-ink">{facts().background.claims[0].source_name}</span></p></Show>
            <Show when={img()}><img src={img()!} alt="" class="max-h-80 w-full rounded-2xl border object-cover" loading="lazy" referrerpolicy="no-referrer" /></Show>
          </header>

          <Show when={d().superlatives.length}>
            <Section title="Fun facts" note="Computed from the facts below, compared with every peer we have data for">
              <ul class="grid gap-2 sm:grid-cols-2" data-testid="superlatives">
                <For each={d().superlatives}>{(s: any) => (
                  <li class="flex gap-3 rounded-3xl border bg-paper p-4"><Sparkles class="mt-0.5 h-4 w-4 shrink-0 text-sky-ink" />
                    <div><div class="font-medium">{s.text}</div>
                      <div class="mt-0.5 text-xs text-muted">#{s.rank} of {s.of} {s.scope}{s.as_of ? ` · data for ${s.as_of}` : ""}{s.runner_up ? ` · next: ` : ""}
                        <Show when={s.runner_up}><Link to="/place/$slug" params={{ slug: s.runner_up.slug }} class="text-sky-ink hover:underline">{s.runner_up.name}</Link></Show></div></div>
                  </li>)}</For>
              </ul>
            </Section>
          </Show>

          <PlaceRanks ranks={d().ranks ?? []} kind={d().place.kind} labels={Object.fromEntries((d().research?.groups ?? []).flatMap((g: any) => g.items.map((i: any) => [i.id, i.label])))} />
          <PlaceAtlas c={d().canonical} slug={params().slug} />
          <Show when={d().best}><BestHere best={d().best} slug={params().slug} name={d().place.name} /></Show>
          <Show when={have(KEY).length}><Section title="At a glance" note="Wikidata, the World Bank and the final World Factbook; open any value for its source"><div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><For each={have(KEY)}>{(k) => <FactRow prop={k} f={facts()[k]} />}</For></div></Section></Show>
          <Show when={season.isSuccess && season.data && d().place.kind !== "place" && d().place.kind !== "neighbourhood"}>
            <Section title="When to go" note="From climate normals and when explorers visit" id="best-time"><BestTime season={season.data} /></Section>
          </Show>
          <PlaceLocal d={d()} slug={params().slug} />
          <Show when={ses.data?.user && d().place.lat != null && ["place", "neighbourhood", "street", "city"].includes(d().place.kind)}>
            <YourPhotos lat={d().place.lat} lng={d().place.lng} radius={d().place.kind === "city" ? 8000 : d().place.kind === "neighbourhood" ? 1500 : 300} />
          </Show>
          <Show when={d().place.cc && (d().place.kind === "country" || d().place.kind === "city")}>
            <JourneysHere cc={d().place.cc} city={d().place.kind === "city" ? d().place.name : undefined} name={d().place.name} />
          </Show>
          <PlaceWorld slug={params().slug} kind={d().place.kind} />
          <Show when={ranks().length}>
            <Section title="Rankings" note="Rank and year as published; the full list is on each publisher's site">
              <ul class="grid gap-2 sm:grid-cols-2">
                <For each={ranks()}>{(k) => { const f = facts()[k], c = f.claims[0]; return (
                  <li class="flex items-start gap-3 rounded-3xl border bg-paper p-4"><Trophy class="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div><div class="font-medium">#{f.value.rank} in the {RANKS[k] ?? k.slice(5)} {f.as_of}</div>
                      <div class="mt-0.5 text-xs text-muted">{f.value.score != null ? `Score ${f.value.score}. ` : ""}Among {f.value.of}. <a href={c.url ?? "#"} target="_blank" rel="noopener" class="text-sky-ink hover:underline">Source ↗</a></div></div>
                  </li>); }}</For>
              </ul>
            </Section>
          </Show>
          <Awards awards={facts().awards} />
          <Show when={facts().nps_unit}><Visiting facts={facts()} /></Show>
          <Show when={have(NATURE).length}><Section title="Nature and heritage" note="Counted from Wikidata"><div class="grid gap-3 sm:grid-cols-3"><For each={have(NATURE)}>{(k) => <FactRow prop={k} f={facts()[k]} />}</For></div></Section></Show>
          <Show when={have(LAND).length}><Section title="The land" note="Wikidata and the final World Factbook"><div class="grid gap-3 sm:grid-cols-2"><For each={have(LAND)}>{(k) => <FactRow prop={k} f={facts()[k]} wide={String(facts()[k].value).length > 80} />}</For></div></Section></Show>
          <Show when={LIFE.some(([, ks]) => have(ks).length)}>
            <Section title={`Life in ${d().place.name}`} note="World Bank indicators and the final World Factbook edition, each with its year and source" id="life">
              <div class="space-y-4" data-testid="life">
                <For each={LIFE.filter(([, ks]) => have(ks).length)}>{([title, ks]) => (
                  <div class="space-y-2"><h3 class="text-sm font-semibold text-muted">{title}</h3>
                    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><For each={have(ks)}>{(k) => <FactRow prop={k} f={facts()[k]} wide={String(facts()[k].value).length > 80} />}</For></div></div>)}</For>
              </div>
            </Section>
          </Show>
          <ResearchFacts r={d().research} />
          <HowItWorks a={d().authorities} />
          <WhoDoesWhat a={d().authorities} name={d().place.name} slug={params().slug} />
          <Show when={have(CULTURE).length}><Section title="People and culture" note="The final CIA World Factbook (public domain)"><div class="grid gap-3 sm:grid-cols-2"><For each={have(CULTURE)}>{(k) => <FactRow prop={k} f={facts()[k]} />}</For></div></Section></Show>
          <Show when={have(COMMUNITY).length}><Section title="From the community" note="Members' own knowledge, reviewed and shared as open data (CC0)"><div class="grid gap-3 sm:grid-cols-2"><For each={have(COMMUNITY)}>{(k) => <FactRow prop={k} f={facts()[k]} />}</For></div></Section></Show>

          <Show when={d().community}>
            <Section title="Explorers who've been">
              <div class="flex items-center gap-3 rounded-3xl border bg-paper p-4"><Users class="h-5 w-5 text-sky-ink" />
                <div><b>{n(d().community.explorers)}</b> {d().community.explorers === 1 ? "explorer" : "explorers"} with a public profile, <b>{compact(d().community.checkins)}</b> checkins. <Link to="/community" class="text-sky-ink hover:underline">Community →</Link></div></div>
            </Section>
          </Show>

          <Show when={d().children.length}>
            <For each={[["region", "Regions"], ["city", "Cities"]] as const}>{([kind, title]) => (
              <Show when={d().children.some((c: any) => c.kind === kind)}>
                <Section title={title}>
                  <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid={`children-${kind}`}>
                    <For each={d().children.filter((c: any) => c.kind === kind)}>{(c: any) => (
                      <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center justify-between gap-2 rounded-xl border bg-paper px-3.5 py-2.5 text-sm hover:border-action/40">
                        <span class="min-w-0"><span class="font-medium">{c.name}</span> <span class="text-xs text-muted">{c.type ?? ""}</span></span>
                        <span class="shrink-0 text-xs tabular-nums text-muted">{c.population ? compact(c.population) : ""}</span></Link></li>)}</For>
                  </ul>
                </Section>
              </Show>)}</For>
          </Show>

          <Section title="Explore further" note="Where to find more about this place">
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="reference-cards">
              <For each={d().links}>{(l: any) => (
                <li><a href={l.url} target="_blank" rel="noopener" class="flex h-full flex-col rounded-3xl border bg-paper p-4 transition hover:border-action/40">
                  <span class="flex items-center justify-between font-medium">{l.name}<ArrowUpRight class="h-4 w-4 text-muted" /></span>
                  <span class="mt-1 text-xs text-muted">{l.what}</span>
                  <span class="mt-auto pt-2 text-[11px] text-muted">{l.checked_at ? (l.status && l.status < 400 ? `Link checked ${when(l.checked_at)}` : l.status === null ? "Link not probed (sign-in site)" : `Link may be broken (checked ${when(l.checked_at)})`) : l.verified ? "Link built from its identifier" : "Search link"}</span>
                </a></li>)}</For>
            </ul>
          </Section>

          <Section title="Help improve this page" id="data-health">
            <div class="space-y-3 rounded-3xl border bg-paper p-4 text-sm">
              <Show when={missing().length} fallback={<p class="text-muted">Every core fact has a source.</p>}>
                <p><Info class="mr-1 inline h-4 w-4 text-warning" />Missing: {missing().map((k) => LABELS[k] ?? k).join(", ")}. Most facts come from Wikidata: add a sourced statement there and it appears here at the next refresh.
                  <Show when={d().ids.wikidata ?? d().place.id}><a href={`https://www.wikidata.org/wiki/${d().ids.wikidata ?? d().place.id}`} target="_blank" rel="noopener" class="ml-1 text-sky-ink hover:underline">Edit on Wikidata ↗</a></Show>
                  <Show when={d().ids.osm_relation}><a href={`https://www.openstreetmap.org/relation/${d().ids.osm_relation}`} target="_blank" rel="noopener" class="ml-2 text-sky-ink hover:underline">See on OpenStreetMap ↗</a></Show></p>
              </Show>
              <Show when={ses.data?.user} fallback={<p class="text-muted"><Link to="/authentication/signup" class="text-sky-ink hover:underline">Create a free account</Link> to add what you know: a local tip, the best time to visit, what it's known for.</p>}>
                <Suggest placeId={d().place.id} pending={d().pending} criteria={(d().research?.groups ?? []).flatMap((g: any) => g.items.filter((i: any) => i.value == null || i.status === "found" || i.overdue))} />
              </Show>
              <Show when={ses.data?.user?.is_owner}><DeepDiscover placeId={d().place.id} /></Show>
              <p class="text-xs text-muted">Link your OpenStreetMap or Wikidata account from your Account page to become a Contributor. <Link to="/open/impact" class="text-sky-ink hover:underline">See our impact →</Link></p>
            </div>
          </Section>

          <footer class="border-t pt-4 text-xs text-muted" data-testid="place-sources">
            <div class="flex items-center gap-1 font-medium text-ink"><BookOpen class="h-3.5 w-3.5" />Sources</div>
            <ul class="mt-1 space-y-0.5"><For each={d().sources}>{(s: any) => <li><a href={s.url} target="_blank" rel="noopener" class="hover:text-sky-ink">{s.attribution}</a></li>}</For>
              <Show when={d().local?.shape}><li><a href={d().local.shape.licence_url ?? "#"} target="_blank" rel="noopener" class="hover:text-sky-ink">{d().local.shape.attribution} (the outline)</a></li></Show></ul>
            <p class="mt-2">Each fact shows its own source, date and licence. <Link to="/legal" class="text-sky-ink hover:underline">How we source data</Link>.</p>
          </footer>
        </article>
      )}
    </Show>
  );
}

function Suggest(p: { placeId: string; pending: number; criteria: { id: string; label: string; unit: string }[] }) {
  const [property, setProperty] = createSignal("local_tip"), [value, setValue] = createSignal(""), [url, setUrl] = createSignal("");
  const researched = () => p.criteria.find((c) => c.id === property());
  const [msg, setMsg] = createSignal(""), [err, setErr] = createSignal("");
  const send = async (e: Event) => {
    e.preventDefault(); setErr(""); setMsg("");
    const r = await fetch(`/api/v1/places/${p.placeId}/suggest`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ property: property(), value: value(), source_url: url() || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setMsg(j.note); setValue(""); setUrl(""); } else setErr(j.detail ?? j.message ?? "Couldn't send that.");
  };
  return (
    <form onSubmit={send} class="space-y-2" data-testid="suggest">
      <div class="font-medium">Add what you know</div>
      <div class="flex flex-wrap gap-2">
        <select aria-label="What kind of fact" class="rounded-xl border bg-paper px-3 py-2" value={property()} onChange={(e) => setProperty(e.currentTarget.value)}>
          <optgroup label="What visitors should know"><For each={COMMUNITY}>{(k) => <option value={k}>{LABELS[k]}</option>}</For></optgroup>
          <Show when={p.criteria.length}><optgroup label="A researched fact (needs its source)"><For each={p.criteria}>{(c) => <option value={c.id}>{c.label}</option>}</For></optgroup></Show></select>
        <input aria-label="Your fact" required minlength={1} maxlength={500} placeholder={researched() ? `The value, in ${researched()!.unit}` : "What should visitors know?"} class="min-w-60 flex-1 rounded-xl border bg-paper px-3 py-2" value={value()} onInput={(e) => setValue(e.currentTarget.value)} />
        <input aria-label={researched() ? "Source link" : "Source link (optional)"} type="url" required={Boolean(researched())} placeholder={researched() ? "https:// the page that shows it" : "https:// source (optional)"} class="min-w-48 rounded-xl border bg-paper px-3 py-2" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} />
        <button type="submit" class="rounded-xl bg-action px-4 py-2 font-semibold text-on-action">Suggest</button>
      </div>
      <Show when={msg()}><p role="status" class="text-sea-ink">{msg()}</p></Show>
      <Show when={err()}><p role="alert" class="text-danger">{err()}</p></Show>
      <Show when={p.pending}><p class="text-xs text-muted">{p.pending} suggestion{p.pending === 1 ? "" : "s"} waiting for review.</p></Show>
    </form>
  );
}

/** @public loaded by name from the router */
export function WorldIndex() {
  const q = useQuery(() => ({ queryKey: ["world"], queryFn: () => get("/api/v1/public/places/world") }));
  const g = useQuery(() => ({ queryKey: ["world-global"], queryFn: () => get("/api/v1/public/places/global") }));
  const [filter, setFilter] = createSignal("");
  const groups = createMemo(() => {
    const m = new Map<string, any[]>();
    for (const c of (q.data?.countries ?? []).filter((c: any) => c.name.toLowerCase().includes(filter().toLowerCase()))) (m.get(c.continent ?? "Elsewhere") ?? m.set(c.continent ?? "Elsewhere", []).get(c.continent ?? "Elsewhere")!).push(c);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  });
  return (
    <div class="space-y-8" data-testid="world-index">
      <header class="space-y-3">
        <div class="text-xs font-semibold text-sky-ink"><Globe2 class="mr-1 inline h-3.5 w-3.5" />The place reference</div>
        <h1 class="text-4xl font-semibold tracking-tight md:text-5xl">Every country, region and city</h1>
        <p class="text-muted">Facts from open data, each with its source, date and licence, plus where to find more, and what our community knows.</p>
        <Show when={q.data?.counts}>{(c) => <p class="text-sm text-muted">{n(c().countries)} countries · {n(c().regions)} regions · {n(c().cities)} cities · {compact(c().claims)} sourced facts</p>}</Show>
        <div class="flex flex-wrap gap-2 text-sm">
          <Link to="/places/lists" class="rounded-full border px-3 py-1.5 hover:border-action/40"><Trophy class="mr-1 inline h-3.5 w-3.5 text-warning" />Best-of lists</Link>
          <Link to="/places/streets" class="rounded-full border px-3 py-1.5 hover:border-action/40"><Sparkles class="mr-1 inline h-3.5 w-3.5 text-sky-ink" />Famous streets</Link>
          <Link to="/weekend" class="rounded-full border px-3 py-1.5 hover:border-action/40"><Users class="mr-1 inline h-3.5 w-3.5 text-sky-ink" />This weekend, for you</Link>
        </div>
      </header>
      <Show when={g.data}>{(w) => (
        <section class="space-y-6" data-testid="global-view">
          <Show when={w().counts}><p class="text-sm text-muted">{n(w().counts.neighbourhoods)} neighbourhoods · {n(w().counts.streets)} famous streets and squares · {n(w().counts.places)} places worth knowing</p></Show>
          <div class="space-y-2"><h2 class="text-lg font-semibold">Continents</h2>
            <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <For each={w().continents.filter((c: any) => c.countries)}>{(c: any) => (
                <li><Link to="/places/world/$continent" params={{ continent: c.slug }} class="block rounded-3xl border bg-paper p-4 hover:border-action/40">
                  <div class="font-semibold">{c.name}</div>
                  <div class="mt-1 text-xs text-muted">{n(c.countries)} countries{c.population ? ` · ${compact(c.population)} people` : ""}{c.explorers ? ` · ${n(c.explorers)} explorers` : ""}</div>
                </Link></li>)}</For>
            </ul></div>
          <Show when={w().leaders.length}>
            <div class="space-y-2"><h2 class="text-lg font-semibold">Leaders</h2><p class="text-xs text-muted">Compared only where at least five countries have data, from the facts on each page</p>
              <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="world-leaders">
                <For each={w().leaders}>{(l: any) => (
                  <li class="rounded-3xl border bg-paper p-4"><div class="text-xs font-medium capitalize text-muted">The {l.what}</div>
                    <ol class="mt-1 space-y-0.5 text-sm"><For each={l.top}>{(t: any) => <li><span class="mr-1 tabular-nums text-muted">{t.rank}.</span><Link to="/place/$slug" params={{ slug: t.slug }} class="hover:text-sky-ink">{t.name}</Link></li>}</For></ol></li>)}</For>
              </ul></div>
          </Show>
        </section>)}
      </Show>
      <input aria-label="Find a country" placeholder="Find a country" class="w-full max-w-sm rounded-xl border bg-paper px-3.5 py-2.5 text-sm" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} />
      <Show when={q.data} fallback={<p class="text-muted">Loading…</p>}>
        <Show when={q.data.countries.length} fallback={<p class="text-muted">The reference is being built from open data. Check back shortly.</p>}>
          <div class="space-y-8" data-testid="world-countries"><For each={groups()}>{([cont, cs]) => (
            <section class="space-y-2"><h2 class="text-lg font-semibold">{cont}</h2>
              <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <For each={cs}>{(c: any) => (
                  <li><Link to="/place/$slug" params={{ slug: c.slug }} class="flex items-center gap-3 rounded-xl border bg-paper px-3.5 py-2.5 text-sm hover:border-action/40">
                    <Flag cc={c.cc} /><span class="flex-1 font-medium">{c.name}</span>
                    <span class="text-xs tabular-nums text-muted">{c.population ? compact(c.population) : ""}</span></Link></li>)}</For>
              </ul>
            </section>)}</For></div>
        </Show>
      </Show>
      <p class="text-xs text-muted"><Link2 class="mr-1 inline h-3 w-3" />Built from Wikidata, the World Bank and the CIA World Factbook (final edition). <Link to="/legal" class="text-sky-ink hover:underline">Sources and licences</Link>.</p>
    </div>
  );
}

/** Your own photos taken here, for signed-in members (never shown to anyone else). Loaded into a signal on purpose. */
function YourPhotos(p: { lat: number; lng: number; radius: number }) {
  const [pics, setPics] = createSignal<any[]>([]);
  createEffect(() => [p.lat, p.lng, p.radius] as const, ([lat, lng, radius]) => {
    get("/api/v1/photo-libraries/near", { lat, lng, radius }).then((r) => setPics(r.photos)).catch(() => setPics([]));
  });
  return (
    <Show when={pics().length}>
      <Section title="Your photos here" note="Only you see these" id="your-photos">
        <div class="grid grid-cols-4 gap-1 md:grid-cols-8" data-testid="your-photos"><For each={pics()}>{(x: any) =>
          <a href={x.open_url ?? undefined} target="_blank" rel="noopener" class="block aspect-square overflow-hidden rounded-lg bg-surface">
            {x.thumb ? <img src={x.thumb} alt="Your photo" loading="lazy" class="h-full w-full object-cover" />
              : <span class="flex h-full items-center justify-center text-[10px] text-muted">{new Date(x.taken_at * 1000).toISOString().slice(0, 10)}</span>}</a>}</For></div>
      </Section>
    </Show>
  );
}
