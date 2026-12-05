// Internet Adventurer API client for Node.js 20+ (plain JavaScript, ES modules). Generated from the OpenAPI document by scripts/sdks.ts; do not edit.
//
//   import { InternetAdventurer } from "./internetadventurer.mjs";
//   const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });
//   for await (const k of ia.listCheckinsAll({ q: "coffee" })) console.log(k.place?.name);
//
// Reference: https://internetadventurer.com/platform/documentation/reference
export const VERSION = "2.0.0";
export const BASE_URL = "https://internetadventurer.com/api/external/v1";

/** The API said no: an RFC 9457 problem. */
export class ApiError extends Error {
  constructor(status, body, requestId) {
    super(`${status}: ${body?.detail ?? body?.title ?? "request failed"}`);
    this.name = "ApiError"; this.status = status; this.body = body;
    this.title = body?.title; this.detail = body?.detail; this.hint = body?.hint; this.requestId = body?.request_id ?? requestId ?? undefined;
  }
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const retryable = (s) => s === 429 || s >= 500;

export class InternetAdventurer {
  constructor(o = {}) {
    this.token = o.token; this.baseUrl = (o.baseUrl ?? BASE_URL).replace(/\/$/, ""); this.maxRetries = o.maxRetries ?? 2;
    this.timeoutMs = o.timeoutMs ?? 30_000; this.fetch = o.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** One request. Retries 429 and 5xx with backoff (honouring Retry-After); a POST carries an Idempotency-Key, so a
   * retried write acts once. PATCH is retried only on 429. */
  async request(method, path, query, body, raw = false) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const headers = { accept: "application/json", "user-agent": `internetadventurer-node/${VERSION}` };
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
  async *paginate(method, path, query, cursor, next, items) {
    let q = { ...query };
    for (;;) {
      const page = await this.request(method, path, q);
      yield* page[items] ?? [];
      if (page[next] == null) return;
      q = { ...q, [cursor]: page[next] };
    }
  }

  /** Streams an NDJSON export, one parsed object at a time. */
  async *stream(path, query) {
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
  searchOpenPlaces(params) { return this.request("GET", `/open/search`, { q: params.q, kind: params.kind }); }
  /** One place's page: facts with their sources. No credential needed. GET /open/places/{slug} */
  getOpenPlace(slug) { return this.request("GET", `/open/places/${encodeURIComponent(slug)}`); }
  /** Published journeys. No credential needed. GET /open/journeys */
  listOpenJourneys(params = {}) { return this.request("GET", `/open/journeys`, { cc: params.cc, limit: params.limit }); }
  /** What this credential may do. GET /me */
  getMe() { return this.request("GET", `/me`); }
  /** Places you've checked in at. Scope: places. GET /places */
  listPlaces(params = {}) { return this.request("GET", `/places`, { cc: params.cc, category: params.category, q: params.q, since: params.since, limit: params.limit, cursor: params.cursor, privacy: params.privacy }); }
  /** Every item of listPlaces, following pages. */
  listPlacesAll(params = {}) { return this.paginate("GET", `/places`, { cc: params.cc, category: params.category, q: params.q, since: params.since, limit: params.limit, cursor: params.cursor, privacy: params.privacy }, "cursor", "next_cursor", "places"); }
  /** The same places as GeoJSON points. Scope: places. GET /places.geojson */
  listPlacesGeoJson(params = {}) { return this.request("GET", `/places.geojson`, { cc: params.cc, category: params.category, q: params.q, since: params.since, limit: params.limit, cursor: params.cursor }); }
  /** Every item of listPlacesGeoJson, following pages. */
  listPlacesGeoJsonAll(params = {}) { return this.paginate("GET", `/places.geojson`, { cc: params.cc, category: params.category, q: params.q, since: params.since, limit: params.limit, cursor: params.cursor }, "cursor", "next_cursor", "features"); }
  /** Your check-in history, newest first. Scope: checkins. GET /checkins */
  listCheckins(params = {}) { return this.request("GET", `/checkins`, { limit: params.limit, privacy: params.privacy, before: params.before, after: params.after, cc: params.cc, q: params.q, city: params.city, category: params.category, from: params.from, to: params.to, near: params.near, radius_km: params.radius_km, source: params.source, with: params.with }); }
  /** Every item of listCheckins, following pages. */
  listCheckinsAll(params = {}) { return this.paginate("GET", `/checkins`, { limit: params.limit, privacy: params.privacy, before: params.before, after: params.after, cc: params.cc, q: params.q, city: params.city, category: params.category, from: params.from, to: params.to, near: params.near, radius_km: params.radius_km, source: params.source, with: params.with }, "before", "next_before", "checkins"); }
  /** Check in. Scope: checkin. POST /checkins */
  checkIn(params = {}) { return this.request("POST", `/checkins`, undefined, { venue_id: params.venue_id, place_id: params.place_id, name: params.name, lat: params.lat, lng: params.lng, note: params.note, circles: params.circles, utc_offset_minutes: params.utc_offset_minutes }); }
  /** Places near a point, to check in at. Scope: checkin. GET /checkins/places */
  findPlacesToCheckIn(params = {}) { return this.request("GET", `/checkins/places`, { lat: params.lat, lng: params.lng, q: params.q }); }
  /** Remove a check-in made here. Scope: checkin. DELETE /checkins/{id} */
  deleteCheckin(id) { return this.request("DELETE", `/checkins/${encodeURIComponent(id)}`); }
  /** One check-in. Scope: checkins. GET /checkins/{id} */
  getCheckin(id) { return this.request("GET", `/checkins/${encodeURIComponent(id)}`); }
  /** Edit a check-in made here. Scope: checkin. PATCH /checkins/{id} */
  updateCheckin(id, params = {}) { return this.request("PATCH", `/checkins/${encodeURIComponent(id)}`, undefined, { note: params.note, at: params.at, utc_offset_minutes: params.utc_offset_minutes, venue_id: params.venue_id }); }
  /** Your lists and saved places. Scope: lists. GET /lists */
  listLists() { return this.request("GET", `/lists`); }
  /** Create a list. Scope: lists.write. POST /lists */
  createList(params = {}) { return this.request("POST", `/lists`, undefined, { name: params.name, description: params.description }); }
  /** One list's places. Scope: lists. GET /lists/{id} */
  getList(id) { return this.request("GET", `/lists/${encodeURIComponent(id)}`); }
  /** Rename or describe a list made here. Scope: lists.write. PATCH /lists/{id} */
  updateList(id, params = {}) { return this.request("PATCH", `/lists/${encodeURIComponent(id)}`, undefined, { name: params.name, description: params.description }); }
  /** Delete a list made here. Scope: lists.write. DELETE /lists/{id} */
  deleteList(id) { return this.request("DELETE", `/lists/${encodeURIComponent(id)}`); }
  /** Trips found in your history. Scope: trips. GET /trips */
  listTrips() { return this.request("GET", `/trips`); }
  /** Your GPS trail. Scope: location. GET /location/points */
  listTrail(params = {}) { return this.request("GET", `/location/points`, { from: params.from, to: params.to, limit: params.limit }); }
  /** Every item of listTrail, following pages. */
  listTrailAll(params = {}) { return this.paginate("GET", `/location/points`, { from: params.from, to: params.to, limit: params.limit }, "from", "next_from", "points"); }
  /** Add points to your trail. Scope: location.write. POST /location/points */
  addTrail(params = {}) { return this.request("POST", `/location/points`, undefined, { points: params.points, source: params.source }); }
  /** Every check-in, as NDJSON. Scope: checkins. GET /export/checkins.ndjson */
  exportCheckins() { return this.stream(`/export/checkins.ndjson`); }
  /** Every place, as NDJSON. Scope: places. GET /export/places.ndjson */
  exportPlaces() { return this.stream(`/export/places.ndjson`); }
  /** Your totals. Scope: stats. GET /stats */
  getStats(params = {}) { return this.request("GET", `/stats`, { privacy: params.privacy }); }
  /** Your haunts: most common places and when you go. Scope: stats. GET /haunts */
  getHaunts(params = {}) { return this.request("GET", `/haunts`, { privacy: params.privacy, days: params.days, limit: params.limit }); }
  /** The map around a box: your layers and the community's. Scope: places. GET /map */
  getMap(params) { return this.request("GET", `/map`, { bbox: params.bbox, layers: params.layers, privacy: params.privacy }); }
  /** The most popular places this week, month or year. Scope: stats. GET /popular */
  getPopular(params = {}) { return this.request("GET", `/popular`, { period: params.period, scope: params.scope, limit: params.limit, offset: params.offset, privacy: params.privacy }); }
  /** The social timeline. Scope: circles. GET /feed */
  getFeed() { return this.request("GET", `/feed`); }
  /** Propose a change to a check-in. Scope: proposals. POST /checkins/{id}/proposals */
  proposeCheckinChange(id, params = {}) { return this.request("POST", `/checkins/${encodeURIComponent(id)}/proposals`, undefined, { changes: params.changes, note: params.note }); }
  /** One place. Scope: places. GET /places/{id} */
  getPlace(id) { return this.request("GET", `/places/${encodeURIComponent(id)}`); }
  /** Propose a correction to a place. Scope: proposals. POST /places/{id}/proposals */
  proposePlaceChange(id, params = {}) { return this.request("POST", `/places/${encodeURIComponent(id)}/proposals`, undefined, { changes: params.changes, note: params.note }); }
  /** Your app's proposals to this member, and their answers. Scope: proposals. GET /proposals */
  listProposals(params = {}) { return this.request("GET", `/proposals`, { state: params.state }); }
  /** Add a place to a list. Scope: lists.write. POST /lists/{id}/places */
  addListPlace(id, params = {}) { return this.request("POST", `/lists/${encodeURIComponent(id)}/places`, undefined, { place_id: params.place_id, note: params.note }); }
  /** Take a place off a list. Scope: lists.write. DELETE /lists/{id}/places/{place_id} */
  removeListPlace(id, place_id) { return this.request("DELETE", `/lists/${encodeURIComponent(id)}/places/${encodeURIComponent(place_id)}`); }
  /** One trip, with its check-in ids (with the checkins scope). Scope: trips. GET /trips/{id} */
  getTrip(id) { return this.request("GET", `/trips/${encodeURIComponent(id)}`); }
  /** Rename a trip. Scope: trips.write. PATCH /trips/{id} */
  renameTrip(id, params = {}) { return this.request("PATCH", `/trips/${encodeURIComponent(id)}`, undefined, { name: params.name }); }
  /** Days per country, year by year. Scope: stats. GET /stats/countries */
  getCountryDays() { return this.request("GET", `/stats/countries`); }
  /** Visits found in your location history, by month. Scope: location. GET /visits */
  listVisits(params = {}) { return this.request("GET", `/visits`, { month: params.month }); }
  /** Your circles and who is in each. Scope: circles. GET /circles */
  listCircles() { return this.request("GET", `/circles`); }
  /** Your privacy zones. Scope: privacy. GET /privacy-zones */
  listPrivacyZones() { return this.request("GET", `/privacy-zones`); }
  /** Add a privacy zone. Scope: privacy. POST /privacy-zones */
  addPrivacyZone(params = {}) { return this.request("POST", `/privacy-zones`, undefined, { name: params.name, lat: params.lat, lng: params.lng, radius_m: params.radius_m }); }
  /** Remove a privacy zone. Scope: privacy. DELETE /privacy-zones/{id} */
  deletePrivacyZone(id) { return this.request("DELETE", `/privacy-zones/${encodeURIComponent(id)}`); }
  /** Your journeys and where each stands. Scope: journeys. GET /journeys */
  listMyJourneys() { return this.request("GET", `/journeys`); }
}

