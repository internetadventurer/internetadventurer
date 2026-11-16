/** Foursquare v2 client with persistent, per-group hourly rate limiting (10% buffer). Rate limits never sleep:
 * they surface as RateLimited so the worker re-queues the task for when the window reopens. */
import { sql } from "drizzle-orm";
import { withMember, type Tx } from "../db/client.js";
import { now } from "../db/kv.js";
import { DEFAULT_LIMIT, fsq, GROUP_LIMITS, RATE_BUFFER } from "../env.js";

export class AuthError extends Error {}
export class RateLimited extends Error {
  grp: string;
  until: number;
  constructor(grp: string, until: number) {
    super(`rate limited on ${grp} until ${new Date(until * 1000).toISOString().slice(11, 19)} UTC`);
    this.grp = grp; this.until = until;
  }
}
export class ApiError extends Error {
  status: number;
  errorType: string;
  detail: string;
  retryable: boolean;
  constructor(status: number, errorType: string, detail: string, retryable: boolean) {
    super(`${status} ${errorType}: ${detail}`);
    this.status = status; this.errorType = errorType; this.detail = detail; this.retryable = retryable;
  }
}

const groupOf = (path: string) => path.replace(/^\/+/, "").split("/")[0];

type GroupRate = { group: string; limit: number; budget: number; used: number; remaining: number | null;
  paused_until: number | null; wait: number; updated: number | null };

/** Every group's window in one query: limit (learned from Foursquare's headers, else our default), the budget we
 * allow ourselves (limit minus the buffer), calls in the rolling hour, an explicit pause, and how long until the
 * next call may go (the moment enough old calls leave the window). */
export async function rateSnapshot(tx: Tx, groups?: string[], t = now()): Promise<GroupRate[]> {
  const names = groups ?? [...new Set([...Object.keys(GROUP_LIMITS),
    ...((await tx.execute(sql`select distinct grp from rate_state union select distinct grp from api_calls where ts > ${t - 3600}`)).rows as any[]).map((r) => r.grp)])];
  const defaults = Object.fromEntries(names.map((g) => [g, GROUP_LIMITS[g] ?? DEFAULT_LIMIT]));
  const rows = (await tx.execute(sql`
    with g as (
      select d.key grp, greatest(1, coalesce(nullif(rs.lim, 0), d.value::int)) lim, rs.paused_until, rs.remaining, rs.updated
      from json_each_text(${JSON.stringify(defaults)}::json) d left join rate_state rs on rs.grp = d.key),
    b as (select g.*, greatest(1, floor(g.lim * ${1 - RATE_BUFFER}::float8))::int budget from g),
    c as (select grp, ts, row_number() over (partition by grp order by ts desc) rn
          from api_calls where ts > ${t - 3600}::float8 and grp in (select grp from b))
    select b.*, (select count(*) from c where c.grp = b.grp)::int used,
      (select ts from c where c.grp = b.grp and c.rn = b.budget) cutoff
    from b order by b.grp`)).rows as any[];
  return rows.map((r) => {
    const paused = r.paused_until && r.paused_until > t ? r.paused_until : null;
    // at budget: wait for the budget-th most recent call to age out of the hour
    const wait = paused ? paused - t : r.used < r.budget ? 0 : Math.max(1, r.cutoff ? r.cutoff + 3600 - t : 60);
    return { group: r.grp, limit: r.lim, budget: r.budget, used: r.used, remaining: r.remaining, paused_until: paused,
      wait: Math.round(wait), updated: r.updated };
  });
}

/** Rate windows live in their own short transactions, so a task that fails (and rolls back) still counts its calls. */
class RateLimiter {
  private uid: string;
  constructor(uid: string) { this.uid = uid; }
  private q<T>(fn: (tx: Tx) => Promise<T>) { return withMember(this.uid, fn); }

  /** Seconds until a call in `grp` may go (0 = now). One query. */
  async waitSeconds(grp: string): Promise<number> {
    return this.q(async (tx) => (await rateSnapshot(tx, [grp]))[0].wait);
  }

  /** Log the call and what Foursquare's headers say about the window, in one statement. */
  async record(grp: string, method: string, path: string, status: number, remaining: number | null,
               lim: number | null, reset: number | null): Promise<void> {
    const t = now();
    const paused = remaining != null && lim && remaining <= lim * RATE_BUFFER ? (reset ?? t + 3600) : null;
    await this.q((tx) => tx.execute(sql`
      with call as (insert into api_calls(ts, grp, method, path, status, remaining, lim)
        values (${t}, ${grp}, ${method}, ${path}, ${status}, ${remaining}, ${lim}))
      insert into rate_state(grp, paused_until, lim, remaining, updated)
      values (${grp}, ${paused}, ${lim}, ${remaining}, ${t})
      on conflict (user_id, grp) do update set paused_until = excluded.paused_until,
        lim = coalesce(excluded.lim, rate_state.lim), remaining = excluded.remaining, updated = excluded.updated`));
  }

