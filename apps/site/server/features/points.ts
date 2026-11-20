/**
 * The location layer's write side: devices, tracker protocols, ingest, privacy zones and the trust check.
 *
 * Points arrive from open trackers with a per-device token (stored only as a SHA-256 hash) that can do one thing: add
 * points. They land in the `points` table (recent days); a scheduled job in the points function compacts older months
 * into Parquet on R2 (see points-history.ts). Raw points are always private; only places, visits and countries derived
 * from them can ever count publicly.
 *
 * Protocols (each tracker posts its own shape; every one maps to { t, lat, lng, acc?, alt?, speed? }):
 *   owntracks   POST JSON {_type:"location", lat, lon, tst, acc, alt, vel}; replies [] (OwnTracks HTTP mode)
 *   overland    POST {locations:[GeoJSON Feature]} with properties.timestamp; replies {result:"ok"}
 *   gpslogger   GET or POST ?lat=&lon=&time= (ISO) or &timestamp= (seconds) &acc=&alt=&spd=
 *   traccar     GET or POST OsmAnd protocol ?lat=&lon=&timestamp=&accuracy=&altitude=&speed= (knots)
 *   homeassistant  POST JSON {latitude, longitude, gps_accuracy, altitude, speed, timestamp}
 *   points      POST {points:[{t, lat, lng, acc, alt, speed}]}: our own format and the mobile apps'
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, queryRows, withMember } from "../db/client.js";
import { devices, points, privacyZones } from "../db/schema.js";
import { recordPoints } from "./trust.js";

export const KINDS = ["owntracks", "overland", "gpslogger", "traccar", "homeassistant", "points"] as const;
export type Kind = (typeof KINDS)[number];
export type Point = { t: number; lat: number; lng: number; acc?: number | null; alt?: number | null; speed?: number | null };

/** Farther than any airliner between two points means a bad fix or abuse: held out of derived counts, never deleted. */
const MAX_KMH = 1200;
/** How far back and forward a point's time may be: trackers that were offline send late batches with their own times. */
const OLDEST = Date.UTC(1990, 0, 1) / 1000, SKEW = 600;
const MAX_BATCH = 5000;

const nowS = () => Math.floor(Date.now() / 1000);
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const num = (v: unknown) => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
/** Seconds since the epoch from seconds, milliseconds or an ISO date. */
function seconds(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = num(v);
  if (n != null) return Math.floor(n > 1e12 ? n / 1000 : n);
  const ms = Date.parse(String(v));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}
const valid = (p: Point) => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0)
  && p.t >= OLDEST && p.t <= nowS() + SKEW;

/** Turn one tracker's request into points. `q` is the query string, `b` the parsed body (if any). */
export function parse(kind: Kind, q: Record<string, string>, b: any): Point[] {
  const one = (o: Record<string, any>, lat: string, lng: string, t: string[], extra: { acc?: string; alt?: string; speed?: string; knots?: boolean } = {}): Point | null => {
    const la = num(o[lat]), ln = num(o[lng]);
    const tt = t.map((k) => seconds(o[k])).find((x) => x != null) ?? nowS();
    if (la == null || ln == null) return null;
    const sp = extra.speed ? num(o[extra.speed]) : null;
    return { t: tt, lat: la, lng: ln, acc: extra.acc ? num(o[extra.acc]) : null, alt: extra.alt ? num(o[extra.alt]) : null,
      speed: sp == null ? null : extra.knots ? sp * 0.514444 : sp };
  };
  const list = (xs: (Point | null)[]) => xs.filter((p): p is Point => p != null && valid(p)).slice(0, MAX_BATCH);
  switch (kind) {
    case "owntracks": {
      const arr = Array.isArray(b) ? b : [b];
      return list(arr.filter((x) => x && x._type === "location").map((x) => one(x, "lat", "lon", ["tst"], { acc: "acc", alt: "alt", speed: "vel" }))
        .map((p) => p && p.speed != null ? { ...p, speed: p.speed / 3.6 } : p));   // OwnTracks sends km/h
    }
    case "overland":
      return list(((b?.locations ?? []) as any[]).map((f) => {
        const [lng, lat] = f?.geometry?.coordinates ?? [];
        const pr = f?.properties ?? {};
        return one({ lat, lng, ...pr }, "lat", "lng", ["timestamp"], { acc: "horizontal_accuracy", alt: "altitude", speed: "speed" });
      }));
    case "gpslogger": return list([one({ ...q, ...(b && typeof b === "object" ? b : {}) }, "lat", "lon", ["time", "timestamp"], { acc: "acc", alt: "alt", speed: "spd" })]);
    case "traccar": return list([one({ ...q, ...(b && typeof b === "object" ? b : {}) }, "lat", "lon", ["timestamp"], { acc: "accuracy", alt: "altitude", speed: "speed", knots: true })]);
    case "homeassistant": {
      const arr = Array.isArray(b) ? b : [b];
      return list(arr.map((x) => x && one(x, "latitude", "longitude", ["timestamp", "time"], { acc: "gps_accuracy", alt: "altitude", speed: "speed" })));
    }
    case "points": return list(((b?.points ?? []) as any[]).map((x) => x && one(x, "lat", "lng", ["t", "time", "timestamp"], { acc: "acc", alt: "alt", speed: "speed" })));
  }
}

