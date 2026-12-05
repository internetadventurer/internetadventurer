/**
 * Database schema (Neon Postgres, Drizzle).
 *
 * - Better Auth: user, session, account, verification (+ admin plugin columns: role, banned, impersonatedBy).
 *   The member's Foursquare token lives (encrypted) in account.accessToken. Approval is the admin plugin's
 *   role: admin (the first account) | member | pending; a declined applicant is banned with a reason.
 * - Shared: public community stats and journal share links.
 * - Member data: every table carries user_id and has forced row-level security. Member work runs through
 *   withMember() (client.ts), which sets role ia_member and app.user_id for the transaction, so a query only
 *   ever sees and writes that member's rows and inserts fill user_id on their own.
 */
import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, doublePrecision, index, real, integer, jsonb, pgPolicy, pgRole, pgTable, primaryKey, text, timestamp, unique,
} from "drizzle-orm/pg-core";

export const memberRole = pgRole("ia_member").existing();
const memberId = sql`current_setting('app.user_id', true)`;
const epoch = () => bigint({ mode: "number" });

// ------------------------------------------------------------------------------------------ Better Auth ---
export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),          // from Foursquare at first sign-in (or a placeholder); changed with verification
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp().notNull().defaultNow(),
  // app fields
  fsqId: text().unique(),
  handle: text().unique(),
  homeCity: text(),
  isPublic: boolean().notNull().default(false),       // private by default; opt in on the Account page
  showLevel: boolean().notNull().default(false),      // opt in: explorer level and badges in the community
  allowWrites: boolean().notNull().default(false),    // opt in: auto-save + publish chosen "Best of" lists
  tagApproval: text().notNull().default("ask"),       // when someone adds you to a check-in: ask | auto | never (circles can override)
  bio: text(),                                         // the profile's own words (features/profile.ts)
  links: jsonb(),                                      // [{ label, url }] on the profile
  handleChangedAt: epoch(),                            // the last time the member chose a new username
  // Better Auth admin plugin
  twoFactorEnabled: boolean().notNull().default(false),  // Better Auth two-factor: an authenticator app is set up
  role: text().notNull().default("pending"),           // admin | member | pending
  banned: boolean().notNull().default(false),          // declined beta applicants
  banReason: text(),
  banExpires: timestamp(),
  decidedAt: epoch(),
  lastSeen: epoch(),
  lastTick: epoch(),
  lastDaily: epoch(),
  syncState: text(),
  syncMessage: text(),
});

export const session = pgTable("session", {
  id: text().primaryKey(),
  expiresAt: timestamp().notNull(),
  token: text().notNull().unique(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp().notNull().defaultNow(),
  ipAddress: text(),
  userAgent: text(),
  impersonatedBy: text(),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
}, (t) => [index().on(t.userId)]);

// Better Auth passkey plugin: one row per passkey (a device or a synced credential).
export const passkey = pgTable("passkey", {
  id: text().primaryKey(),
  name: text(),
  publicKey: text().notNull(),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  credentialID: text("credential_id").notNull(),
  counter: integer().notNull(),
  deviceType: text().notNull(),
  backedUp: boolean().notNull(),
  transports: text(),
  aaguid: text(),
  createdAt: timestamp().defaultNow(),
}, (t) => [index().on(t.userId), index().on(t.credentialID)]);

// Better Auth two-factor plugin: an authenticator secret and backup codes per member, encrypted with the auth secret.
// Optional for everyone; a passkey sign-in never asks for it.
export const twoFactor = pgTable("two_factor", {
  id: text().primaryKey(),
  secret: text().notNull(),
  backupCodes: text().notNull(),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  verified: boolean().default(true),
  failedVerificationCount: integer().default(0),
  lockedUntil: timestamp(),
}, (t) => [index().on(t.userId), index().on(t.secret)]);

export const account = pgTable("account", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamp(),
  refreshTokenExpiresAt: timestamp(),
  scope: text(),
  password: text(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp().notNull().defaultNow(),
}, (t) => [index().on(t.userId)]);

export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp().notNull().defaultNow(),
}, (t) => [index().on(t.identifier)]);

// ----------------------------------------------------------------------------------------------- shared ---
export const userStats = pgTable("user_stats", {
  userId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }),
  travelScore: integer(), cultureScore: integer(), interestScore: integer(),
  countries: integer(), regions: integer(), provinces: integer(), continents: integer(), cities: integer(),
  checkins: integer(), places: integer(), bestSeen: integer(), bestTotal: integer(), km: bigint({ mode: "number" }),
  streak: integer(), years: integer(), first: epoch(), categories: text(), headline: text(), trips: integer(),
  checkinsYear: integer(), newPlacesMonth: integer(), categoryCount: integer(),   // this calendar year, last 30 days
  usParks: integer(), stateParks: integer(), worldParks: integer(), unesco: integer(), wonders: integer(),   // collections visited
  stickers: integer(),   // distinct Swarm stickers used
  updatedAt: epoch(),
});

export const userCountries = pgTable("user_countries", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  cc: text().notNull(), checkins: integer(), places: integer(),
}, (t) => [primaryKey({ columns: [t.userId, t.cc] })]);

/** Each approved member's favorite places (favorites score ≥ 3), published for the community-wide best places.
 * Like user_countries: shared, owner-written, never exposes who saved what — only aggregates are served. */
export const communityVotes = pgTable("community_votes", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  venueId: text().notNull(), name: text(), cc: text(), state: text(), city: text(), category: text(),
  lat: doublePrecision(), lng: doublePrecision(), score: doublePrecision(),
  saved: integer().default(0), liked: integer().default(0), visited: integer().default(0), endorsements: integer().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.venueId] }), index().on(t.venueId), index().on(t.cc, t.state)]);

/**
 * Community activity: one row per counted check-in (member, place, time, where), for the map's activity and live layers
 * and what's popular. Only members who are public or opted in are counted; private places and held-out check-ins never
 * are; reads show only cells and places with enough distinct people. Rows older than 400 days are deleted.
 */
export const communityCheckins = pgTable("community_checkins", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  checkinId: text().notNull(), venueId: text(), t: epoch().notNull(), name: text(), category: text(), city: text(), cc: text(),
  lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.checkinId] }), index().on(t.t), index().on(t.venueId, t.t), index().on(t.lat, t.lng)]);

/**
 * Everything the paid Foursquare Places API ever returned, shared by all members and fetched once: a paid call is made
 * only when a place or search isn't stored here (Admin › Places can clear entries to re-fetch them, after an estimate).
 */
export const paidPlaces = pgTable("paid_places", {
  fsqId: text().primaryKey(), data: text().notNull(), tier: text().notNull(), fetchedAt: epoch().notNull(),
});
/** One stored result per paid search: key = discover:<cc>:<city> | site:<collection>:<id>; ids in rank order. */
export const paidSearches = pgTable("paid_searches", {
  key: text().primaryKey(), ids: text().notNull(), params: text(), fetchedAt: epoch().notNull(),
});

/** Shared monthly counters for metered service-key APIs (e.g. Places search), so all members together stay in budget. */
export const serviceQuota = pgTable("service_quota", {
  name: text().notNull(), period: text().notNull(), used: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.name, t.period] })]);

/** Checkins and places per city, per approved member: comparisons with the community (served only as aggregates,
 * or as cities shared with a public explorer). */
export const userCities = pgTable("user_cities", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  cc: text().notNull(), city: text().notNull(), checkins: integer(), places: integer(), firstAt: epoch(), lastAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.cc, t.city] }), index().on(t.cc, t.city)]);

/** Reference places for collections (parks, UNESCO sites, wonders), shared by everyone. `points` holds extra
 * [lat, lng] pairs for serial sites; `r` is the match radius in km. */
export const sites = pgTable("sites", {
  collection: text().notNull(), id: text().notNull(), source: text().notNull(), name: text().notNull(), cc: text(), state: text(),
  lat: doublePrecision().notNull(), lng: doublePrecision().notNull(), r: doublePrecision().notNull(), points: jsonb(), meta: jsonb(),
}, (t) => [primaryKey({ columns: [t.collection, t.id] }), index().on(t.source), index().on(t.collection, t.cc, t.state)]);

/** Refresh state of each reference source (curated file, Wikidata query, one Overpass query per US state). */
export const siteSources = pgTable("site_sources", {
  source: text().primaryKey(), status: text().notNull(), at: epoch().notNull(), count: integer(), detail: text(),
});

/** Foursquare venue → Google Maps place ID (place IDs may be stored indefinitely under Google's terms). Shared.
 * place_id "" means looked up and not found; looked up again after a while. */
