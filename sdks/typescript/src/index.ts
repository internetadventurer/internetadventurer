// Internet Adventurer API client for TypeScript, Node.js 20+, Deno, Bun and browsers. Generated from the OpenAPI document by scripts/sdks.ts; do not edit.
//
//   import { InternetAdventurer } from "./internetadventurer";
//   const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });
//   for await (const k of ia.listCheckinsAll({ q: "coffee" })) console.log(k.place?.name);
//
// Reference: https://internetadventurer.com/platform/documentation/reference
export const VERSION = "2.0.0";
export const BASE_URL = "https://internetadventurer.com/api/external/v1";

export type Options = { token?: string; baseUrl?: string; maxRetries?: number; timeoutMs?: number; fetch?: typeof fetch };

/** The API said no: an RFC 9457 problem. */
export class ApiError extends Error {
  status: number; title?: string; detail?: string; hint?: string; requestId?: string; body: unknown;
  constructor(status: number, body: any, requestId?: string | null) {
    super(`${status}: ${body?.detail ?? body?.title ?? "request failed"}`);
    this.name = "ApiError"; this.status = status; this.body = body;
    this.title = body?.title; this.detail = body?.detail; this.hint = body?.hint; this.requestId = body?.request_id ?? requestId ?? undefined;
  }
}

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const retryable = (s: number) => s === 429 || s >= 500;

