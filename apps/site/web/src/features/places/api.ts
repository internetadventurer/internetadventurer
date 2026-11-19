/** Your places: finding one, the providers you can search further, and adding or correcting one. */
import { del, get, patch, post } from "~/lib/api";

export type Source = "here" | "reference" | "fsq_os" | "foursquare" | "osm" | "google";
export type Candidate = {
  source: Source; ref: string | null; name: string; lat: number | null; lng: number | null; address?: string | null;
  city?: string | null; postal_code?: string | null; cc?: string | null; category?: string | null; category_id?: string | null;
  url?: string | null; km?: number | null;
};
type Yours = { id: string; name: string; city: string | null; cc: string | null; lat: number; lng: number; category: string | null; km: number | null; visits: number };
export type Found = { yours: Yours[]; open: Candidate[]; reference: Candidate[]; city: { name: string; cc: string } | null; open_status: string };
export type Draft = Omit<Candidate, "km">;
export type Where = { lat: number; lng: number } | null;

const at = (w: Where) => (w ? { lat: w.lat, lng: w.lng } : {});
export const places = {
  find: (w: Where, q: string) => get<Found>("/api/v1/checkin/places", { ...at(w), q }),
  osm: (w: Where, q: string) => get<{ places: Candidate[]; credit: string; blocked?: string }>("/api/v1/checkin/places/osm", { ...at(w), q }),
  paid: (provider: "foursquare" | "google", w: Where, q: string) =>
    get<{ places: Candidate[]; blocked?: string; credit?: string }>("/api/v1/checkin/places/paid", { ...at(w), q, provider }),
  open: (id: string) => get<{ place: Candidate }>(`/api/v1/checkin/places/open/${encodeURIComponent(id)}`),
  reverse: (lat: number, lng: number) => get<{ place: Partial<Draft> | null; credit?: string }>("/api/v1/checkin/places/reverse", { lat, lng }),
  categories: () => get<{ source: string; categories: { id: string; name: string; path: string | null }[] }>("/api/v1/my-places/categories"),
  create: (d: Draft) => post<{ id: string; existing: boolean }>("/api/v1/my-places", d),
  get: (id: string) => get(`/api/v1/my-places/${encodeURIComponent(id)}`),
  edit: (id: string, d: Partial<Draft>) => patch(`/api/v1/my-places/${encodeURIComponent(id)}`, d),
  reset: (id: string) => del(`/api/v1/my-places/${encodeURIComponent(id)}/edits`),
  remove: (id: string) => del(`/api/v1/my-places/${encodeURIComponent(id)}`),
};

/** Where a draft came from, said plainly, with what that provider lets us keep. */
export const FROM: Record<Source, string> = {
  here: "A new place, where you are.",
  reference: "A notable place from the place reference.",
  fsq_os: "From Foursquare's open places (Apache 2.0): its details are kept with the Foursquare id.",
  foursquare: "From Foursquare: its details are kept with the Foursquare id.",
  osm: "From OpenStreetMap (© OpenStreetMap contributors, ODbL): its details are kept, credited.",
  google: "From Google: only Google's id for it is kept. Check the name, and put the pin where it is.",
};

/** A draft from a search result: Google gives only its name (their terms), the location is yours to place. */
export function draftFrom(c: Candidate, here: Where): Draft {
  if (c.source === "google") return { source: "google", ref: c.ref, name: c.name, lat: here?.lat ?? null, lng: here?.lng ?? null };
  const { km: _km, ...d } = c;
  return d;
}