export const gmapsPlaces = pgTable("gmaps_places", { venueId: text().primaryKey(), placeId: text().notNull(), at: epoch().notNull() });

// ------------------------------------------------------------------------------------------------ Games ---
// Shared tables written only by the server (owner connection). Anyone can play; members' scores, rooms and
// challenges are kept. Answers never leave the server before a guess.

/** Wikimedia Commons photo (Wikidata P18) of a Wikidata place; url "" means it has none. */
/**
 * Open-data facts about Foursquare venues, shared by everyone (venue facts aren't personal): neighborhood and
 * locality from OSM Nominatim, landmark / aliases / categories from Overture Maps, and Foursquare Open Source
 * Places matched exactly on the venue id. Written by the operations repository's ops/jobs/places/enrich.py through /api/v1/system/places.
 */
export const placeFacts = pgTable("place_facts", {
  venueId: text().primaryKey(), neighborhood: text(), locality: text(), region: text(), country: text(),
  landmark: text(),                 // what makes it a landmark ("Historic site", "Museum", …), null if it isn't one
  aliases: text().array(), categories: text().array(), website: text(), closed: text(),
  sources: text().array().notNull(), nominatimAt: epoch(), openAt: epoch(), at: epoch().notNull(),
  searchText: text(),               // neighborhood, locality, landmark, aliases and categories in one string, for full-text search
});
export const siteImages = pgTable("site_images", { qid: text().primaryKey(), url: text().notNull(), at: epoch().notNull() });

/** Today's rounds of each daily game, fixed the first time anyone asks (the same for everyone). */
export const gameDays = pgTable("game_days", { day: text().notNull(), game: text().notNull(), rounds: jsonb().notNull() },
  (t) => [primaryKey({ columns: [t.day, t.game] })]);

/** A member's result in a daily game (first finished play counts) or best run of the day (higher or lower). */
export const gameScores = pgTable("game_scores", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  game: text().notNull(), day: text().notNull(), score: integer().notNull(), detail: jsonb(), at: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.game, t.day] }), index().on(t.game, t.day, t.score)]);

/** Rounds in progress: daily guesses already made, and higher-or-lower runs (the server holds the answers). */
export const gameRuns = pgTable("game_runs", {
  id: text().primaryKey(), userId: text().references(() => user.id, { onDelete: "cascade" }), game: text().notNull(),
  state: jsonb().notNull(), at: epoch().notNull(),
}, (t) => [index().on(t.at)]);

/** Live race rooms: everyone plays the same rounds at once; the round moves on when all have answered or time is up. */
export const gameRooms = pgTable("game_rooms", {
  code: text().primaryKey(), hostId: text().notNull().references(() => user.id, { onDelete: "cascade" }), game: text().notNull(),
  rounds: jsonb().notNull(), state: text().notNull(), round: integer().notNull().default(0), roundAt: epoch(),
  roundMs: integer().notNull(), createdAt: epoch().notNull(),
}, (t) => [index().on(t.createdAt)]);

export const gamePlayers = pgTable("game_players", {
  code: text().notNull().references(() => gameRooms.code, { onDelete: "cascade" }),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  score: integer().notNull().default(0), answers: jsonb().notNull().default(sql`'{}'::jsonb`), joinedAt: epoch().notNull(), seenAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.code, t.userId] })]);

/** Who has the games open right now (for the "live now" lobby) and race invitations between them. */
export const gamePresence = pgTable("game_presence", {
  userId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }), at: epoch().notNull(), room: text(),
});
export const gameInvites = pgTable("game_invites", {
  code: text().notNull().references(() => gameRooms.code, { onDelete: "cascade" }),
  toId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  fromId: text().notNull().references(() => user.id, { onDelete: "cascade" }), at: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.code, t.toId] })]);

/** Async challenges: the exact rounds a member played, for a friend to play later and compare. */
export const gameChallenges = pgTable("game_challenges", {
  id: text().primaryKey(), fromId: text().notNull().references(() => user.id, { onDelete: "cascade" }), game: text().notNull(),
  rounds: jsonb().notNull(), score: integer().notNull(), detail: jsonb(), createdAt: epoch().notNull(),
});
export const gameChallengePlays = pgTable("game_challenge_plays", {
  id: text().notNull().references(() => gameChallenges.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }), score: integer().notNull(), detail: jsonb(), at: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.id, t.userId] })]);

// --------------------------------------------------------------------------------------------- Security ---
/** Fixed-window request counters per limiter key (ip:… or user:…), swept as windows age out. */
export const rateHits = pgTable("rate_hits", { k: text().notNull(), win: bigint({ mode: "number" }).notNull(), n: integer().notNull() },
  (t) => [primaryKey({ columns: [t.k, t.win] }), index().on(t.win)]);
/** Temporary or permanent blocks on an IP address or an account; auto blocks escalate on repeat offences. */
export const securityBlocks = pgTable("security_blocks", {
  kind: text().notNull(), value: text().notNull(), until: epoch(), reason: text().notNull(), auto: boolean().notNull().default(true),
  createdAt: epoch().notNull(), by: text(),
}, (t) => [primaryKey({ columns: [t.kind, t.value] })]);
/** What tripped: rate limits, failed sign-ins, blocked requests, scripted play. Kept 30 days. */
export const securityEvents = pgTable("security_events", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), at: epoch().notNull(), kind: text().notNull(),
  ip: text(), userId: text(), path: text(), detail: text(),
}, (t) => [index().on(t.at), index().on(t.ip, t.at)]);

/** The app's own usage meter (requests, CPU time, emails, Firecrawl credits) per day: the budget guard's input. */
/** Anonymous product analytics per day (features/analytics.ts): page views (a = route, b = member|visitor), page → page
 * steps (a → b), and the app's own 5xx errors and slow routes. No people, only counts. */
export const uiDaily = pgTable("ui_daily", { day: text().notNull(), kind: text().notNull(), a: text().notNull(), b: text().notNull().default(""),
  n: bigint({ mode: "number" }).notNull() }, (t) => [primaryKey({ columns: [t.day, t.kind, t.a, t.b] })]);
export const usageDaily = pgTable("usage_daily", { day: text().notNull(), metric: text().notNull(), n: bigint({ mode: "number" }).notNull() },
  (t) => [primaryKey({ columns: [t.day, t.metric] })]);
/** The same meter by the hour (kept two weeks), for the traffic-spike guard. */
export const usageHourly = pgTable("usage_hourly", { hour: text().notNull(), metric: text().notNull(), n: bigint({ mode: "number" }).notNull() },
  (t) => [primaryKey({ columns: [t.hour, t.metric] })]);

/** What's been copied into the media archive (object storage): a key per photo or sticker image. */
export const mediaArchive = pgTable("media_archive", {
  key: text().primaryKey(), userId: text(), kind: text().notNull(), ref: text().notNull(), bytes: integer(), type: text(), at: epoch().notNull(),
}, (t) => [index().on(t.kind, t.ref)]);

/** App-wide settings and job state (search indexing, weekly research). Owner-written only. */
export const appState = pgTable("app_state", { k: text().primaryKey(), v: jsonb(), at: epoch() });

/** Swarm sticker catalog, learned from members' checkins (shared). */
export const stickers = pgTable("stickers", {
  id: text().primaryKey(), name: text(), image: text(), type: text(), grp: text(), unlock: text(), tease: text(), bonus: text(),
  seenAt: epoch(),
});

/** Which stickers each approved member has used, how often, since when (community rarity and boards). */
export const userStickers = pgTable("user_stickers", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  stickerId: text().notNull(), uses: integer().notNull(), firstAt: epoch(), lastAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.stickerId] }), index().on(t.stickerId)]);

/** A collection site matched to its Foursquare venue (for publishing journey plans as lists); venue_id null = not found. */
export const siteVenues = pgTable("site_venues", {
  collection: text().notNull(), siteId: text().notNull(), venueId: text(), at: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.collection, t.siteId] })]);

/** Which collection sites each approved member has been to (community counts and leaderboards). */
export const userSites = pgTable("user_sites", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  collection: text().notNull(), siteId: text().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.collection, t.siteId] }), index().on(t.collection, t.siteId)]);

export const journalShares = pgTable("journal_shares", {   // one trip journal shared at an unlisted link
  token: text().primaryKey(),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  tripId: text().notNull(),
  createdAt: epoch(),
}, (t) => [unique().on(t.userId, t.tripId)]);

/** Administrative boundaries (geoBoundaries gbOpen, CC BY 4.0), built once per country for everyone:
 * status per country, simplified GeoJSON per level (macro / region / province), and one row per area. */