/** What each tracker expects back on success. */
export const reply = (kind: Kind) => kind === "owntracks" ? [] : kind === "overland" ? { result: "ok" } : { ok: true };

/** Great-circle distance in kilometres. */
function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Mark points that would need faster-than-flight travel from their neighbour in time. Late offline batches keep their own
 * times, so they pass whenever the travel between them is possible. */
function flagImpossible<T extends Point & { flag?: string | null }>(ps: T[]): T[] {
  const s = [...ps].sort((a, b) => a.t - b.t);
  let last: T | null = null;
  for (const p of s) {
    if (last) {
      const hours = Math.max(p.t - last.t, 1) / 3600;
      if (km(last, p) / hours > MAX_KMH && km(last, p) > 50) { p.flag = "impossible_travel"; continue; }
    }
    last = p;
  }
  return s;
}

// ------------------------------------------------------------------------------------------------ devices
/** A new device and its token (shown once). The token is `iad_` + 32 random bytes; only its hash is kept. */
export async function addDevice(uid: string, name: string, kind: Kind) {
  const token = `iad_${randomBytes(32).toString("base64url")}`;
  const id = randomBytes(6).toString("hex");
  await withMember(uid, (tx) => tx.insert(devices).values({ userId: uid, id, name: name.slice(0, 60) || kind, kind, tokenHash: hash(token), createdAt: nowS() }));
  return { id, name, kind, token };
}
export const listDevices = (uid: string) => withMember(uid, (tx) => queryRows(tx, sql`select id, name, kind, created_at, last_seen_at, revoked_at,
  points from devices where user_id = ${uid} order by created_at desc`));
export const revokeDevice = (uid: string, id: string) => withMember(uid, (tx) =>
  tx.update(devices).set({ revokedAt: nowS() }).where(and(eq(devices.userId, uid), eq(devices.id, id), isNull(devices.revokedAt))).returning({ id: devices.id }));

/** The member and device a token belongs to, or null (unknown or revoked). */
export async function deviceFor(token: string | null | undefined) {
  if (!token || !token.startsWith("iad_") || token.length > 100) return null;
  const [d] = await queryRows<{ user_id: string; id: string; kind: string }>(db(),
    sql`select user_id, id, kind from devices where token_hash = ${hash(token)} and revoked_at is null limit 1`);
  return d ?? null;
}

/** The token from wherever a tracker puts it: a Bearer header, Basic auth's password (OwnTracks), or ?token= / ?api_key=. */
export function tokenOf(header: (k: string) => string | undefined, q: Record<string, string>) {
  const a = header("authorization") ?? "";
  if (/^bearer /i.test(a)) return a.slice(7).trim();
  if (/^basic /i.test(a)) {
    try { const [, pw] = Buffer.from(a.slice(6), "base64").toString().split(":"); return pw?.trim() || null; } catch { return null; }
  }
  return header("x-api-key") ?? q.token ?? q.api_key ?? q.id ?? null;   // Traccar's OsmAnd protocol only has ?id=
}