  async pause(grp: string, until: number): Promise<void> {
    await this.q((tx) => tx.execute(sql`insert into rate_state(grp, paused_until, updated) values (${grp}, ${until}, ${now()})
      on conflict (user_id, grp) do update set paused_until = excluded.paused_until, updated = excluded.updated`));
  }

  /** Keep a day of call records: the rolling hour drives limits, the rest feeds the administrator's drill-down. */
  async prune(): Promise<void> {
    await this.q((tx) => tx.execute(sql`delete from api_calls where ts < ${now() - CALL_HISTORY}`));
  }
}

export const CALL_HISTORY = 26 * 3600;

const PRO_FIELDS = "fsq_place_id,name,latitude,longitude,location,categories,website,date_closed";
const PLACE_FIELDS = "fsq_place_id,name,latitude,longitude,location,categories,rating,stats,price,website,date_closed";

/** Places API place → the v2 venue fields upsertVenue reads (missing fields stay as they were). */
export function fromPlace(p: any): any {
  const loc = p.location ?? {};
  return {
    id: p.fsq_place_id ?? p.fsq_id, name: p.name,
    location: { lat: p.latitude ?? p.geocodes?.main?.latitude, lng: p.longitude ?? p.geocodes?.main?.longitude,
      address: loc.address, city: loc.locality, state: loc.region, postalCode: loc.postcode, cc: loc.country },
    categories: (p.categories ?? []).map((c: any, i: number) => ({ id: c.fsq_category_id ?? c.id, name: c.name, primary: i === 0 })),
    rating: p.rating, ratingSignals: p.stats?.total_ratings, price: p.price != null ? { tier: p.price } : undefined,
    stats: p.stats ? { tipCount: p.stats.total_tips } : undefined, url: p.website, closed: p.date_closed ? true : undefined,
    source: "places-api",
  };
}

const int = (h: string | null) => (h != null && /^\d+$/.test(h) ? Number(h) : null);

export class FsqClient {
  readonly limiter: RateLimiter;
  private token: string;
  constructor(token: string, uid: string) {
    this.token = token;
    this.limiter = new RateLimiter(uid);
  }

  private async gate(grp: string) {
    const w = await this.limiter.waitSeconds(grp);
    if (w > 0) throw new RateLimited(grp, now() + w);
  }