export const atlasCountries = pgTable("atlas_countries", {
  cc: text().primaryKey(), status: text().notNull(), at: epoch().notNull(), info: jsonb(),
});

export const boundaries = pgTable("boundaries", {
  cc: text().notNull(), level: text().notNull(), geojson: jsonb().notNull(),
}, (t) => [primaryKey({ columns: [t.cc, t.level] })]);

export const areas = pgTable("areas", {
  cc: text().notNull(), level: text().notNull(), key: text().notNull(), name: text(), region: text(), macro: text(),
  lat: doublePrecision(), lng: doublePrecision(), km2: doublePrecision(),
}, (t) => [primaryKey({ columns: [t.cc, t.level, t.key] })]);

// ----------------------------------------------------------------------------------------------- member ---
const owned = () => ({
  userId: text().notNull().default(memberId).references(() => user.id, { onDelete: "cascade" }),
  rid: bigint({ mode: "number" }).generatedAlwaysAsIdentity(),   // stable order for exports
});
const memberRows = pgPolicy("member_rows", { for: "all", to: memberRole, using: sql`user_id = ${memberId}`,
  withCheck: sql`user_id = ${memberId}` });

export const kv = pgTable("kv", { ...owned(), k: text().notNull(), v: text() },
  (t) => [primaryKey({ columns: [t.userId, t.k] }), memberRows]).enableRLS();

export const venues = pgTable("venues", {
  ...owned(),
  id: text().notNull(), name: text(), lat: doublePrecision(), lng: doublePrecision(), address: text(), city: text(),
  state: text(),                       // normalized admin-1 name
  stateRaw: text(),                    // Foursquare's free-text state, as received
  stateNormAt: epoch(),
  postalCode: text(), cc: text(), country: text(), categoryId: text(), category: text(),
  rating: doublePrecision(), ratingSignals: integer(), priceTier: integer(),
  checkinsCount: bigint({ mode: "number" }), usersCount: bigint({ mode: "number" }), tipCount: bigint({ mode: "number" }),
  url: text(), isPrivate: integer().default(0), closed: integer().default(0),
  raw: text(), updatedAt: epoch(), score: doublePrecision(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index().on(t.userId, t.cc), index().on(t.userId, t.rating),
  memberRows]).enableRLS();

/**
 * A member's own corrections to one of their places. Each column that's set wins over what Foursquare (or any source)
 * sends on every re-sync; deleting the row restores the source's version. Nothing here leaves the member's account:
 * "suggest this fix" only links out to OpenStreetMap or Foursquare.
 */
export const venueEdits = pgTable("venue_edits", {
  ...owned(),
  venueId: text().notNull(), name: text(), lat: doublePrecision(), lng: doublePrecision(), address: text(), city: text(),
  postalCode: text(), cc: text(), category: text(), categoryId: text(), url: text(), updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.venueId] }), memberRows]).enableRLS();

export const categories = pgTable("categories", {
  ...owned(), id: text().notNull(), name: text(), parentId: text(), topName: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

export const checkins = pgTable("checkins", {
  ...owned(), id: text().notNull(), createdAt: epoch(), tzOffset: integer(), venueId: text(), shout: text(), raw: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index().on(t.userId, t.venueId), index().on(t.userId, t.createdAt),
  memberRows]).enableRLS();

export const lists = pgTable("lists", {
  ...owned(), id: text().notNull(), name: text(), description: text(), owner: text(), kind: text(),
  itemCount: integer(), url: text(), syncedRun: integer(), syncedAt: epoch(), raw: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

export const listItems = pgTable("list_items", {
  ...owned(), listId: text().notNull(), venueId: text().notNull(), itemId: text(), note: text(), seenRun: integer(),
}, (t) => [primaryKey({ columns: [t.userId, t.listId, t.venueId] }), index().on(t.userId, t.venueId), memberRows]).enableRLS();

/** Lists this app owns on Foursquare: best-of per country / region / province, of the world, of my saved. */
export const managedLists = pgTable("managed_lists", {
  ...owned(), key: text().notNull(), listId: text(), title: text(), description: text(), kind: text(),
  cc: text(), region: text(), province: text(), itemCount: integer().default(0), updatedAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.key] }), memberRows]).enableRLS();

export const managedItems = pgTable("managed_items", {
  ...owned(), key: text().notNull(), venueId: text().notNull(), rank: integer(),
}, (t) => [primaryKey({ columns: [t.userId, t.key, t.venueId] }), memberRows]).enableRLS();

/** Which area every member place falls in (areas themselves are shared: boundaries are public data). */
export const venueAreas = pgTable("venue_areas", {
  ...owned(), venueId: text().notNull(), cc: text(), macro: text(), region: text(), province: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.venueId] }), index().on(t.userId, t.cc, t.region, t.province),
  memberRows]).enableRLS();

export const writes = pgTable("writes", {
  ...owned(), id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  ts: epoch(), action: text(), listId: text(), venueId: text(), status: text(), detail: text(),
}, (t) => [index().on(t.userId, t.id), memberRows]).enableRLS();

/** The sync's work list: idempotent tasks keyed (kind, key), run in priority order by the queue worker. */
export const tasks = pgTable("tasks", {
  ...owned(), id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  kind: text().notNull(), key: text().notNull(), grp: text().notNull(), priority: integer().notNull(),
  payload: text(), status: text().notNull(), attempts: integer().notNull().default(0),
  nextAt: doublePrecision().notNull().default(0), lastError: text(), runId: integer(), updatedAt: doublePrecision(),
}, (t) => [unique().on(t.userId, t.kind, t.key), index().on(t.userId, t.status, t.priority, t.nextAt),
  memberRows]).enableRLS();

export const apiCalls = pgTable("api_calls", {
  ...owned(), id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  ts: doublePrecision(), grp: text(), method: text(), path: text(), status: integer(), remaining: integer(), lim: integer(),
}, (t) => [index().on(t.userId, t.grp, t.ts), memberRows]).enableRLS();

export const rateState = pgTable("rate_state", {
  ...owned(), grp: text().notNull(), pausedUntil: doublePrecision(), lim: integer(), remaining: integer(),
  updated: doublePrecision(),
}, (t) => [primaryKey({ columns: [t.userId, t.grp] }), memberRows]).enableRLS();

/** People on your checkins, extracted once from the raw JSON: who was with you, who liked, who commented (n = how
 * many comments). Lets the Friends view aggregate with indexes instead of parsing every checkin. */
export const checkinPeople = pgTable("checkin_people", {
  ...owned(), checkinId: text().notNull(), kind: text().notNull(), personId: text().notNull(), first: text(), last: text(),
  createdAt: epoch(), n: integer().notNull().default(1),
}, (t) => [primaryKey({ columns: [t.userId, t.checkinId, t.kind, t.personId] }), index().on(t.userId, t.kind, t.personId),
  memberRows]).enableRLS();

/** The Swarm sticker on each checkin (indexed from the raw JSON). */
export const checkinStickers = pgTable("checkin_stickers", {
  ...owned(), checkinId: text().notNull(), stickerId: text().notNull(), createdAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.checkinId] }), index().on(t.userId, t.stickerId), memberRows]).enableRLS();

/** Foursquare collections beyond checkins and lists: kind = friend | tip | mayorship | photo | trip. */
export const fsqItems = pgTable("fsq_items", {
  ...owned(), kind: text().notNull(), id: text().notNull(), createdAt: epoch(), venueId: text(), raw: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.id] }), index().on(t.userId, t.kind, t.createdAt), memberRows]).enableRLS();

export const MEMBER_TABLES = ["kv", "venues", "categories", "checkins", "lists", "list_items", "managed_lists",
  "managed_items", "venue_areas", "writes", "tasks", "api_calls", "rate_state", "fsq_items", "checkin_people", "checkin_stickers", "venue_edits", "photo_labels"] as const;

// --------------------------------------------------------------------------------------- location layer ---
/** A phone or GPS tracker that sends points (OwnTracks, Overland, GPSLogger, Traccar, Home Assistant). Each has its own
 * revocable token, stored only as a SHA-256 hash, that can do one thing: add points. */
export const devices = pgTable("devices", {
  ...owned(), id: text().notNull(), name: text().notNull(), kind: text().notNull(),
  tokenHash: text().notNull().unique(), createdAt: epoch().notNull(), lastSeenAt: epoch(), revokedAt: epoch(), points: bigint({ mode: "number" }).default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

/** Recent raw points (the last days). Older months are compacted into Parquet on R2 (point_months) and removed here.
 * Raw points are always private: only places, visits and countries derived from them can count publicly. */
export const points = pgTable("points", {
  ...owned(), t: epoch().notNull(), lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
  acc: real(), alt: real(), speed: real(), src: text().notNull(), device: text(), flag: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.src, t.t] }), index().on(t.userId, t.t), memberRows]).enableRLS();

