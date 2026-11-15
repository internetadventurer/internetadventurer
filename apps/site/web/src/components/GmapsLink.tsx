/** A small "open in Google Maps" link for a place: Foursquare venues go through the app (exact Google place when it
 * can be resolved); anything else searches Google Maps by name near its coordinates. */
import { MapPin } from "@lucide/solid";

const gmapsHref = (p: { id?: string | null; name?: string; lat?: number | null; lng?: number | null }, pub = false) =>
  p.id ? `/api/v1/${pub ? "public/" : ""}gmaps/${p.id}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name ?? ""}${p.lat != null && p.lng != null ? ` ${p.lat},${p.lng}` : ""}`.trim())}`;

export function GmapsLink(props: { id?: string | null; name?: string; lat?: number | null; lng?: number | null; public?: boolean; class?: string }) {
  return (
    <a href={gmapsHref(props, props.public)} target="_blank" rel="noopener" title="Open in Google Maps" aria-label={`${props.name ?? "Place"} in Google Maps`}
      onClick={(e) => e.stopPropagation()} class={`inline-flex shrink-0 items-center text-muted-foreground hover:text-[#1A73E8] ${props.class ?? ""}`}>
      <MapPin class="h-3.5 w-3.5" /></a>
  );
}