export class InternetAdventurer {
  private token?: string; private baseUrl: string; private maxRetries: number; private timeoutMs: number; private fetch: typeof fetch;
  constructor(o: Options = {}) {
    this.token = o.token; this.baseUrl = (o.baseUrl ?? BASE_URL).replace(/\/$/, ""); this.maxRetries = o.maxRetries ?? 2;
    this.timeoutMs = o.timeoutMs ?? 30_000; this.fetch = o.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** One request. Retries 429 and 5xx with backoff (honouring Retry-After); a POST carries an Idempotency-Key, so a
   * retried write acts once. PATCH is retried only on 429. */
  async request(method: string, path: string, query?: Record<string, unknown>, body?: unknown, raw = false): Promise<any> {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { accept: "application/json", "user-agent": `internetadventurer-typescript/${VERSION}` };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (method === "POST") headers["idempotency-key"] = crypto.randomUUID();
    for (let attempt = 0; ; attempt++) {
      const r = await this.fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) });
      if (r.ok) return raw ? r : r.status === 204 ? null : r.json();
      const again = attempt < this.maxRetries && (retryable(r.status) && (method !== "PATCH" || r.status === 429));
      if (!again) throw new ApiError(r.status, await r.json().catch(() => ({ detail: r.statusText })), r.headers.get("x-request-id"));
      const wait = Number(r.headers.get("retry-after"));
      await sleep(Number.isFinite(wait) && wait > 0 ? Math.min(wait, 60) * 1000 : 500 * 2 ** attempt);
    }
  }

  /** Follows pages for a listing operation, yielding each item. */
  async *paginate(method: string, path: string, query: Record<string, unknown>, cursor: string, next: string, items: string): AsyncGenerator<any> {
    let q = { ...query };
    for (;;) {
      const page = await this.request(method, path, q);
      yield* page[items] ?? [];
      if (page[next] == null) return;
      q = { ...q, [cursor]: page[next] };
    }
  }

  /** Streams an NDJSON export, one parsed object at a time. */
  async *stream(path: string, query?: Record<string, unknown>): AsyncGenerator<any> {
    const r = await this.request("GET", path, query, undefined, true);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      buf += value ?? "";
      let i;
      while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield JSON.parse(line); }
      if (done) { if (buf.trim()) yield JSON.parse(buf); return; }
    }
  }

  /** Search the open place reference. No credential needed. GET /open/search */
  searchOpenPlaces(params: SearchOpenPlacesParams): Promise<SearchOpenPlacesResponse> { return this.request("GET", `/open/search`, { q: params.q, kind: params.kind }); }
  /** One place's page: facts with their sources. No credential needed. GET /open/places/{slug} */
  getOpenPlace(slug: string): Promise<GetOpenPlaceResponse> { return this.request("GET", `/open/places/${encodeURIComponent(slug)}`); }
  /** Published journeys. No credential needed. GET /open/journeys */
  listOpenJourneys(params?: ListOpenJourneysParams): Promise<ListOpenJourneysResponse> { return this.request("GET", `/open/journeys`, { cc: params?.cc, limit: params?.limit }); }
  /** What this credential may do. GET /me */
  getMe(): Promise<GetMeResponse> { return this.request("GET", `/me`); }
  /** Places you've checked in at. Scope: places. GET /places */
  listPlaces(params?: ListPlacesParams): Promise<ListPlacesResponse> { return this.request("GET", `/places`, { cc: params?.cc, category: params?.category, q: params?.q, since: params?.since, limit: params?.limit, cursor: params?.cursor, privacy: params?.privacy }); }
  /** Every item of listPlaces, following pages. */
  listPlacesAll(params?: ListPlacesParams): AsyncGenerator<NonNullable<ListPlacesResponse["places"]>[number]> { return this.paginate("GET", `/places`, { cc: params?.cc, category: params?.category, q: params?.q, since: params?.since, limit: params?.limit, cursor: params?.cursor, privacy: params?.privacy }, "cursor", "next_cursor", "places"); }
  /** The same places as GeoJSON points. Scope: places. GET /places.geojson */
  listPlacesGeoJson(params?: ListPlacesGeoJsonParams): Promise<ListPlacesGeoJsonResponse> { return this.request("GET", `/places.geojson`, { cc: params?.cc, category: params?.category, q: params?.q, since: params?.since, limit: params?.limit, cursor: params?.cursor }); }
  /** Every item of listPlacesGeoJson, following pages. */
  listPlacesGeoJsonAll(params?: ListPlacesGeoJsonParams): AsyncGenerator<NonNullable<ListPlacesGeoJsonResponse["features"]>[number]> { return this.paginate("GET", `/places.geojson`, { cc: params?.cc, category: params?.category, q: params?.q, since: params?.since, limit: params?.limit, cursor: params?.cursor }, "cursor", "next_cursor", "features"); }
  /** Your check-in history, newest first. Scope: checkins. GET /checkins */
  listCheckins(params?: ListCheckinsParams): Promise<ListCheckinsResponse> { return this.request("GET", `/checkins`, { limit: params?.limit, privacy: params?.privacy, before: params?.before, after: params?.after, cc: params?.cc, q: params?.q, city: params?.city, category: params?.category, from: params?.from, to: params?.to, near: params?.near, radius_km: params?.radius_km, source: params?.source, with: params?.with }); }
  /** Every item of listCheckins, following pages. */
  listCheckinsAll(params?: ListCheckinsParams): AsyncGenerator<NonNullable<ListCheckinsResponse["checkins"]>[number]> { return this.paginate("GET", `/checkins`, { limit: params?.limit, privacy: params?.privacy, before: params?.before, after: params?.after, cc: params?.cc, q: params?.q, city: params?.city, category: params?.category, from: params?.from, to: params?.to, near: params?.near, radius_km: params?.radius_km, source: params?.source, with: params?.with }, "before", "next_before", "checkins"); }
  /** Check in. Scope: checkin. POST /checkins */
  checkIn(params?: CheckInParams): Promise<CheckInResponse> { return this.request("POST", `/checkins`, undefined, { venue_id: params?.venue_id, place_id: params?.place_id, name: params?.name, lat: params?.lat, lng: params?.lng, note: params?.note, circles: params?.circles, utc_offset_minutes: params?.utc_offset_minutes }); }
  /** Places near a point, to check in at. Scope: checkin. GET /checkins/places */
  findPlacesToCheckIn(params?: FindPlacesToCheckInParams): Promise<FindPlacesToCheckInResponse> { return this.request("GET", `/checkins/places`, { lat: params?.lat, lng: params?.lng, q: params?.q }); }
  /** Remove a check-in made here. Scope: checkin. DELETE /checkins/{id} */
  deleteCheckin(id: string): Promise<DeleteCheckinResponse> { return this.request("DELETE", `/checkins/${encodeURIComponent(id)}`); }
  /** One check-in. Scope: checkins. GET /checkins/{id} */
  getCheckin(id: string): Promise<GetCheckinResponse> { return this.request("GET", `/checkins/${encodeURIComponent(id)}`); }
  /** Edit a check-in made here. Scope: checkin. PATCH /checkins/{id} */
  updateCheckin(id: string, params?: UpdateCheckinParams): Promise<UpdateCheckinResponse> { return this.request("PATCH", `/checkins/${encodeURIComponent(id)}`, undefined, { note: params?.note, at: params?.at, utc_offset_minutes: params?.utc_offset_minutes, venue_id: params?.venue_id }); }
  /** Your lists and saved places. Scope: lists. GET /lists */
  listLists(): Promise<ListListsResponse> { return this.request("GET", `/lists`); }
  /** Create a list. Scope: lists.write. POST /lists */
  createList(params?: CreateListParams): Promise<CreateListResponse> { return this.request("POST", `/lists`, undefined, { name: params?.name, description: params?.description }); }
  /** One list's places. Scope: lists. GET /lists/{id} */
  getList(id: string): Promise<GetListResponse> { return this.request("GET", `/lists/${encodeURIComponent(id)}`); }
  /** Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id} */
  updateList(id: string, params?: UpdateListParams): Promise<UpdateListResponse> { return this.request("PATCH", `/lists/${encodeURIComponent(id)}`, undefined, { name: params?.name, description: params?.description }); }
  /** Delete a list made here. Scope: lists.write. DELETE /lists/{id} */
  deleteList(id: string): Promise<DeleteListResponse> { return this.request("DELETE", `/lists/${encodeURIComponent(id)}`); }
  /** Trips found in your history. Scope: trips. GET /trips */
  listTrips(): Promise<ListTripsResponse> { return this.request("GET", `/trips`); }
  /** Your GPS trail. Scope: location. GET /location/points */
  listTrail(params?: ListTrailParams): Promise<ListTrailResponse> { return this.request("GET", `/location/points`, { from: params?.from, to: params?.to, limit: params?.limit }); }
  /** Every item of listTrail, following pages. */
  listTrailAll(params?: ListTrailParams): AsyncGenerator<NonNullable<ListTrailResponse["points"]>[number]> { return this.paginate("GET", `/location/points`, { from: params?.from, to: params?.to, limit: params?.limit }, "from", "next_from", "points"); }
  /** Add points to your trail. Scope: location.write. POST /location/points */
  addTrail(params?: AddTrailParams): Promise<AddTrailResponse> { return this.request("POST", `/location/points`, undefined, { points: params?.points, source: params?.source }); }
  /** Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson */
  exportCheckins(): AsyncGenerator<ExportCheckinsResponse> { return this.stream(`/export/checkins.ndjson`); }
  /** Every place, as NDJSON. Scope: places. GET /export/places.ndjson */
  exportPlaces(): AsyncGenerator<ExportPlacesResponse> { return this.stream(`/export/places.ndjson`); }
  /** Your totals. Scope: stats. GET /stats */
  getStats(params?: GetStatsParams): Promise<GetStatsResponse> { return this.request("GET", `/stats`, { privacy: params?.privacy }); }
  /** Your haunts: most common places and when you go. Scope: stats. GET /haunts */
  getHaunts(params?: GetHauntsParams): Promise<GetHauntsResponse> { return this.request("GET", `/haunts`, { privacy: params?.privacy, days: params?.days, limit: params?.limit }); }
  /** The map around a box: your layers and the community's. Scope: places. GET /map */
  getMap(params: GetMapParams): Promise<GetMapResponse> { return this.request("GET", `/map`, { bbox: params.bbox, layers: params.layers, privacy: params.privacy }); }
  /** The most popular places this week, month or year. Scope: stats. GET /popular */
  getPopular(params?: GetPopularParams): Promise<GetPopularResponse> { return this.request("GET", `/popular`, { period: params?.period, scope: params?.scope, limit: params?.limit, offset: params?.offset, privacy: params?.privacy }); }
  /** The social timeline. Scope: circles. GET /feed */
  getFeed(): Promise<GetFeedResponse> { return this.request("GET", `/feed`); }
  /** Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals */
  proposeCheckinChange(id: string, params?: ProposeCheckinChangeParams): Promise<ProposeCheckinChangeResponse> { return this.request("POST", `/checkins/${encodeURIComponent(id)}/proposals`, undefined, { changes: params?.changes, note: params?.note }); }
  /** One place. Scope: places. GET /places/{id} */
  getPlace(id: string): Promise<GetPlaceResponse> { return this.request("GET", `/places/${encodeURIComponent(id)}`); }
  /** Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals */
  proposePlaceChange(id: string, params?: ProposePlaceChangeParams): Promise<ProposePlaceChangeResponse> { return this.request("POST", `/places/${encodeURIComponent(id)}/proposals`, undefined, { changes: params?.changes, note: params?.note }); }
  /** Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals */
  listProposals(params?: ListProposalsParams): Promise<ListProposalsResponse> { return this.request("GET", `/proposals`, { state: params?.state }); }
  /** Add a place to a list. Scope: lists.write. POST /lists/{id}/places */
  addListPlace(id: string, params?: AddListPlaceParams): Promise<AddListPlaceResponse> { return this.request("POST", `/lists/${encodeURIComponent(id)}/places`, undefined, { place_id: params?.place_id, note: params?.note }); }
  /** Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id} */
  removeListPlace(id: string, place_id: string): Promise<RemoveListPlaceResponse> { return this.request("DELETE", `/lists/${encodeURIComponent(id)}/places/${encodeURIComponent(place_id)}`); }
  /** One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id} */
  getTrip(id: string): Promise<GetTripResponse> { return this.request("GET", `/trips/${encodeURIComponent(id)}`); }
  /** Rename a trip. Scope: trips.write. PATCH /trips/{id} */
  renameTrip(id: string, params?: RenameTripParams): Promise<RenameTripResponse> { return this.request("PATCH", `/trips/${encodeURIComponent(id)}`, undefined, { name: params?.name }); }
  /** Days per country, year by year. Scope: stats. GET /stats/countries */
  getCountryDays(): Promise<GetCountryDaysResponse> { return this.request("GET", `/stats/countries`); }
  /** Visits found in your location history, by month. Scope: location. GET /visits */
  listVisits(params?: ListVisitsParams): Promise<ListVisitsResponse> { return this.request("GET", `/visits`, { month: params?.month }); }
  /** Your circles and who is in each. Scope: circles. GET /circles */
  listCircles(): Promise<ListCirclesResponse> { return this.request("GET", `/circles`); }
  /** Your privacy zones. Scope: privacy. GET /privacy-zones */
  listPrivacyZones(): Promise<ListPrivacyZonesResponse> { return this.request("GET", `/privacy-zones`); }
  /** Add a privacy zone. Scope: privacy. POST /privacy-zones */
  addPrivacyZone(params?: AddPrivacyZoneParams): Promise<AddPrivacyZoneResponse> { return this.request("POST", `/privacy-zones`, undefined, { name: params?.name, lat: params?.lat, lng: params?.lng, radius_m: params?.radius_m }); }
  /** Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id} */
  deletePrivacyZone(id: string): Promise<DeletePrivacyZoneResponse> { return this.request("DELETE", `/privacy-zones/${encodeURIComponent(id)}`); }
  /** Your journeys and where each stands. Scope: journeys. GET /journeys */
  listMyJourneys(): Promise<ListMyJourneysResponse> { return this.request("GET", `/journeys`); }
}

