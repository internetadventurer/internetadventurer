/**
 * One description of the external API, used three ways: the routes (routes/external.ts), the OpenAPI 3.1 document
 * (/api/external/v1/openapi.json, which the developer portal renders) and the MCP tools (/api/external/mcp). Add an
 * operation here and it appears in all three.
 */
import { HTTPException } from "hono/http-exception";
import * as ext from "./extapi.js";
import * as discover from "./discover.js";
import * as ref from "./reference.js";
import * as pub from "./publishing.js";

type Param = { name: string; in: "query" | "path" | "body"; type: "string" | "number" | "integer" | "array"; description: string; required?: boolean; example?: unknown };
export type Op = {
  id: string; method: "GET" | "POST" | "DELETE"; path: string; tag: "Open data" | "Your account" | "Places" | "Check-ins" | "Lists" | "Trips and stats";
  summary: string; description?: string; scope: (typeof ext.SCOPES)[number] | "any" | null;   // null: no credential needed
  params: Param[]; example: unknown; status?: number;
  run: (c: ext.Caller | null, a: Record<string, any>) => Promise<unknown> | unknown;
};
const KINDS = ["country", "region", "city", "neighbourhood", "street", "place"];
const page: Param[] = [
  { name: "limit", in: "query", type: "integer", description: "Page size, 1 to 500 (default 100).", example: 100 },
];
const filters: Param[] = [
  { name: "cc", in: "query", type: "string", description: "Two-letter country code.", example: "PT" },
  { name: "category", in: "query", type: "string", description: "Exact category name (case-insensitive).", example: "Café" },
  { name: "q", in: "query", type: "string", description: "Name contains.", example: "museum" },
  { name: "since", in: "query", type: "string", description: "Last visited on or after this day (YYYY-MM-DD).", example: "2026-01-01" },
  ...page,
  { name: "cursor", in: "query", type: "string", description: "The previous page's next_cursor." },
];
const PLACE = { id: "4adcda09f964a520af3521e3", name: "Time Out Market", category: "Food Court", city: "Lisboa", region: "Lisboa", country: "Portugal", cc: "PT",
  lat: 38.7069, lng: -9.1459, address: "Av. 24 de Julho 49", visits: 3, first_visit: "2019-05-02", last_visit: "2025-10-11" };