// ------------------------------------------------------------------------------------------------- ingest
/** Store a batch for one member: deduplicated by (source, time), flagged for impossible travel against the points around it. */
export async function ingest(uid: string, src: string, device: string | null, ps: Point[]) {
  if (!ps.length) return { added: 0, flagged: 0 };
  const lo = Math.min(...ps.map((p) => p.t)) - 6 * 3600, hi = Math.max(...ps.map((p) => p.t)) + 6 * 3600;
  return withMember(uid, async (tx) => {
    const around = await queryRows<Point & { flag: string | null }>(tx, sql`select t, lat, lng, flag from points
      where user_id = ${uid} and t between ${lo} and ${hi} and flag is null order by t`);
    const mine = ps.map((p) => ({ ...p, flag: null as string | null, mine: true }));
    const checked = flagImpossible([...around.map((p) => ({ ...p, mine: false })), ...mine]).filter((p: any) => p.mine);
    const rows = checked.map((p) => ({ userId: uid, t: p.t, lat: p.lat, lng: p.lng, acc: p.acc ?? null, alt: p.alt ?? null,
      speed: p.speed ?? null, src, device, flag: p.flag ?? null }));
    let added = 0;
    const flagged: number[] = [];
    for (let i = 0; i < rows.length; i += 1000) {
      const r = await tx.insert(points).values(rows.slice(i, i + 1000)).onConflictDoNothing().returning({ t: points.t, flag: points.flag });
      added += r.length;
      for (const x of r) if (x.flag) flagged.push(Number(x.t));
    }
    // held out of community counts, never deleted: the member sees why on their Account page
    await recordPoints(tx, src, flagged);
    if (device) await tx.update(devices).set({ lastSeenAt: nowS(), points: sql`coalesce(${devices.points}, 0) + ${added}` })
      .where(and(eq(devices.userId, uid), eq(devices.id, device)));
    return { added, flagged: rows.filter((r) => r.flag).length };
  }).then(async (r) => {
    if (r.added) await import("./webhooks.js").then((w) => w.emit(uid, "location.added",
      { added: r.added, from: Math.min(...ps.map((p) => p.t)), to: Math.max(...ps.map((p) => p.t)), source: src })).catch(() => 0);
    return r;
  });
}

// -------------------------------------------------------------------------------------------- privacy zones
export const listZones = (uid: string) => withMember(uid, (tx) => queryRows(tx, sql`select id, name, lat, lng, radius_m from privacy_zones where user_id = ${uid} order by name`));
export async function addZone(uid: string, z: { name: string; lat: number; lng: number; radius_m?: number }) {
  const id = randomBytes(6).toString("hex"), radiusM = Math.round(Math.min(Math.max(z.radius_m ?? 500, 100), 5000));
  await withMember(uid, (tx) => tx.insert(privacyZones).values({ userId: uid, id, name: z.name.slice(0, 40) || "Private place", lat: z.lat, lng: z.lng, radiusM }));
  return { id, name: z.name, lat: z.lat, lng: z.lng, radius_m: radiusM };
}
export const removeZone = (uid: string, id: string) => withMember(uid, (tx) => tx.delete(privacyZones).where(and(eq(privacyZones.userId, uid), eq(privacyZones.id, id))));
/** Drop points inside any zone (maps, replays, shares and exports all pass through this). */
export function hide<T extends { lat: number; lng: number }>(ps: T[], zones: { lat: number; lng: number; radius_m: number }[]) {
  return zones.length ? ps.filter((p) => zones.every((z) => km(p, z) * 1000 > z.radius_m)) : ps;
}

/** Recent points (the table, not yet compacted) in a time range. */
export const recent = (uid: string, from: number, to: number, limit = 50_000) => withMember(uid, (tx) => queryRows<Point & { src: string; flag: string | null }>(tx,
  sql`select t, lat, lng, acc, alt, speed, src, flag from points where user_id = ${uid} and t between ${from} and ${to} order by t limit ${limit}`));
