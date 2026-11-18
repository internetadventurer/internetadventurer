/**
 * Designations on a place page (docs/specs/world.md): what the place itself is (a World Heritage site with its category
 * and criteria, a park in its system, a trail with its length and ends) with links to UNESCO, Protected Planet and
 * OpenStreetMap, and the heritage, parks and trails in or around it.
 */
import { Link } from "@tanstack/solid-router";
import { useQuery } from "@tanstack/solid-query";
import { For, Show } from "solid-js";
import { AlertTriangle, Footprints, Landmark, Trees } from "@lucide/solid";
import { get } from "~/lib/api";
import { n } from "~/lib/utils";

const HERITAGE: Record<string, string> = { unesco: "UNESCO World Heritage", tentative: "On UNESCO's Tentative List", biosphere: "UNESCO Biosphere Reserve", geopark: "UNESCO Global Geopark" };
const what = (d: any) => d.kind === "unesco" ? `${HERITAGE.unesco}${d.category ? ` (${d.category})` : ""}` : d.kind === "park" ? d.system ?? "Park"
  : d.kind === "trail" ? (d.category ? d.category.charAt(0).toUpperCase() + d.category.slice(1) : "Route") : HERITAGE[d.kind] ?? d.kind;
const Out = (p: { href?: string | null; children: any }) => <Show when={p.href}><a href={p.href!} target="_blank" rel="noopener" class="text-primary hover:underline">{p.children} ↗</a></Show>;

export function PlaceWorld(props: { slug: string; kind: string }) {
  const q = useQuery(() => ({ queryKey: ["place-world", props.slug], queryFn: () => get(`/api/v1/public/world/place/${props.slug}`) }));
  const groups = () => q.data ? ([["heritage", "World Heritage and UNESCO", Landmark, "/places/heritage"], ["parks", "Parks and protected areas", Trees, "/places/parks"],
    ["trails", "Trails and scenic routes", Footprints, "/places/trails"]] as const).filter(([k]) => q.data.nearby[k].total) : [];
  const around = () => (q.data?.radius_km ? `Within ${q.data.radius_km} km` : "In the country");
  return (
    <Show when={q.data}>
      <Show when={q.data.designations.length}>
        <section class="space-y-3" data-testid="place-designations">
          <h2 class="text-lg font-semibold tracking-tight">Designations</h2>
          <ul class="grid gap-2 sm:grid-cols-2">
            <For each={q.data.designations}>{(d: any) => (
              <li class="space-y-1 rounded-2xl border bg-card p-4 text-sm">
                <div class="font-medium">{d.danger ? <AlertTriangle class="mr-1 inline h-4 w-4 text-warn" /> : null}{what(d)}</div>
                <div class="text-xs text-muted-foreground">{[d.year ? `Since ${d.year}` : null, d.criteria?.length ? `Criteria ${d.criteria.join(", ")}` : null, d.parts ? `${d.parts} parts` : null,
                  d.danger ? "On the List of World Heritage in Danger" : null, d.iucn ? `IUCN ${d.iucn}` : null,
                  d.length_km ? `${n(d.length_km)} km (${d.length_source ?? "Wikidata"})` : null, d.ccs?.length > 1 ? `Crosses ${d.ccs.join(", ")}` : null].filter(Boolean).join(" · ")}</div>
                <div class="flex flex-wrap gap-3 text-xs">
                  <Show when={d.kind === "park" && d.system_key}><Link to="/places/parks/system/$system" params={{ system: d.system_key }} class="text-primary hover:underline">Every park in the system</Link></Show>
                  <Show when={d.kind === "trail"}><Link to="/places/trails" search={{ type: undefined } as any} class="text-primary hover:underline">More routes</Link></Show>
                  <Show when={["unesco", "tentative", "biosphere", "geopark"].includes(d.kind)}><Link to="/places/heritage/$category" params={{ category: d.kind === "unesco" ? d.category ?? "cultural" : d.kind }} class="text-primary hover:underline">The whole list</Link></Show>
                  <Out href={d.unesco}>UNESCO</Out><Out href={d.protected_planet}>Protected Planet</Out><Out href={d.osm}>The route on OpenStreetMap</Out><Out href={d.waymarked}>Waymarked Trails</Out>
                </div>
              </li>)}</For>
          </ul>
        </section>
      </Show>
      <For each={groups()}>{([k, title, Icon, to]) => (
        <section class="space-y-3" data-testid={`nearby-${k}`}>
          <div class="flex flex-wrap items-baseline gap-2"><h2 class="text-lg font-semibold tracking-tight"><Icon class="mr-1 inline h-4 w-4 text-primary" />{title}</h2>
            <span class="text-xs text-muted-foreground">{around()} · {n(q.data.nearby[k].total)}</span></div>
          <ul class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <For each={q.data.nearby[k].places}>{(x: any) => (
              <li><Link to="/place/$slug" params={{ slug: x.slug }} class="flex items-center justify-between gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm hover:border-primary/40">
                <span class="min-w-0"><span class="font-medium">{x.name}</span> <span class="text-xs text-muted-foreground">{what(x)}{x.km != null ? ` · ${x.km} km` : ""}</span></span></Link></li>)}</For>
          </ul>
          <Show when={props.kind === "country" && k === "parks"} fallback={<Link to={to} class="text-sm text-primary hover:underline">See them all →</Link>}>
            <Link to="/places/parks/country/$cc" params={{ cc: q.data.place.cc }} class="text-sm text-primary hover:underline">Every park system here →</Link></Show>
        </section>)}</For>
    </Show>
  );
}