export const OPS: Op[] = [
  // ---- open data: no credential
  { id: "searchOpenPlaces", method: "GET", path: "/open/search", tag: "Open data", scope: null, summary: "Search the open place reference",
    description: "Countries, regions, cities, neighbourhoods and notable places from open data (OpenStreetMap, Wikidata, Overture and others).",
    params: [{ name: "q", in: "query", type: "string", description: "What to look for.", required: true, example: "lisbon" },
      { name: "kind", in: "query", type: "string", description: `Comma-separated kinds: ${KINDS.join(", ")} (default city).`, example: "city,country" }],
    example: { places: [{ id: "Q597", slug: "lisbon", name: "Lisbon", kind: "city", cc: "PT" }] },
    run: async (_c, a) => { const kinds = String(a.kind ?? "city").split(",").filter((k) => KINDS.includes(k)); return { places: await discover.search(String(a.q ?? ""), kinds.length ? kinds : ["city"]) }; } },
  { id: "getOpenPlace", method: "GET", path: "/open/places/{slug}", tag: "Open data", scope: null, summary: "One place's page: facts with their sources",
    params: [{ name: "slug", in: "path", type: "string", description: "The place's slug or id, from search.", required: true, example: "lisbon" }],
    example: { place: { id: "Q597", slug: "lisbon", name: "Lisbon", kind: "city", cc: "PT" }, facts: { population: { value: 545796, source: "wikidata" } }, chain: [], children: [] },
    run: async (_c, a) => { const pg = await ref.page(String(a.slug)); if (!pg) throw new HTTPException(404, { message: "We don't have a page for that place yet." }); return pg; } },
  { id: "listOpenJourneys", method: "GET", path: "/open/journeys", tag: "Open data", scope: null, summary: "Published journeys",
    description: "Journeys members chose to publish, after editorial review.",
    params: [{ name: "cc", in: "query", type: "string", description: "Journeys through this country.", example: "PT" }, { name: "limit", in: "query", type: "integer", description: "Up to 50 (default 20).", example: 20 }],
    example: { journeys: [{ slug: "a-week-in-portugal", title: "A week in Portugal", countries: ["PT"] }] },
    run: async (_c, a) => ({ journeys: await pub.publicList(Math.min(50, Number(a.limit) || 20), { cc: a.cc, city: a.city }) }) },
  // ---- your account
  { id: "getMe", method: "GET", path: "/me", tag: "Your account", scope: "any", summary: "What this credential may do", params: [],
    example: { handle: "ana", name: "Ana Lima", app: "My website", scopes: ["places", "visits"], precision: "exact", limits: { requests_per_hour: 600, page_size: 500 } },
    run: (c) => ext.me(c!) },
  // ---- places
  { id: "listPlaces", method: "GET", path: "/places", tag: "Places", scope: "places", summary: "Places you've checked in at",
    description: "Ordered by id; follow next_cursor until it is null. Visit counts and dates need the visits scope; coordinates and addresses need exact precision.",
    params: filters, example: { places: [PLACE], next_cursor: null }, run: (c, a) => ext.places(c!, a) },
  { id: "listPlacesGeoJson", method: "GET", path: "/places.geojson", tag: "Places", scope: "places", summary: "The same places as GeoJSON points",
    params: filters, example: { type: "FeatureCollection", next_cursor: null, features: [{ type: "Feature", id: PLACE.id, geometry: { type: "Point", coordinates: [PLACE.lng, PLACE.lat] }, properties: { name: PLACE.name } }] },
    run: (c, a) => ext.geojson(c!, a) },
  // ---- check-ins
  { id: "listCheckins", method: "GET", path: "/checkins", tag: "Check-ins", scope: "checkins", summary: "Your check-in history, newest first",
    params: [...page, { name: "before", in: "query", type: "integer", description: "Only check-ins before this Unix time: the previous page's next_before." },
      { name: "after", in: "query", type: "integer", description: "Only check-ins after this Unix time (for syncing what's new)." }, { name: "cc", in: "query", type: "string", description: "Two-letter country code.", example: "PT" }],
    example: { checkins: [{ id: "ia_k3J9", at: 1795000000, at_iso: "2026-11-18T14:13:20.000Z", utc_offset_minutes: 0, note: "Lunch", with: ["Max Mapper"], source: "internetadventurer",
      place: { id: PLACE.id, name: PLACE.name, category: PLACE.category, city: PLACE.city, region: PLACE.region, country: PLACE.country, cc: "PT", lat: PLACE.lat, lng: PLACE.lng, address: PLACE.address } }], next_before: null },
    run: (c, a) => ext.checkins(c!, a) },
  { id: "findPlacesToCheckIn", method: "GET", path: "/checkins/places", tag: "Check-ins", scope: "checkin", summary: "Places near a point, to check in at",
    description: "Your own places first (use their id as venue_id), then open places (use their id as place_id).",
    params: [{ name: "lat", in: "query", type: "number", description: "Latitude.", example: 38.7069 }, { name: "lng", in: "query", type: "number", description: "Longitude.", example: -9.1459 },
      { name: "q", in: "query", type: "string", description: "Name contains.", example: "market" }],
    example: { yours: [{ id: PLACE.id, name: PLACE.name, city: "Lisboa", cc: "PT", km: 0.02 }], reference: [], city: { name: "Lisbon", cc: "PT" } },
    run: (c, a) => ext.nearby(c!, a) },
  { id: "checkIn", method: "POST", path: "/checkins", tag: "Check-ins", scope: "checkin", summary: "Check in", status: 201,
    description: "Give venue_id (a place of yours), place_id (an open place) or a new place's name, lat and lng. It joins your history and is shared with nobody unless you list circles.",
    params: [{ name: "venue_id", in: "body", type: "string", description: "One of your places.", example: PLACE.id }, { name: "place_id", in: "body", type: "string", description: "An open place's id." },
      { name: "name", in: "body", type: "string", description: "A new place's name (with lat and lng)." }, { name: "lat", in: "body", type: "number", description: "A new place's latitude." },
      { name: "lng", in: "body", type: "number", description: "A new place's longitude." }, { name: "note", in: "body", type: "string", description: "Up to 280 characters.", example: "Lunch" },
      { name: "circles", in: "body", type: "array", description: "Ids of your circles to share it with (default: nobody)." },
      { name: "utc_offset_minutes", in: "body", type: "integer", description: "Your local offset from UTC, in minutes.", example: 60 }],
    example: { id: "ia_k3J9", place: { id: PLACE.id, name: PLACE.name, city: "Lisboa", cc: "PT" }, shared_with: 0, with: { pending: 0, added: 0 } },
    run: (c, a) => ext.checkIn(c!, a) },
  { id: "deleteCheckin", method: "DELETE", path: "/checkins/{id}", tag: "Check-ins", scope: "checkin", summary: "Remove a check-in made here",
    params: [{ name: "id", in: "path", type: "string", description: "The check-in's id (ia_…).", required: true, example: "ia_k3J9" }], example: { ok: true },
    run: (c, a) => ext.removeCheckin(c!, String(a.id)) },
  // ---- lists
  { id: "listLists", method: "GET", path: "/lists", tag: "Lists", scope: "lists", summary: "Your lists and saved places", params: [],
    example: { lists: [{ id: "5f1", name: "Lisbon to try", description: null, kind: "created", places: 12 }] }, run: (c) => ext.lists(c!) },
  { id: "getList", method: "GET", path: "/lists/{id}", tag: "Lists", scope: "lists", summary: "One list's places",
    params: [{ name: "id", in: "path", type: "string", description: "The list's id.", required: true, example: "5f1" }],
    example: { list: { id: "5f1", name: "Lisbon to try", description: null, kind: "created" }, places: [{ ...PLACE, note: "Go for the pastéis" }] }, run: (c, a) => ext.list(c!, String(a.id)) },
  // ---- trips and stats
  { id: "listTrips", method: "GET", path: "/trips", tag: "Trips and stats", scope: "trips", summary: "Trips found in your history", params: [],
    example: { trips: [{ id: "t_2025_10_lisbon", name: "Lisbon", start: "2025-10-09", end: "2025-10-13", days: 5, countries: ["PT"] }] }, run: (c) => ext.myTrips(c!) },
  { id: "getStats", method: "GET", path: "/stats", tag: "Trips and stats", scope: "stats", summary: "Your totals", params: [],
    example: { stats: { countries: 42, regions: 120, continents: 5, cities: 310, checkins: 18234, places: 7410, trips: 96 } }, run: (c) => ext.stats(c!) },
];