/** One Parquet file per member per month on R2: points/<member>/<yyyy-mm>.parquet. */
export const pointMonths = pgTable("point_months", {
  ...owned(), month: text().notNull(), key: text().notNull(), n: integer().notNull(), bytes: integer().notNull(),
  minT: epoch(), maxT: epoch(), updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.month] }), memberRows]).enableRLS();

/** Places whose surroundings are hidden from maps, replays, shares and exports (home, work). 500 m by default. */
export const privacyZones = pgTable("privacy_zones", {
  ...owned(), id: text().notNull(), name: text().notNull(), lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
  radiusM: integer().notNull().default(500),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

// ------------------------------------------------------------------------------------------- place reference ---
/**
 * The place reference: every country, region and city (and, over time, every place) with its identifiers and every
 * fact as a sourced claim. Shared and public, written only by the server. A place is keyed by its Wikidata item
 * ("Q142") when it has one; venues use "fsq:<venue id>".
 */
export const places = pgTable("places", {
  id: text().primaryKey(), kind: text().notNull(),           // country | region | city | venue
  name: text().notNull(), slug: text().notNull().unique(), parentId: text(), cc: text(), code: text(),   // ISO 3166-1 alpha-2 or 3166-2
  lat: doublePrecision(), lng: doublePrecision(), population: bigint({ mode: "number" }), updatedAt: epoch().notNull(),
}, (t) => [index().on(t.kind, t.cc), index().on(t.parentId)]);

/** Every identifier a place has in every source (Wikidata, GeoNames, OSM, ISO, Atlas Obscura…): the crosswalk that also
 * builds the link-outs. */
export const placeIds = pgTable("place_ids", {
  placeId: text().notNull(), scheme: text().notNull(), value: text().notNull(), sourceId: text().notNull(),
  firstSeen: epoch().notNull(), lastSeen: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.placeId, t.scheme, t.value] }), index().on(t.scheme, t.value)]);

/**
 * One fact about a place, exactly as one source states it: the value, the date it describes, the source's own record and
 * revision, when we retrieved it and under which licence. A newer statement from the same source supersedes the old one
 * (kept, with superseded_at), so every value on a page can show where it came from and how it changed. Members' own
 * facts are claims too (source "community", status pending until reviewed).
 */
export const claims = pgTable("claims", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  placeId: text().notNull(), property: text().notNull(), value: jsonb().notNull(), unit: text(), asOf: text(),
  sourceId: text().notNull(), sourceRef: text(), revision: text(), retrievedAt: epoch().notNull(), license: text(),
  rank: text().notNull().default("normal"),                  // preferred | normal | deprecated (Wikidata ranks)
  status: text().notNull().default("live"),                  // live | pending | rejected | hidden
  qualifiers: jsonb(), contributor: text(), supersededAt: epoch(),
}, (t) => [index().on(t.placeId, t.property), index().on(t.sourceId), index().on(t.status)]);

/** Who set a source's level (link, live, store) or purged it, when, and why. */
export const sourceLog = pgTable("source_log", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  sourceId: text().notNull(), action: text().notNull(), level: text(), by: text(), reason: text(), at: epoch().notNull(),
});

/** A member's linked OpenStreetMap or Wikidata account and their edit counts there: in total, and since they linked. */
export const contributorStats = pgTable("contributor_stats", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }), provider: text().notNull(),
  username: text().notNull(), total: integer().notNull().default(0), baseline: integer().notNull().default(0),
  linkedAt: epoch().notNull(), checkedAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.provider] })]);

/** What a member knows professionally (self-declared), so their contributions reach the right places and reviewers. */
export const expertise = pgTable("expertise", {
  userId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }),
  roles: text().array().notNull(), regions: text().array().notNull(), note: text(), link: text(), updatedAt: epoch().notNull(),
});

/** The last check of every outside link a place page shows (reference cards, sources): status, when, and redirects. */
export const linkChecks = pgTable("link_checks", {
  url: text().primaryKey(), sourceId: text().notNull(), status: integer(), finalUrl: text(), checkedAt: epoch(),
}, (t) => [index().on(t.sourceId), index().on(t.checkedAt)]);

/**
 * The mapping table: how every source's raw values become our canonical ones, so the data stays clean and consistent
 * (Wikidata's "Insular Oceania" is Oceania, "Kingdom of the Netherlands" displays as Netherlands, a ranking's "Czechia"
 * is Q213). Seeded from server/data/mappings.json (reviewed in git); administrators add or override rows. A raw value
 * a loader hasn't seen before is recorded with canonical = null, so it shows up as "needs mapping" instead of slipping in.
 */
export const valueMap = pgTable("value_map", {
  domain: text().notNull(), sourceId: text().notNull(), raw: text().notNull(),
  canonical: jsonb(), note: text(), origin: text().notNull().default("seed"),   // seed | admin | seen
  updatedBy: text(), updatedAt: epoch().notNull(), seen: integer().notNull().default(0),
}, (t) => [primaryKey({ columns: [t.domain, t.sourceId, t.raw] })]);


// ------------------------------------------------------------------------------------------------- circles ---
/**
 * Circles: our own, opt-in social graph. People connect by invitation or by request (both need the other person's
 * yes), or through an invite link the member shares themselves. Each member then places each connection in their own
 * circles, and each circle decides how much it sees. Nothing here depends on Foursquare: suggestions from the
 * Foursquare friend graph only start a request, so turning that graph off or purging it leaves every circle intact.
 * Server-owned: RLS on with no member policy, so only the server reads and writes these, always checking both people.
 */
export const circles = pgTable("circles", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  name: text().notNull(), kind: text().notNull().default("custom"),          // friends | close | family | custom | safety
  precision: text().notNull().default("city"),                                // none | country | city | place
  seesLists: boolean().notNull().default(false), seesTrips: boolean().notNull().default(false),
  location: text().notNull().default("off"),                                  // off | latest (latest check-in)
  tagApproval: text().notNull().default("default"),   // when someone in this circle adds you to a check-in: default | ask | auto | never
  position: integer().notNull().default(0), createdAt: epoch().notNull(),
}, (t) => [index().on(t.ownerId)]).enableRLS();

export const circleMembers = pgTable("circle_members", {
  circleId: text().notNull().references(() => circles.id, { onDelete: "cascade" }),
  memberId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }), addedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.circleId, t.memberId] }), index().on(t.memberId), index().on(t.ownerId)]).enableRLS();

/** One row per pair and direction asked. Accepted means connected both ways. */
export const connections = pgTable("connections", {
  id: text().primaryKey(),
  fromId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  toId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text().notNull(),                       // invite (into a circle of mine) | request (to see yours) | link
  via: text(),                                  // where the suggestion came from, e.g. "foursquare"; provenance only
  circleId: text().references(() => circles.id, { onDelete: "set null" }),    // the asker's circle for the other person
  state: text().notNull().default("pending"),   // pending | accepted | declined
  note: text(), createdAt: epoch().notNull(), decidedAt: epoch(),
}, (t) => [unique().on(t.fromId, t.toId), index().on(t.toId, t.state)]).enableRLS();

/** Invite links a member shares themselves (we never contact anyone). Only the token's hash is kept. */
export const inviteLinks = pgTable("invite_links", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  tokenHash: text().notNull().unique(), circleId: text().references(() => circles.id, { onDelete: "set null" }),
  label: text(), createdAt: epoch().notNull(), expiresAt: epoch().notNull(),
  maxUses: integer().notNull().default(1), uses: integer().notNull().default(0), revokedAt: epoch(),
}, (t) => [index().on(t.ownerId)]).enableRLS();

/** Check-ins a member made here and shared with some of their circles (or publicly). The check-in itself is an
 * ordinary row in their own history (id "ia_…"); this is the copy they chose to share, which circles read. */
export const sharedCheckins = pgTable("shared_checkins", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  t: epoch().notNull(), tz: integer(), venueId: text(), name: text().notNull(), lat: doublePrecision(), lng: doublePrecision(),
  city: text(), cc: text(), note: text(), circleIds: text().array().notNull().default(sql`'{}'::text[]`),
  public: boolean().notNull().default(false), createdAt: epoch().notNull(),
  apId: text(),                                       // its ActivityPub id, once federated
  withNames: text().array().notNull().default(sql`'{}'::text[]`),   // who was there, as the audience sees it: approved members and plain names
}, (t) => [index().on(t.ownerId, t.t)]).enableRLS();

