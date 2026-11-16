/** A small "open in Google Maps" link for a place: Foursquare venues go through the app (exact Google place when it
 * can be resolved); anything else searches Google Maps by name near its coordinates. */
import { Show } from "solid-js";
import { Earth, MapPin } from "@lucide/solid";

const gmapsHref = (p: { id?: string | null; name?: string; lat?: number | null; lng?: number | null }, pub = false) =>
  p.id ? `/api/v1/${pub ? "public/" : ""}gmaps/${p.id}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name ?? ""}${p.lat != null && p.lng != null ? ` ${p.lat},${p.lng}` : ""}`.trim())}`;

export function GmapsLink(props: { id?: string | null; name?: string; lat?: number | null; lng?: number | null; public?: boolean; class?: string }) {
  return (
    <span class={`inline-flex shrink-0 items-center gap-1 ${props.class ?? ""}`}>
      <a href={gmapsHref(props, props.public)} target="_blank" rel="noopener" title="Open in Google Maps" aria-label={`${props.name ?? "Place"} in Google Maps`}
        onClick={(e) => e.stopPropagation()} class="text-muted-foreground hover:text-[#1A73E8]"><MapPin class="h-3.5 w-3.5" /></a>
      <Show when={props.lat != null && props.lng != null}>
        <a href={`https://earth.google.com/web/search/${encodeURIComponent(props.name ?? "")}/@${props.lat},${props.lng},0a,1500d,35y,0h,45t,0r`}
          target="_blank" rel="noopener" title="See it in Google Earth" aria-label={`${props.name ?? "Place"} in Google Earth`}
          onClick={(e) => e.stopPropagation()} class="text-muted-foreground hover:text-[#1A73E8]"><Earth class="h-3.5 w-3.5" /></a>
      </Show>
    </span>
  );
}

/** The "Place" cell of a ranked-places table (Best of, Leaderboard): map links, the name linked to Foursquare, its kind. */
export const placeNameCell = (c: any) => (
  <div><GmapsLink id={c.row.original.fsq_id} name={c.row.original.Name} lat={c.row.original.Latitude} lng={c.row.original.Longitude} class="mr-1 align-[-2px]" />
    <a href={c.row.original.Foursquare} target="_blank" rel="noopener" class="font-medium hover:text-primary">{c.getValue()}</a>
    <div class="text-xs text-muted-foreground">{c.row.original.Category} · {c.row.original.Group}</div></div>);