const SCOPE_HELP: Record<string, string> = { places: "Places you've checked in at", visits: "How often and on which days you visited each place", lists: "Your lists and saved places",
  checkins: "Your check-in history, with times, notes and who you were with", trips: "Trips found in your history", stats: "Your totals", checkin: "Check in, and remove check-ins made here" };
export const scopeHelp = () => SCOPE_HELP;
const schema = (p: Param) => ({ type: p.type, ...(p.type === "array" ? { items: { type: "string" } } : {}), ...(p.example !== undefined ? { example: p.example } : {}) });

/** The OpenAPI 3.1 document. */
export function openapi(origin: string) {
  const paths: Record<string, any> = {};
  for (const o of OPS) {
    const body = o.params.filter((p) => p.in === "body");
    (paths[o.path] ??= {})[o.method.toLowerCase()] = {
      operationId: o.id, tags: [o.tag], summary: o.summary, ...(o.description ? { description: o.description } : {}),
      security: o.scope ? [{ bearer: o.scope === "any" ? [] : [o.scope] }] : [],
      ...(o.scope && o.scope !== "any" ? { "x-scope": o.scope } : {}),
      parameters: o.params.filter((p) => p.in !== "body").map((p) => ({ name: p.name, in: p.in, required: Boolean(p.required), description: p.description, schema: schema(p) })),
      ...(body.length ? { requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: Object.fromEntries(body.map((p) => [p.name, { ...schema(p), description: p.description }])) } } } } } : {}),
      responses: { [String(o.status ?? 200)]: { description: "OK", content: { "application/json": { example: o.example } } },
        ...(o.scope ? { "401": { $ref: "#/components/responses/Problem" }, "403": { $ref: "#/components/responses/Problem" }, "429": { $ref: "#/components/responses/Problem" } } : {}) },
    };
  }
  return { openapi: "3.1.0",
    info: { title: "Internet Adventurer API", version: "1.0.0", description: "Open place data for everyone, and each member's own places, check-ins, lists and trips for the apps they authorize. Read docs at /developers." },
    servers: [{ url: `${origin}/api/external/v1` }], tags: [...new Set(OPS.map((o) => o.tag))].map((name) => ({ name })), paths,
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "A credential from the developer portal: Authorization: Bearer ia_key_…" } },
      responses: { Problem: { description: "An error", content: { "application/json": { schema: { type: "object", properties: { detail: { type: "string" } } }, example: { detail: "This key can't read lists." } } } } } },
    "x-scopes": SCOPE_HELP, "x-rate-limit": { requests_per_hour_per_credential: 600 } };
}