/**
 * Check-ins with friends: who an author added to a check-in made here. A member is asked first unless their settings
 * (overall, or a circle of theirs the author is in) accept automatically; once approved, the check-in is copied into
 * their own history (copy_id) and their name shows to the check-in's audience. A plain name (someone without an
 * account) has no member and is shown as typed. Server-owned: RLS on with no member policy.
 */
export const checkinTags = pgTable("checkin_tags", {
  id: text().primaryKey(), checkinId: text().notNull(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  memberId: text().references(() => user.id, { onDelete: "cascade" }), name: text(),
  state: text().notNull(),                            // pending | approved | declined | removed
  auto: boolean().notNull().default(false), createdAt: epoch().notNull(), decidedAt: epoch(), copyId: text(),
}, (t) => [index().on(t.ownerId, t.checkinId), index().on(t.memberId, t.state)]).enableRLS();

// -------------------------------------------------------------------------------------------------- safety ---
/**
 * Safety: off until a member names an emergency circle (a circle of kind "safety"). A plan ("back by 6 from Half
 * Dome") alerts that circle if it isn't marked safe in time; SOS alerts it at once. Alerts carry an expiring link to the
 * member's last-seen page, every view of which is logged for the member. We never call emergency services.
 */
export const safetyPlans = pgTable("safety_plans", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  what: text().notNull(), place: text(), backBy: epoch().notNull(), graceMin: integer().notNull().default(30),
  state: text().notNull().default("open"),          // open | safe | alerted | cancelled
  createdAt: epoch().notNull(), closedAt: epoch(), alertedAt: epoch(),
}, (t) => [index().on(t.ownerId), index().on(t.state, t.backBy)]).enableRLS();

export const safetyLinks = pgTable("safety_links", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  tokenHash: text().notNull().unique(), reason: text().notNull(),   // sos | overdue
  planId: text().references(() => safetyPlans.id, { onDelete: "set null" }),
  createdAt: epoch().notNull(), expiresAt: epoch().notNull(), revokedAt: epoch(),
}, (t) => [index().on(t.ownerId)]).enableRLS();

/** Every view of a last-seen page: by a signed-in member of the circle, or through an alert link. */
export const safetyViews = pgTable("safety_views", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  viewerId: text().references(() => user.id, { onDelete: "set null" }), linkId: text(), at: epoch().notNull(),
}, (t) => [index().on(t.ownerId, t.at)]).enableRLS();

/** Reports from the emergency circle: "saw her at the trailhead at 9". */
export const safetyReports = pgTable("safety_reports", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  byId: text().notNull().references(() => user.id, { onDelete: "cascade" }), text: text().notNull(),
  seenAt: epoch(), lat: doublePrecision(), lng: doublePrecision(), createdAt: epoch().notNull(),
}, (t) => [index().on(t.ownerId, t.createdAt)]).enableRLS();

// ---------------------------------------------------------------------------------------------- federation ---
/**
 * ActivityPub, opt-in per member (only members with a public name). Our side: each member's signing keys (private keys
 * encrypted at rest), follows both ways (incoming ones need the member's approval), which circles approved remote
 * followers are in, the remote actors we know, posts from people our members follow, and Fedify's own cache.
 */
export const fedAccounts = pgTable("fed_accounts", {
  userId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }),
  enabled: boolean().notNull().default(false), keys: text(),     // encrypted JSON: [{ public, private }] JWKs (RSA, Ed25519)
  createdAt: epoch().notNull(), enabledAt: epoch(),
}).enableRLS();

export const remoteActors = pgTable("remote_actors", {
  id: text().primaryKey(),                           // the actor's URI
  handle: text(), name: text(), icon: text(), url: text(), summary: text(),
  inbox: text(), sharedInbox: text(), fetchedAt: epoch().notNull(),
}).enableRLS();

export const fedFollows = pgTable("fed_follows", {
  id: text().primaryKey(), localId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  remoteId: text().notNull(), direction: text().notNull(),    // in: they follow us · out: we follow them
  state: text().notNull().default("pending"),                 // pending | accepted | rejected
  activityId: text(), createdAt: epoch().notNull(), decidedAt: epoch(),
}, (t) => [unique().on(t.localId, t.remoteId, t.direction), index().on(t.remoteId)]).enableRLS();

export const circleRemoteMembers = pgTable("circle_remote_members", {
  circleId: text().notNull().references(() => circles.id, { onDelete: "cascade" }),
  actorId: text().notNull(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }), addedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.circleId, t.actorId] }), index().on(t.ownerId)]).enableRLS();

export const fedPosts = pgTable("fed_posts", {
  id: text().primaryKey(), actorId: text().notNull(), published: epoch().notNull(), text: text().notNull(), url: text(),
  placeName: text(), lat: doublePrecision(), lng: doublePrecision(),
  isPublic: boolean().notNull().default(false), recipients: text().array().notNull().default(sql`'{}'::text[]`),   // local members addressed
  receivedAt: epoch().notNull(),
}, (t) => [index().on(t.actorId, t.published)]).enableRLS();

export const fedKv = pgTable("fed_kv", {
  key: text().primaryKey(), value: jsonb(), expiresAt: epoch(),
}).enableRLS();

/** File imports into the location layer (Google Timeline, GPX, KML, GeoJSON, CSV, Arc). The browser parses the file and
 * sends points in numbered batches, so a huge export streams and can resume; points carry src "import:<id>". */
export const imports = pgTable("imports", {
  ...owned(), id: text().notNull(), kind: text().notNull(), name: text().notNull(), bytes: bigint({ mode: "number" }),
  state: text().notNull().default("running"),        // running | done | deleting | deleted
  total: integer(), received: integer().notNull().default(0), added: integer().notNull().default(0), cursor: integer().notNull().default(-1),
  firstT: epoch(), lastT: epoch(), createdAt: epoch().notNull(), finishedAt: epoch(), error: text(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

/** Visits: stays found in a member's points (at least 10 minutes within about 100 m), each matched to a place with a
 * confidence and a one-line reason. A member's correction wins and survives every rebuild. Private like points. */
export const visits = pgTable("visits", {
  ...owned(), id: text().notNull(), startT: epoch().notNull(), endT: epoch().notNull(), lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
  n: integer().notNull().default(0), venueId: text(), placeId: text(), name: text(), city: text(), cc: text(),
  confidence: real().notNull().default(0), reason: text().notNull(), source: text().notNull().default("points"),   // points | manual
  corrected: boolean().notNull().default(false), createdAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), index().on(t.userId, t.startT), memberRows]).enableRLS();

/** Linked photo libraries (Immich, PhotoPrism): originals stay where they are; we read each item's time and place into
 * points and keep a small thumbnail on R2. The library's API key is sealed at rest. */
export const photoSources = pgTable("photo_sources", {
  ...owned(), id: text().notNull(), kind: text().notNull(), baseUrl: text().notNull(), secret: text().notNull(),
  state: text().notNull().default("ok"), error: text(), items: integer().notNull().default(0), cursor: text(),
  createdAt: epoch().notNull(), syncedAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

export const photos = pgTable("photos", {
  ...owned(), sourceId: text().notNull(), remoteId: text().notNull(), takenAt: epoch().notNull(),
  lat: doublePrecision(), lng: doublePrecision(), city: text(), cc: text(), thumbKey: text(), openUrl: text(),
  duplicateOf: text(),   // "<source>/<remote>" of the same photo found earlier in another library or upload
}, (t) => [primaryKey({ columns: [t.userId, t.sourceId, t.remoteId] }), index().on(t.userId, t.takenAt), memberRows]).enableRLS();
// ---------------------------------------------------------------------------------------------------- plan ---
/**
 * Themed tours. Built-in tours are defined in code (server/features/tourdefs.ts) over the collections, Wikidata and a
 * few curated routes; members make their own (or fork a built-in one) and may publish them. Server-owned: RLS on with
 * no member policy, so only the server reads and writes these, checking the owner.
 */
export const tours = pgTable("tours", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  title: text().notNull(), blurb: text(), ordered: boolean().notNull().default(false), isPublic: boolean().notNull().default(false),
  forkedFrom: text(), createdAt: epoch().notNull(), updatedAt: epoch().notNull(),
}, (t) => [index().on(t.ownerId), index().on(t.isPublic)]).enableRLS();

/** The stops of open-data tours (tour_id = the built-in tour's key, rebuilt from Wikidata) and of members' own tours. */
export const tourStops = pgTable("tour_stops", {
  tourId: text().notNull(), id: text().notNull(), ord: integer().notNull().default(0), name: text().notNull(), cc: text(), state: text(),
  lat: doublePrecision().notNull(), lng: doublePrecision().notNull(), r: doublePrecision().notNull().default(1), ref: text(), note: text(), meta: jsonb(),
}, (t) => [primaryKey({ columns: [t.tourId, t.id] })]).enableRLS();

/** Tours a member started (and finished), and the stops they ticked off by hand. Visits from check-ins and imports tick
 * themselves and aren't stored here. */
export const tourProgress = pgTable("tour_progress", {
  ...owned(), tourId: text().notNull(), startedAt: epoch().notNull(), finishedAt: epoch(),
}, (t) => [primaryKey({ columns: [t.userId, t.tourId] }), memberRows]).enableRLS();

export const tourTicks = pgTable("tour_ticks", {
  ...owned(), tourId: text().notNull(), stopId: text().notNull(), at: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.tourId, t.stopId] }), memberRows]).enableRLS();

