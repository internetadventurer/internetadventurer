/**
 * Internet Adventurer API client (TypeScript; any runtime with fetch: Node 18+, Deno, Bun, browsers, workers).
 *
 *   import { InternetAdventurer } from "./internetadventurer";
 *   const ia = new InternetAdventurer({ key: process.env.IA_KEY });   // or {} for open data only
 *   for await (const place of ia.places({ cc: "PT" })) console.log(place.name, place.visits);
 *   await ia.checkIn({ venue_id: "…", note: "Back again" });
 *
 * Reference: https://internetadventurer.com/platform/documentation/reference
 */
export type Place = { id: string; name: string | null; category: string | null; city: string | null; region: string | null; country: string | null; cc: string | null;
  lat?: number | null; lng?: number | null; address?: string | null; visits?: number; first_visit?: string | null; last_visit?: string | null };
export type Checkin = { id: string; at: number; at_iso: string; utc_offset_minutes: number; note: string | null; with: string[]; source: "internetadventurer" | "foursquare"; place: Place };
export type Trip = { id: string; name: string; start: string; end: string; days: number; countries: string[]; cities?: string[] };
export type PlaceFilters = { cc?: string; category?: string; q?: string; since?: string };
export type CheckInInput = { venue_id?: string; place_id?: string; name?: string; lat?: number; lng?: number; note?: string; circles?: string[]; utc_offset_minutes?: number };

export class ApiError extends Error {
  constructor(readonly status: number, readonly detail: string) { super(`${status}: ${detail}`); this.name = "ApiError"; }
}

export class InternetAdventurer {
  readonly #key?: string; readonly #base: string; readonly #fetch: typeof fetch; readonly #retries: number;
  constructor(o: { key?: string; baseUrl?: string; fetch?: typeof fetch; retries?: number } = {}) {
    this.#key = o.key; this.#base = (o.baseUrl ?? "https://internetadventurer.com/api/external/v1").replace(/\/$/, "");
    this.#fetch = o.fetch ?? globalThis.fetch.bind(globalThis); this.#retries = o.retries ?? 2;
  }

  async #request<T>(method: "GET" | "POST" | "DELETE", path: string, query?: Record<string, unknown>, body?: unknown): Promise<T> {
    const url = new URL(this.#base + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v != null) url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      const r = await this.#fetch(url, { method, headers: { ...(this.#key ? { authorization: `Bearer ${this.#key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined });
      // only reads are retried: a check-in that timed out may still have been made
      if (r.status >= 500 && method === "GET" && attempt < this.#retries) { await new Promise((ok) => setTimeout(ok, 500 * 2 ** attempt)); continue; }
      const data: any = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiError(r.status, data?.detail ?? r.statusText);
      return data as T;
    }
  }

  // ---- open data (no credential needed)
  search(q: string, kind = "city") { return this.#request<{ places: any[] }>("GET", "/open/search", { q, kind }).then((r) => r.places); }
  openPlace(slug: string) { return this.#request<any>("GET", `/open/places/${encodeURIComponent(slug)}`); }
  journeys(o: { cc?: string; limit?: number } = {}) { return this.#request<{ journeys: any[] }>("GET", "/open/journeys", o).then((r) => r.journeys); }

  // ---- your account
  me() { return this.#request<{ handle: string | null; name: string; app: string | null; scopes: string[]; precision: "exact" | "city" }>("GET", "/me"); }

  /** Every place the credential may read, following pages for you. */
  async *places(filters: PlaceFilters = {}): AsyncGenerator<Place> {
    let cursor: string | null = null;
    do {
      const page: { places: Place[]; next_cursor: string | null } = await this.#request("GET", "/places", { ...filters, limit: 500, cursor });
      yield* page.places; cursor = page.next_cursor;
    } while (cursor);
  }
  placesGeoJson(filters: PlaceFilters = {}) { return this.#request<any>("GET", "/places.geojson", filters); }

  /** Your check-ins, newest first. Pass `after` (Unix time) to fetch only what's new. */
  async *checkins(o: { after?: number; cc?: string } = {}): AsyncGenerator<Checkin> {
    let before: number | null = null;
    do {
      const page: { checkins: Checkin[]; next_before: number | null } = await this.#request("GET", "/checkins", { ...o, limit: 500, before });
      yield* page.checkins; before = page.next_before;
    } while (before);
  }
  placesNearby(o: { lat?: number; lng?: number; q?: string }) { return this.#request<{ yours: any[]; reference: any[]; city: any }>("GET", "/checkins/places", o); }
  checkIn(input: CheckInInput) { return this.#request<{ id: string; place: Place; shared_with: number }>("POST", "/checkins", undefined, input); }
  deleteCheckin(id: string) { return this.#request<{ ok: true }>("DELETE", `/checkins/${encodeURIComponent(id)}`); }
  lists() { return this.#request<{ lists: any[] }>("GET", "/lists").then((r) => r.lists); }
  list(id: string) { return this.#request<{ list: any; places: (Place & { note: string | null })[] }>("GET", `/lists/${encodeURIComponent(id)}`); }
  trips() { return this.#request<{ trips: Trip[] }>("GET", "/trips").then((r) => r.trips); }
  stats() { return this.#request<{ stats: Record<string, number> }>("GET", "/stats").then((r) => r.stats); }
}