// --------------------------------------------------------------------------------------------------------------- MCP
/** Model Context Protocol over HTTP (stateless JSON-RPC): each operation is a tool, so an AI assistant holding a member's
 * credential can read their places or check in, and anyone can search the open place reference. */
const snake = (s: string) => s.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const tools = () => OPS.map((o) => ({ name: snake(o.id), description: [o.summary, o.description, o.scope && o.scope !== "any" ? `Needs the ${o.scope} scope.` : o.scope ? "" : "No credential needed."].filter(Boolean).join(" "),
  inputSchema: { type: "object", properties: Object.fromEntries(o.params.map((p) => [p.name, { ...schema(p), description: p.description }])), required: o.params.filter((p) => p.required).map((p) => p.name) },
  annotations: { readOnlyHint: o.method === "GET", destructiveHint: o.method === "DELETE" } }));

export async function mcp(msg: any, authorization: string | undefined): Promise<any | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg?.id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return fail(-32600, "Not a JSON-RPC 2.0 request.");
  if (msg.id === undefined) return null;   // a notification: nothing to answer
  switch (msg.method) {
    case "initialize": return reply({ protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18", capabilities: { tools: {} },
      serverInfo: { name: "internetadventurer", title: "Internet Adventurer", version: "1.0.0" },
      instructions: "Open place data needs no credential. A member's own places, check-ins, lists and trips need their credential as a bearer token; check_in writes to their history, so confirm with them first." });
    case "ping": return reply({});
    case "tools/list": return reply({ tools: tools() });
    case "tools/call": {
      const op = OPS.find((o) => snake(o.id) === msg.params?.name);
      if (!op) return fail(-32602, "No such tool.");
      try {
        const c = op.scope ? await ext.caller(authorization) : null;
        const out = await op.run(c, msg.params?.arguments ?? {});
        return reply({ content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
      } catch (e) {
        return reply({ content: [{ type: "text", text: e instanceof HTTPException ? e.message : "That didn't work." }], isError: true });
      }
    }
    default: return fail(-32601, "Method not found.");
  }
}