// ---- parameter and response types, from the OpenAPI document and its examples
export type SearchOpenPlacesParams = {
  /** What to look for. */
  q: string;
  /** Comma-separated kinds: country, region, city, neighbourhood, street, place (default city). */
  kind?: string;
};
export type SearchOpenPlacesResponse = {
  places?: {
    id?: string;
    slug?: string;
    name?: string;
    kind?: string;
    cc?: string;
  }[];
};
export type GetOpenPlaceResponse = {
  place?: {
    id?: string;
    slug?: string;
    name?: string;
    kind?: string;
    cc?: string;
  };
  facts?: {
    population?: {
      value?: number;
      source?: string;
    };
  };
  chain?: unknown[];
  children?: unknown[];
};
export type ListOpenJourneysParams = {
  /** Journeys through this country. */
  cc?: string;
  /** Up to 50 (default 20). */
  limit?: number;
};
export type ListOpenJourneysResponse = {
  journeys?: {
    slug?: string;
    title?: string;
    countries?: string[];
  }[];
};
export type GetMeResponse = {
  handle?: string;
  name?: string;
  app?: string;
  scopes?: string[];
  precision?: string;
  limits?: {
    requests_per_hour?: number;
    page_size?: number;
  };
};
export type ListPlacesParams = {
  /** Two-letter country code. */
  cc?: string;
  /** Exact category name (case-insensitive). */
  category?: string;
  /** Name contains. */
  q?: string;
  /** Last visited on or after this day (YYYY-MM-DD). */
  since?: string;
  /** Page size, 1 to 500 (default 100). */
  limit?: number;
  /** The previous page's next_cursor. */
  cursor?: string;
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
};
export type ListPlacesResponse = {
  places?: {
    id?: string;
    name?: string;
    category?: string;
    city?: string;
    region?: string;
    country?: string;
    cc?: string;
    lat?: number;
    lng?: number;
    address?: string;
    visits?: number;
    first_visit?: string;
    last_visit?: string;
  }[];
  next_cursor?: unknown;
};
export type ListPlacesGeoJsonParams = {
  /** Two-letter country code. */
  cc?: string;
  /** Exact category name (case-insensitive). */
  category?: string;
  /** Name contains. */
  q?: string;
  /** Last visited on or after this day (YYYY-MM-DD). */
  since?: string;
  /** Page size, 1 to 500 (default 100). */
  limit?: number;
  /** The previous page's next_cursor. */
  cursor?: string;
};
export type ListPlacesGeoJsonResponse = {
  type?: string;
  next_cursor?: unknown;
  features?: {
    type?: string;
    id?: string;
    geometry?: {
      type?: string;
      coordinates?: number[];
    };
    properties?: {
      name?: string;
    };
  }[];
};
export type ListCheckinsParams = {
  /** Page size, 1 to 500 (default 100). */
  limit?: number;
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
  /** Only check-ins before this Unix time: the previous page's next_before. */
  before?: number;
  /** Only check-ins after this Unix time (for syncing what's new). */
  after?: number;
  /** Two-letter country code. */
  cc?: string;
  /** Search the note and the place's name. */
  q?: string;
  /** City name contains. */
  city?: string;
  /** Category contains, e.g. Café. */
  category?: string;
  /** First day, YYYY-MM-DD (inclusive). */
  from?: string;
  /** Last day, YYYY-MM-DD (inclusive). */
  to?: string;
  /** "lat,lng": only check-ins within radius_km of it (exact precision). */
  near?: string;
  /** With near: the distance, 0.05 to 500 km (default 5). */
  radius_km?: number;
  /** internetadventurer (made here) or foursquare. */
  source?: string;
  /** A companion's name. */
  with?: string;
};
export type ListCheckinsResponse = {
  checkins?: {
    id?: string;
    at?: number;
    at_iso?: string;
    utc_offset_minutes?: number;
    note?: string;
    with?: string[];
    source?: string;
    place?: {
      id?: string;
      name?: string;
      category?: string;
      city?: string;
      region?: string;
      country?: string;
      cc?: string;
      lat?: number;
      lng?: number;
      address?: string;
    };
  }[];
  next_before?: unknown;
};
export type CheckInParams = {
  /** One of your places. */
  venue_id?: string;
  /** An open place's id. */
  place_id?: string;
  /** A new place's name (with lat and lng). */
  name?: string;
  /** A new place's latitude. */
  lat?: number;
  /** A new place's longitude. */
  lng?: number;
  /** Up to 280 characters. */
  note?: string;
  /** Ids of your circles to share it with (default: nobody). */
  circles?: unknown[];
  /** Your local offset from UTC, in minutes. */
  utc_offset_minutes?: number;
};
export type CheckInResponse = {
  id?: string;
  place?: {
    id?: string;
    name?: string;
    city?: string;
    cc?: string;
  };
  shared_with?: number;
  with?: {
    pending?: number;
    added?: number;
  };
};
export type FindPlacesToCheckInParams = {
  /** Latitude. */
  lat?: number;
  /** Longitude. */
  lng?: number;
  /** Name contains. */
  q?: string;
};
export type FindPlacesToCheckInResponse = {
  yours?: {
    id?: string;
    name?: string;
    city?: string;
    cc?: string;
    km?: number;
  }[];
  reference?: unknown[];
  city?: {
    name?: string;
    cc?: string;
  };
};
export type DeleteCheckinResponse = {
  ok?: boolean;
};
export type GetCheckinResponse = {
  checkin?: {
    id?: string;
    at?: number;
    at_iso?: string;
    utc_offset_minutes?: number;
    note?: string;
    with?: unknown[];
    source?: string;
    editable?: boolean;
    place?: {
      id?: string;
      name?: string;
      category?: string;
      city?: string;
      region?: string;
      country?: string;
      cc?: string;
      lat?: number;
      lng?: number;
      address?: string;
    };
  };
};
export type UpdateCheckinParams = {
  /** Up to 280 characters. */
  note?: string;
  /** When: Unix seconds or ISO 8601. */
  at?: string;
  /** Your local offset from UTC. */
  utc_offset_minutes?: number;
  /** Move it to another of your places. */
  venue_id?: string;
};
export type UpdateCheckinResponse = {
  checkin?: {
    id?: string;
    at?: number;
    at_iso?: string;
    utc_offset_minutes?: number;
    note?: string;
    with?: unknown[];
    source?: string;
    editable?: boolean;
    place?: {
      id?: string;
      name?: string;
      category?: string;
      city?: string;
      region?: string;
      country?: string;
      cc?: string;
      lat?: number;
      lng?: number;
      address?: string;
    };
  };
};
export type ListListsResponse = {
  lists?: {
    id?: string;
    name?: string;
    description?: unknown;
    kind?: string;
    places?: number;
  }[];
};
export type CreateListParams = {
  /** Up to 100 characters. */
  name?: string;
  /** Up to 500 characters. */
  description?: string;
};
export type CreateListResponse = {
  list?: {
    id?: string;
    name?: string;
    description?: unknown;
    kind?: string;
    places?: number;
  };
};
export type GetListResponse = {
  list?: {
    id?: string;
    name?: string;
    description?: unknown;
    kind?: string;
  };
  places?: {
    id?: string;
    name?: string;
    category?: string;
    city?: string;
    region?: string;
    country?: string;
    cc?: string;
    lat?: number;
    lng?: number;
    address?: string;
    visits?: number;
    first_visit?: string;
    last_visit?: string;
    note?: string;
  }[];
};
export type UpdateListParams = {
  /** A new name. */
  name?: string;
  /** A new description. */
  description?: string;
};
export type UpdateListResponse = {
  list?: {
    id?: string;
    name?: string;
    description?: unknown;
    kind?: string;
    places?: number;
  };
};
export type DeleteListResponse = {
  ok?: boolean;
};
export type ListTripsResponse = {
  trips?: {
    id?: string;
    name?: string;
    start?: string;
    end?: string;
    days?: number;
    countries?: string[];
  }[];
};
export type ListTrailParams = {
  /** Start (Unix time; default a day ago). */
  from?: number;
  /** End (Unix time; default now). */
  to?: number;
  /** Up to 5,000 (default 1,000). */
  limit?: number;
};
export type ListTrailResponse = {
  points?: {
    t?: number;
    lat?: number;
    lng?: number;
    acc?: number;
    alt?: number;
    speed?: number;
    source?: string;
  }[];
  next_from?: unknown;
};
export type AddTrailParams = {
  /** [{ t (Unix seconds or ISO 8601), lat, lng, acc?, alt?, speed? }] */
  points?: unknown[];
  /** A short name for where they came from (default: your app's name). */
  source?: string;
};
export type AddTrailResponse = {
  received?: number;
  added?: number;
  flagged?: number;
};
export type ExportCheckinsResponse = {
  id?: string;
  at?: number;
  at_iso?: string;
  note?: string;
  with?: unknown[];
  source?: string;
  place?: {
    name?: string;
    cc?: string;
  };
};
export type ExportPlacesResponse = {
  id?: string;
  name?: string;
  category?: string;
  city?: string;
  region?: string;
  country?: string;
  cc?: string;
  lat?: number;
  lng?: number;
  address?: string;
  visits?: number;
  first_visit?: string;
  last_visit?: string;
};
export type GetStatsParams = {
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
};
export type GetStatsResponse = {
  stats?: {
    countries?: number;
    regions?: number;
    continents?: number;
    cities?: number;
    checkins?: number;
    places?: number;
    trips?: number;
  };
};
export type GetHauntsParams = {
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
  /** Only the last this many days (default: all time). */
  days?: number;
  /** Places, 1 to 100 (default 10). */
  limit?: number;
};
export type GetHauntsResponse = {
  privacy?: string;
  filter?: string;
  zones?: number;
  checkins?: number;
  total_places?: number;
  places?: {
    id?: string;
    name?: string;
    category?: string;
    city?: string;
    cc?: string;
    visits?: number;
    first?: number;
    last?: number;
    share?: number;
    pattern?: string;
    by_day?: number[];
  }[];
  kinds?: {
    category?: string;
    n?: number;
    places?: number;
  }[];
  cities?: {
    city?: string;
    cc?: string;
    n?: number;
    months?: number;
  }[];
  week?: unknown[];
};
export type GetMapParams = {
  /** west,south,east,north in degrees. */
  bbox: string;
  /** Comma-separated layers (default visited,saved,todo,discover). */
  layers?: string;
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
};
export type GetMapResponse = {
  box?: {
    w?: number;
    s?: number;
    e?: number;
    n?: number;
  };
  layers?: {
    visited?: {
      id?: string;
      name?: string;
      lat?: number;
      lng?: number;
      n?: number;
    }[];
    live?: {
      lat?: number;
      lng?: number;
      n?: number;
    }[];
  };
  min_people?: number;
  privacy?: string;
  filter?: string;
  zones?: number;
};
export type GetPopularParams = {
  /** week, month or year. */
  period?: string;
  /** community (default) or me. */
  scope?: string;
  /** 1 to 100 (default 10). */
  limit?: number;
  /** For the next page, up to 2,000. */
  offset?: number;
  /** filtered (default): leaves out what the member chose to keep private near home (their privacy zones, or a wider area around them). raw: everything, only if the member allows apps the unfiltered view. */
  privacy?: string;
};
export type GetPopularResponse = {
  period?: string;
  scope?: string;
  total?: number;
  unit?: string;
  min_people?: number;
  places?: {
    id?: string;
    name?: string;
    category?: string;
    city?: string;
    cc?: string;
    n?: number;
  }[];
  cities?: {
    city?: string;
    cc?: string;
    n?: number;
  }[];
};
export type GetFeedResponse = {
  checkins?: {
    id?: string;
    at?: number;
    tz?: number;
    name?: unknown;
    city?: string;
    cc?: string;
    lat?: unknown;
    lng?: unknown;
    note?: unknown;
    with?: unknown[];
    by?: {
      id?: string;
      handle?: string;
      name?: string;
      photo?: unknown;
    };
  }[];
};
export type ProposeCheckinChangeParams = {
  /** The fields to change and their new values. */
  changes?: Record<string, unknown>;
  /** Why, shown to the member (up to 500 characters). */
  note?: string;
};
export type ProposeCheckinChangeResponse = {
  proposal?: {
    id?: string;
    kind?: string;
    target_id?: string;
    changes?: {
      at?: string;
    };
    note?: string;
    state?: string;
  };
};
export type GetPlaceResponse = {
  place?: {
    id?: string;
    name?: string;
    category?: string;
    city?: string;
    region?: string;
    country?: string;
    cc?: string;
    lat?: number;
    lng?: number;
    address?: string;
    visits?: number;
    first_visit?: string;
    last_visit?: string;
    corrected?: boolean;
  };
};
export type ProposePlaceChangeParams = {
  /** The fields to change and their new values. */
  changes?: Record<string, unknown>;
  /** Why, shown to the member. */
  note?: string;
};
export type ProposePlaceChangeResponse = {
  proposal?: {
    id?: string;
    kind?: string;
    target_id?: string;
    changes?: {
      address?: string;
    };
    note?: unknown;
    state?: string;
  };
};
export type ListProposalsParams = {
  /** pending, accepted or declined. */
  state?: string;
};
export type ListProposalsResponse = {
  proposals?: {
    id?: string;
    kind?: string;
    target_id?: string;
    changes?: {
      address?: string;
    };
    note?: unknown;
    state?: string;
    created_at?: number;
    decided_at?: number;
  }[];
};
export type AddListPlaceParams = {
  /** One of your places. */
  place_id?: string;
  /** Up to 280 characters. */
  note?: string;
};
export type AddListPlaceResponse = {
  ok?: boolean;
  list_id?: string;
  place_id?: string;
};
export type RemoveListPlaceResponse = {
  ok?: boolean;
};
export type GetTripResponse = {
  trip?: {
    id?: string;
    name?: string;
    start?: string;
    end?: string;
    days?: number;
    countries?: string[];
    checkin_ids?: string[];
  };
};
export type RenameTripParams = {
  /** Up to 120 characters; empty goes back to the detected name. */
  name?: string;
};
export type RenameTripResponse = {
  trip?: {
    id?: string;
    name?: string;
    start?: string;
    end?: string;
    days?: number;
    countries?: string[];
    checkin_ids?: unknown[];
  };
};
export type GetCountryDaysResponse = {
  years?: {
    year?: number;
    days?: number;
    countries?: {
      cc?: string;
      country?: string;
      days?: number;
      checkin_days?: number;
      visit_days?: number;
      first?: string;
      last?: string;
    }[];
  }[];
  countries?: {
    cc?: string;
    country?: string;
    days?: number;
    years?: number;
  }[];
  note?: string;
};
export type ListVisitsParams = {
  /** YYYY-MM (default this month). */
  month?: string;
};
export type ListVisitsResponse = {
  month?: string;
  visits?: {
    id?: string;
    start_t?: number;
    end_t?: number;
    name?: string;
    city?: string;
    cc?: string;
    confidence?: number;
  }[];
};
export type ListCirclesResponse = {
  circles?: {
    id?: string;
    name?: string;
    kind?: string;
    precision?: string;
    sees_lists?: boolean;
    sees_trips?: boolean;
    location?: string;
    members?: {
      handle?: string;
      name?: string;
    }[];
  }[];
};
export type ListPrivacyZonesResponse = {
  privacy_zones?: {
    id?: string;
    name?: string;
    lat?: number;
    lng?: number;
    radius_m?: number;
  }[];
};
export type AddPrivacyZoneParams = {
  /** Up to 40 characters. */
  name?: string;
  /** Latitude. */
  lat?: number;
  /** Longitude. */
  lng?: number;
  /** 100 to 5,000 metres (default 500). */
  radius_m?: number;
};
export type AddPrivacyZoneResponse = {
  privacy_zone?: {
    id?: string;
    name?: string;
    lat?: number;
    lng?: number;
    radius_m?: number;
  };
};
export type DeletePrivacyZoneResponse = {
  ok?: boolean;
};
export type ListMyJourneysResponse = {
  journeys?: {
    id?: string;
    title?: string;
    state?: string;
    slug?: string;
    updated_at?: number;
  }[];
};