  /** GET a public JSON document (boundary data), paced under the polite 'geo' group. null on 404. */
  async fetchJson(url: string): Promise<any | null> {
    await this.gate("geo");
    let r: Response;
    try {   // a descriptive User-Agent is required by OpenStreetMap's usage policy
      r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000),
        headers: { "User-Agent": "InternetAdventurer/1.0 (+https://internetadventurer.com)", Accept: "application/json" } });
    } catch (e) {
      throw new ApiError(0, "network", String(e), true);
    }
    await this.limiter.record("geo", "GET", new URL(url).host, r.status, null, null, null);
    if (r.status === 404) return null;
    if (r.status >= 500 || r.status === 429) throw new ApiError(r.status, "geo", (await r.text()).slice(0, 100), true);
    if (r.status >= 400) throw new ApiError(r.status, "geo", `${url} -> ${r.status}`, false);
    return r.json();
  }

  /** A place's full details. The member's own token first (free); when that is rate-limited or out of premium quota
   * (402/429), `paid` may supply it instead (the shared paid store, which pays at most once per place: see
   * features/paidplaces.ts). paid returning undefined means "not allowed now": the member's error stands. */
  async venue(id: string, paid?: (id: string) => Promise<any | null | undefined>): Promise<{ venue: any | null; via: "user" | "places" }> {
    let first: unknown;
    try {
      return { venue: (await this.request("GET", `venues/${encodeURIComponent(id)}`)).venue ?? null, via: "user" };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { venue: null, via: "user" };
      const limited = e instanceof RateLimited || (e instanceof ApiError && (e.status === 402 || e.status === 429));
      if (!limited || !paid) throw e;
      first = e;
    }
    let p: any;
    try {
      p = await paid(id);
    } catch (e) {
      throw e instanceof RateLimited && first instanceof Error ? first : e;   // both limited: report the member's own wait
    }
    if (p === undefined) throw first;   // paid calls not allowed now: wait for the member's own quota
    return { venue: p ? fromPlace(p) : null, via: "places" };
  }

  /** Places search, best rated first, Pro fields only (no rating/stats: those are Premium and billed). The list order is
   * the signal. Returns the Places API results in rank order. Paid: only call through features/paidplaces.ts. */
  async searchPlaces(params: { ll: string; radius?: number; categories?: string; limit?: number; query?: string }): Promise<any[]> {
    const p = await this.places("places/search", { ll: params.ll, radius: String(params.radius ?? 15000), sort: params.query ? "RELEVANCE" : "RATING",
      limit: String(params.limit ?? 50), fields: PRO_FIELDS, ...(params.categories ? { fsq_category_ids: params.categories } : {}),
      ...(params.query ? { query: params.query } : {}) });
    return (p?.results ?? []).filter((x: any) => x.fsq_place_id ?? x.fsq_id);   // as received: callers store, then map with fromPlace
  }

  /** One place's Premium details (rating, stats, price) with the service key, as received. null when it doesn't exist. */
  async placeDetails(id: string): Promise<any | null> {
    return this.places(`places/${encodeURIComponent(id)}`, { fields: PLACE_FIELDS });
  }

  /** GET on the Places API with the service key (Bearer), paced under its own 'places' group. null on 404. */
  private async places(path: string, params: Record<string, string> = {}): Promise<any | null> {
    await this.gate("places");
    const url = new URL(`${fsq.placesBase()}/${path}`);
    url.search = new URLSearchParams(params).toString();
    let r: Response;
    try {
      r = await fetch(url, { headers: { Authorization: `Bearer ${fsq.placesKey()}`, "X-Places-Api-Version": fsq.placesVersion,
        Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new ApiError(0, "network", String(e), true);
    }
    const remaining = int(r.headers.get("X-RateLimit-Remaining")), lim = int(r.headers.get("X-RateLimit-Limit"));
    const reset = int(r.headers.get("X-RateLimit-Reset"));
    await this.limiter.record("places", "GET", `places:${path.split("/")[0]}`, r.status, remaining, lim, reset);
    if (r.status === 404) return null;
    if (r.status === 429) {
      const until = reset ?? now() + 3600;
      await this.limiter.pause("places", until);
      throw new RateLimited("places", until);
    }
    if (r.status >= 500) throw new ApiError(r.status, "places_server_error", (await r.text()).slice(0, 200), true);
    if (r.status >= 400) throw new ApiError(r.status, "places_error", (await r.text()).slice(0, 200), false);
    return r.json();
  }

  async request(method: "GET" | "POST", path: string, params: Record<string, unknown> = {}): Promise<any> {
    const grp = groupOf(path);
    await this.gate(grp);
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
    const auth = { oauth_token: this.token, v: fsq.version };
    const url = new URL(`${fsq.apiBase()}/${path.replace(/^\/+/, "")}`);
    let r: Response;
    try {
      if (method === "GET") {
        url.search = new URLSearchParams({ ...clean, ...auth }).toString();
        r = await fetch(url, { headers: { "Accept-Language": "en" }, signal: AbortSignal.timeout(60_000) });
      } else {
        url.search = new URLSearchParams(auth).toString();
        r = await fetch(url, { method: "POST", headers: { "Accept-Language": "en" },
          body: new URLSearchParams(clean), signal: AbortSignal.timeout(60_000) });
      }
    } catch (e) {
      throw new ApiError(0, "network", String(e), true);
    }
    const remaining = int(r.headers.get("X-RateLimit-Remaining"));
    const lim = int(r.headers.get("X-RateLimit-Limit"));
    const reset = int(r.headers.get("X-RateLimit-Reset"));
    await this.limiter.record(grp, method, path, r.status, remaining, lim, reset);
    const text = await r.text();
    let body: any = {};
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    const etype: string = body?.meta?.errorType ?? "";
    const detail: string = body?.meta?.errorDetail ?? text.slice(0, 200);
    // out of hourly quota: Foursquare sometimes answers 402/403 instead of 429 once X-RateLimit-Remaining hits 0
    const exhausted = remaining === 0 && (r.status === 402 || r.status === 403);
    if (exhausted || ((r.status === 403 || r.status === 429) && (etype.includes("rate_limit") || etype.includes("quota") || r.status === 429))) {
      const until = reset ?? now() + 3600;
      await this.limiter.pause(grp, until);
      throw new RateLimited(grp, until);
    }
    if (r.status === 401 || etype === "invalid_auth") throw new AuthError(detail);
    if (r.status === 402) throw new ApiError(402, etype || "payment_required", detail, false);
    if (r.status >= 500) throw new ApiError(r.status, etype || "server_error", detail, true);
    if (r.status >= 400) throw new ApiError(r.status, etype, detail, false);
    return body?.response ?? {};
  }
}