/**
 * Planned trips: a destination and dates, an agenda of days and a checklist, alone or with people from the planner's
 * circles. Shared between members, so server-owned (RLS on, no member policy): every read and write checks that the
 * member is on the trip.
 */
export const plannedTrips = pgTable("planned_trips", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  title: text().notNull(), destination: text(), placeId: text(), startDate: text(), endDate: text(), days: integer().notNull(),
  origin: jsonb(),                                   // { plan: id } | { tour: id }: what it was made from
  createdAt: epoch().notNull(), updatedAt: epoch().notNull(),
}, (t) => [index().on(t.ownerId)]).enableRLS();

export const tripMembers = pgTable("trip_members", {
  tripId: text().notNull().references(() => plannedTrips.id, { onDelete: "cascade" }),
  memberId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  role: text().notNull().default("editor"),          // owner | editor
  addedBy: text(), addedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.tripId, t.memberId] }), index().on(t.memberId)]).enableRLS();

/** One line of the agenda: a stop or a note on a day (day 0 holds ideas not yet placed). */
export const tripItems = pgTable("trip_items", {
  id: text().primaryKey(), tripId: text().notNull().references(() => plannedTrips.id, { onDelete: "cascade" }),
  day: integer().notNull().default(0), position: integer().notNull().default(0), kind: text().notNull().default("stop"),   // stop | note | travel
  name: text().notNull(), lat: doublePrecision(), lng: doublePrecision(), time: text(), note: text(), ref: text(),
  votes: text().array().notNull().default(sql`'{}'::text[]`),
  addedBy: text(), updatedBy: text(), updatedAt: epoch().notNull(),
}, (t) => [index().on(t.tripId, t.day, t.position)]).enableRLS();

/** The trip's checklist: packing, bookings and anything else, ticked by whoever does it. */
export const tripChecks = pgTable("trip_checks", {
  id: text().primaryKey(), tripId: text().notNull().references(() => plannedTrips.id, { onDelete: "cascade" }),
  list: text().notNull().default("todo"),            // packing | bookings | todo
  text: text().notNull(), done: boolean().notNull().default(false), doneBy: text(), doneAt: epoch(), position: integer().notNull().default(0),
  addedBy: text(), updatedAt: epoch().notNull(),
}, (t) => [index().on(t.tripId, t.list, t.position)]).enableRLS();

/** Checkins per calendar month (local time) and city, per approved member: the community's seasons, served only as
 * aggregates above a minimum number of explorers. */
export const userCityMonths = pgTable("user_city_months", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  cc: text().notNull(), city: text().notNull(), months: integer().array().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.cc, t.city] }), index().on(t.cc, t.city)]);
// ------------------------------------------------------------------------------------------ place boundaries ---
/**
 * The outline of a neighbourhood or city, from an open source whose licence lets us keep it (Who's On First, per the
 * geometry's own source). Simplified for the page map; `license` is the geometry's own licence, and a row with no
 * geometry records that we looked and could not keep it (a share-alike or unknown source), so it isn't fetched again
 * until it's due. Shared and public, written only by the server.
 */
export const placeShapes = pgTable("place_shapes", {
  placeId: text().primaryKey(), sourceId: text().notNull(), sourceRef: text(), geometry: jsonb(), license: text(), note: text(),
  w: doublePrecision(), s: doublePrecision(), e: doublePrecision(), n: doublePrecision(), points: integer(), retrievedAt: epoch().notNull(),
}).enableRLS();
// ------------------------------------------------------------------------------------------------- content ---
/**
 * Content overrides, edited in Admin › Content: the data files, the public text files, site pages, email templates and
 * images. Every save is a new version (never updated in place), so any two can be compared and any one restored; the
 * newest version of a key is what the site uses, and a "reset" version means "back to the file in the repository".
 * Text lives here; images live in the primary bucket (content/…) and only their key is kept. Server-owned: no member policy.
 */
export const contentVersions = pgTable("content_versions", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  key: text().notNull(), version: integer().notNull(),
  action: text().notNull(),                          // save | upload | revert | reset
  body: text(),                                      // text content (null for images and resets)
  objectKey: text(),                                 // images: where the bytes are in the primary bucket
  contentType: text().notNull(), bytes: integer().notNull().default(0), sha256: text(),
  width: integer(), height: integer(),               // images
  revertOf: integer(),                               // revert: the version it restored
  authorId: text(), author: text(), reason: text().notNull(), createdAt: epoch().notNull(),
}, (t) => [unique().on(t.key, t.version)]).enableRLS();
// ------------------------------------------------------------------------------------------ location, part 2 ---
/** Named areas on a member's own map (a gym, a neighbourhood, the cabin): a circle that counts the visits inside it.
 * Not privacy zones: areas show things, zones hide them. Private like points. */
export const locationAreas = pgTable("location_areas", {
  ...owned(), id: text().notNull(), name: text().notNull(), lat: doublePrecision().notNull(), lng: doublePrecision().notNull(),
  radiusM: integer().notNull().default(250), createdAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

/** What's held out of community counts and why: impossible travel (points and check-ins) and mass check-ins at one
 * moment. Nothing here is deleted from the member's own history; it only stays out of leaderboards, place counts,
 * community favourites and published stats. kind = point | checkin; ref = "<source>@<day>" for points (n per day),
 * the check-in id for check-ins. */
export const heldOut = pgTable("held_out", {
  ...owned(), kind: text().notNull(), ref: text().notNull(), reason: text().notNull(), n: integer().notNull().default(1),
  at: epoch(), detail: text(), updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.kind, t.ref, t.reason] }), memberRows]).enableRLS();

// ------------------------------------------------------------------------------------------------- plan, part 2 ---
/** Each traveller's own settings on a group trip: the dates that work for them (shared with the trip on purpose, so
 * the planner can propose dates; nobody's calendar is ever read) and whether their check-ins during the trip tick the
 * shared agenda. Server-owned like the trip: every read and write checks the member is on it. */
export const tripPrefs = pgTable("trip_prefs", {
  tripId: text().notNull().references(() => plannedTrips.id, { onDelete: "cascade" }),
  memberId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  available: jsonb().notNull().default(sql`'[]'::jsonb`),   // [{ from: "2027-05-01", to: "2027-05-09" }]
  shareTicks: boolean().notNull().default(true), updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.tripId, t.memberId] })]).enableRLS();

/** A read-only link to a planned trip (the agenda's places and times, never who's going or what they share): how the
 * planner brings a friend on another server, by sending the link themselves. Only a hash of the token is kept. */
export const tripLinks = pgTable("trip_links", {
  tokenHash: text().primaryKey(), tripId: text().notNull().references(() => plannedTrips.id, { onDelete: "cascade" }),
  createdBy: text().notNull().references(() => user.id, { onDelete: "cascade" }), createdAt: epoch().notNull(), revokedAt: epoch(),
}, (t) => [index().on(t.tripId)]).enableRLS();

/** A member's own holidays (time off), private: used only to suggest when they could travel. */
export const memberHolidays = pgTable("member_holidays", {
  ...owned(), id: text().notNull(), startDate: text().notNull(), endDate: text().notNull(), label: text(), createdAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] }), memberRows]).enableRLS();

// ------------------------------------------------------------------------------------------ designations ---
/**
 * The world's designated places in one index (docs/specs/world.md, "Wonders and collections"): UNESCO World Heritage
 * (by category, with the sites in danger), the Tentative List, Biosphere Reserves and Global Geoparks, the world's park
 * systems, and long-distance trails and scenic routes. One row per place and designation, written in bulk by the world
 * loaders (server/features/world.ts) beside the sourced claims they assert, so landing pages, counts and members'
 * progress read one small table. Every place here also has a page (places). Shared and public, written only by the server.
 */
export const designations = pgTable("designations", {
  kind: text().notNull(),                            // unesco | tentative | biosphere | geopark | park | trail
  placeId: text().notNull(),
  category: text(),                                  // unesco: cultural | natural | mixed; park: its system; trail: its type
  name: text().notNull(), slug: text().notNull(), cc: text(), ccs: text().array(),
  lat: doublePrecision(), lng: doublePrecision(), r: doublePrecision().notNull(),   // match radius in km
  points: jsonb(),                                   // more [lat, lng] pairs: a serial site's parts, a trail's ends
  ref: text(),                                       // the designation's own id (World Heritage id) where it has one
  year: integer(), danger: boolean().notNull().default(false), notability: integer(), meta: jsonb(),
  updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.kind, t.placeId] }), index().on(t.kind, t.category), index().on(t.cc)]).enableRLS();

/**
 * Designations that ended: a World Heritage site taken off the List, a site that left the List in Danger, a Biosphere
 * Reserve withdrawn, a Geopark that lost its status, a Tentative List entry withdrawn. One row per place, designation and
 * end, with why where Wikidata says (end cause, P1534) and how we know. Kept apart from designations so nothing that
 * counts visits or lists current sites can pick them up. Shared and public, written only by the server.
 */
export const designationHistory = pgTable("designation_history", {
  kind: text().notNull(),                            // unesco | danger | tentative | biosphere | geopark
  placeId: text().notNull(),
  ended: text().notNull(),                           // the end date as Wikidata gives it (a year or a full date)
  name: text().notNull(), slug: text().notNull(), cc: text(), lat: doublePrecision(), lng: doublePrecision(),
  started: integer(),                                // the year it began, where known
  cause: text(),                                     // why it ended, in words (the end cause's label)
  causeId: text(),                                   // the end cause's Wikidata item
  how: text().notNull(),                             // ended statement (P582 on the designation) or dissolved (P576)
  current: boolean().notNull().default(false),       // it holds the designation again now (re-inscribed, back in danger)
  updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.kind, t.placeId, t.ended] }), index().on(t.kind), index().on(t.cc)]).enableRLS();

/**
 * Edits we propose to Wikidata (docs/specs/contributing.md): drafted by the monthly audit from Wikidata's own data, or
 * entered by an administrator from an official page, approved one by one in Admin, then made by our bot account. Only
 * facts we may give away go here (never OpenStreetMap or a link-only source's data). Server-owned.
 */
export const wikidataEdits = pgTable("wikidata_edits", {
  id: text().primaryKey(),                           // a hash of the target and the edits, so a redraft is the same row
  kind: text().notNull(),                            // designation (add a missing statement) | new_site (create an item)
  target: text(),                                    // the Wikidata item, or null for a new one
  title: text().notNull(),                           // what it does, in words, for the reviewer
  edits: jsonb().notNull(),                          // [{ property, value, reference }] or the new item's data
  why: text().notNull(),                             // how the audit found it, or who entered it from what
  state: text().notNull().default("draft"),          // draft | approved | done | rejected | failed
  note: text(), result: jsonb(),                     // the reviewer's note; Wikidata's answer (revision, new id) or the error
  createdAt: epoch().notNull(), decidedAt: epoch(), decidedBy: text(), doneAt: epoch(),
}, (t) => [index().on(t.state)]).enableRLS();

/** Publishing: a member's journey (one of their trips, as a frozen public snapshot) with its story, reviewed by an
 * editor before anyone else sees it. Server-owned (RLS on, no member policy): every call checks the owner or editor. */
export const publications = pgTable("publications", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  tripId: text().notNull(), slug: text().notNull().unique(),
  title: text().notNull(), summary: text(), body: text(),                    // the member's own words (Markdown)
  options: jsonb().notNull().default({}),                                    // { route, places, photos, precision: day | month }
  snapshot: jsonb(),                                                         // the public content, frozen at submission
  ai: jsonb(),                                                               // the last AI draft and its sources
  state: text().notNull().default("draft"),                                  // draft | submitted | changes | approved | declined | unpublished
  note: text(),                                                              // the editor's last note to the member
  createdAt: epoch().notNull(), updatedAt: epoch().notNull(), submittedAt: epoch(), publishedAt: epoch(),
  unpublishedAt: epoch(), correctedAt: epoch(), correction: text(),
}, (t) => [index().on(t.ownerId), index().on(t.state), unique().on(t.ownerId, t.tripId)]).enableRLS();

/** The review log: every submission, decision, correction and unpublish, with who and when (the editorial KPIs). */
export const publicationEvents = pgTable("publication_events", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  publicationId: text().notNull().references(() => publications.id, { onDelete: "cascade" }),
  at: epoch().notNull(), actorId: text(), action: text().notNull(), note: text(),   // submit | approve | changes | decline | correct | unpublish | report | fixed
}, (t) => [index().on(t.publicationId), index().on(t.at)]).enableRLS();

/** Errors readers report on a published page, until an editor closes them. */
export const publicationReports = pgTable("publication_reports", {
  id: text().primaryKey(), publicationId: text().notNull().references(() => publications.id, { onDelete: "cascade" }),
  at: epoch().notNull(), text: text().notNull(), state: text().notNull().default("open"),   // open | fixed | dismissed
  closedAt: epoch(), closedBy: text(), note: text(),
}, (t) => [index().on(t.publicationId), index().on(t.state)]).enableRLS();

/** Members the administrator named as editors (the administrator always is one). */
export const editors = pgTable("editors", {
  userId: text().primaryKey().references(() => user.id, { onDelete: "cascade" }), addedAt: epoch().notNull(), addedBy: text(),
}).enableRLS();

/** Newsletter subscribers: double opt-in (pending until the emailed link is used), one-click unsubscribe. Only the
 * address, how it joined and its state are kept; the token is stored as a hash. Server-owned. */
export const newsletterSubscribers = pgTable("newsletter_subscribers", {
  id: text().primaryKey(), email: text().notNull().unique(), userId: text().references(() => user.id, { onDelete: "set null" }),
  state: text().notNull().default("pending"),                 // pending | confirmed | unsubscribed
  tokenHash: text().notNull().unique(), source: text().notNull().default("public"),   // public | account
  createdAt: epoch().notNull(), confirmedAt: epoch(), unsubscribedAt: epoch(),
}, (t) => [index().on(t.state), index().on(t.userId)]).enableRLS();

/** Newsletter issues: drafted by an editor from published journeys, sent only when an editor approves it. */
export const newsletterIssues = pgTable("newsletter_issues", {
  id: text().primaryKey(), subject: text().notNull(), intro: text().notNull().default(""),
  items: jsonb().notNull().default([]),                       // [{ slug }] published journeys, in order
  state: text().notNull().default("draft"),                   // draft | sent
  createdBy: text(), createdAt: epoch().notNull(), updatedAt: epoch().notNull(),
  sentBy: text(), sentAt: epoch(), sentCount: integer().notNull().default(0), failedCount: integer().notNull().default(0),
}, (t) => [index().on(t.state)]).enableRLS();

/** A member's photo labels that rules couldn't give: their own choice, or an AI label they asked for. Keyed by the
 * photo ("fsq:<photo id>" or "lib:<source>/<remote id>"). */
export const photoLabels = pgTable("photo_labels", {
  ...owned(), photoKey: text().notNull(), kind: text().notNull(), method: text().notNull(),   // you | ai
  updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.photoKey] }), memberRows]).enableRLS();

/** Public privacy incidents (anything shown beyond its audience or inside a privacy zone), kept by the administrator:
 * what happened, when it was found and fixed, and why. Server-owned. */
export const privacyIncidents = pgTable("privacy_incidents", {
  id: text().primaryKey(), at: epoch().notNull(), what: text().notNull(), affected: integer(), cause: text(),
  fixedAt: epoch(), createdBy: text(),
}).enableRLS();

/** Accuracy checks the administrator makes on their own data (duplicates merged, trips found): one row per item checked. */
export const kpiAudits = pgTable("kpi_audits", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  kind: text().notNull(), item: text().notNull(), correct: boolean().notNull(), at: epoch().notNull(), by: text(),   // duplicates | trips
}, (t) => [unique().on(t.kind, t.item), index().on(t.kind, t.at)]).enableRLS();

/**
 * A member's API keys for the external API (/api/external/v1): read-only access to their own places for their other
 * apps. Only the SHA-256 hash is kept; the key is shown once. Each key says what it may read and how precisely.
 * Server-owned: RLS on with no member policy.
 */
/**
 * A developer's app on the external API: what its credentials belong to, and how it signs members in (OAuth 2.1 with
 * PKCE). Its life: development (only its owner's own data) → review (asked to be approved) → approved (any member may
 * connect it), or rejected (back to development, with a note) and suspended (every credential stops). Verified apps are
 * on the administrator's allowlist and say so on the consent screen and in the gallery. Server-owned.
 */
export const apps = pgTable("apps", {
  id: text().primaryKey(), ownerId: text().notNull().references(() => user.id, { onDelete: "cascade" }), name: text().notNull(),
  description: text(), website: text(), createdAt: epoch().notNull(),
  clientId: text().unique(), secretHash: text(),                                  // OAuth: public id; secret only for apps with a server
  redirectUris: text().array().notNull().default(sql`'{}'::text[]`),
  state: text().notNull().default("development"),                                 // development | review | approved | rejected | suspended
  verified: boolean().notNull().default(false),                                   // on the administrator's allowlist
  gallery: boolean().notNull().default(false),                                    // listed in the app gallery (approved apps only)
  tagline: text(), category: text(), logoUrl: text(), caseStudy: text(),         // gallery listing; caseStudy: a page slug
  rateLimit: integer(),                                                           // requests an hour per credential; null: the default
  reviewNote: text(), requestedAt: epoch(), reviewedAt: epoch(), reviewedBy: text(),
  privacyUrl: text(), termsUrl: text(),                                           // required before review: members read them on the consent screen
  guidelinesAcceptedAt: epoch(), guidelinesVersion: text(),                       // the developer accepted the app guidelines and terms (this version)
}, (t) => [index().on(t.ownerId), index().on(t.state)]).enableRLS();

/** A change an app proposes to a member's data (a place's details, a check-in's note or time). Nothing changes until the
 * member accepts it in Account › Suggestions; the app hears the answer as a proposal.decided webhook. Server-owned. */
export const proposals = pgTable("proposals", {
  id: text().primaryKey(), userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  appId: text().references(() => apps.id, { onDelete: "cascade" }), kind: text().notNull(),         // place | checkin
  targetId: text().notNull(), changes: jsonb().notNull(), note: text(), state: text().notNull().default("pending"),   // pending | accepted | declined
  createdAt: epoch().notNull(), decidedAt: epoch(),
}, (t) => [index().on(t.userId, t.state), index().on(t.appId)]).enableRLS();

/** A POST's answer, kept 24 hours under its Idempotency-Key, so a retried request returns the first answer instead of acting twice. */
export const apiIdempotency = pgTable("api_idempotency", {
  credentialId: text().notNull(), key: text().notNull(), status: integer().notNull(), body: jsonb().notNull(), fingerprint: text().notNull(),
  createdAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.credentialId, t.key] }), index().on(t.createdAt)]).enableRLS();

/** A member's consent to an app (OAuth): its scopes and precision, and the refresh token's hash. Revoking it ends the
 * app's access to that member at once. Server-owned. */
export const oauthGrants = pgTable("oauth_grants", {
  id: text().primaryKey(), appId: text().notNull().references(() => apps.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  scopes: text().array().notNull(), precision: text().notNull().default("exact"),
  refreshHash: text().notNull().unique(), createdAt: epoch().notNull(), lastUsedAt: epoch(), revokedAt: epoch(),
}, (t) => [index().on(t.userId), index().on(t.appId)]).enableRLS();

/** Refresh tokens already swapped: one presented again means it was copied, and its grant ends. Server-owned. */
export const oauthRefreshUsed = pgTable("oauth_refresh_used", {
  hash: text().primaryKey(), grantId: text().notNull(), at: epoch().notNull(),
}).enableRLS();

/** One-time authorization codes (10 minutes, PKCE S256). Server-owned. */
export const oauthCodes = pgTable("oauth_codes", {
  hash: text().primaryKey(), appId: text().notNull().references(() => apps.id, { onDelete: "cascade" }),
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }), redirectUri: text().notNull(), challenge: text().notNull(),
  scopes: text().array().notNull(), precision: text().notNull(), expiresAt: epoch().notNull(), usedAt: epoch(),
}).enableRLS();

/** API usage per day, app, operation and status: what the analytics read. `app_id` '' is the open API. Server-owned. */
export const apiUsage = pgTable("api_usage", {
  day: text().notNull(), appId: text().notNull(), op: text().notNull(), status: integer().notNull(),
  n: integer().notNull(), ms: bigint({ mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.day, t.appId, t.op, t.status] })]).enableRLS();

/** The last requests per app, for the dashboard's request log (kept 7 days). No bodies, no query values. Server-owned. */
export const apiRequests = pgTable("api_requests", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), appId: text().notNull(), keyId: text(),
  at: epoch().notNull(), method: text().notNull(), path: text().notNull(), op: text().notNull(), status: integer().notNull(),
  ms: integer().notNull(), error: text(),
}, (t) => [index().on(t.appId, t.at)]).enableRLS();

/** Webhook endpoints: signed deliveries (Standard Webhooks) of the events they subscribe to. An endpoint belongs to an app
 * (app_id: its developer's servers) or to a member (user_id: the member's own site, "live updates to your site"), never
 * both. Server-owned. */
export const webhooks = pgTable("webhooks", {
  id: text().primaryKey(), appId: text().references(() => apps.id, { onDelete: "cascade" }),
  userId: text().references(() => user.id, { onDelete: "cascade" }), url: text().notNull(),
  secret: text().notNull(),                                                       // sealed (features/seal.ts)
  events: text().array().notNull(), active: boolean().notNull().default(true), createdAt: epoch().notNull(),
  lastStatus: integer(), lastAt: epoch(), failures: integer().notNull().default(0),
}, (t) => [index().on(t.appId), index().on(t.userId),
  check("webhooks_one_owner", sql`(${t.appId} is null) <> (${t.userId} is null)`)]).enableRLS();

export const webhookDeliveries = pgTable("webhook_deliveries", {
  id: text().primaryKey(), webhookId: text().notNull().references(() => webhooks.id, { onDelete: "cascade" }), appId: text(),
  userId: text(), event: text().notNull(), payload: jsonb().notNull(), attempts: integer().notNull().default(0),
  state: text().notNull().default("pending"),                                     // pending | delivered | failed
  responseCode: integer(), responseBody: text(), ms: integer(), nextAt: epoch(), createdAt: epoch().notNull(), deliveredAt: epoch(),
}, (t) => [index().on(t.state, t.nextAt), index().on(t.webhookId, t.createdAt)]).enableRLS();

export const apiKeys = pgTable("api_keys", {
  id: text().primaryKey(), userId: text().notNull().references(() => user.id, { onDelete: "cascade" }), name: text().notNull(),
  appId: text().references(() => apps.id, { onDelete: "cascade" }),
  kind: text().notNull().default("key"),                                      // key (made by the member) | oauth (an access token, an hour)
  grantId: text(), expiresAt: epoch(),
  hash: text().notNull().unique(), hint: text().notNull(),                    // the key's last four characters, to tell keys apart
  scopes: text().array().notNull(),                                           // see SCOPES in features/extapi.ts
  precision: text().notNull().default("exact"),                               // exact | city (no coordinates or addresses)
  createdAt: epoch().notNull(), lastUsedAt: epoch(), revokedAt: epoch(),
}, (t) => [index().on(t.userId)]).enableRLS();

// ------------------------------------------------------------------------------------------------ profiles ---
/**
 * Who sees each part of a member's profile page (/users/<username>): public, signed-in members, chosen circles (none listed:
 * every circle, each capped by that circle's own settings) or only the member. A missing row is the part's default
 * (features/profile.ts BLOCKS). Owner-only through the API; read by the server to render a profile.
 */
export const profileBlocks = pgTable("profile_blocks", {
  userId: text().notNull().references(() => user.id, { onDelete: "cascade" }),
  block: text().notNull(), audience: text().notNull(),           // public | members | circles | me
  circleIds: text().array(),                                     // circles audience: these circles only (null: every circle)
  updatedAt: epoch().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.block] })]).enableRLS();

/** Usernames a member gave up: old links to /users/<old> keep working, and nobody else can take the name for a year. */
export const handleRedirects = pgTable("handle_redirects", {
  handle: text().primaryKey(), userId: text().notNull().references(() => user.id, { onDelete: "cascade" }), createdAt: epoch().notNull(),
}, (t) => [index().on(t.userId)]).enableRLS();

