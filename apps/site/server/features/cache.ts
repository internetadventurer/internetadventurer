/**
 * Vercel Runtime Cache for shared, read-mostly results (community pages, public profiles), tagged so a member's
 * stats refresh clears them. Outside Vercel a small in-process map stands in.
 */
import { getCache } from "@vercel/functions";
import { env } from "../env.js";
import { effectsNow } from "./costs.js";

const COMMUNITY_TAG = "community";
/** Bigger values are served uncached rather than sent to the runtime cache to be refused (413). */
const MAX_BYTES = 2_000_000;
const local = new Map<string, { until: number; value: unknown; tags: string[] }>();
const onVercel = () => Boolean(env("VERCEL"));

async function cached<T>(key: string, ttl: number, tags: string[], fn: () => Promise<T>): Promise<T> {
  if (onVercel()) {
    const cache = getCache();
    const hit = (await cache.get(key)) as T | undefined;
    if (hit !== undefined && hit !== null) return hit;
    const value = await fn();
    if (JSON.stringify(value ?? null).length > MAX_BYTES) return value;
    try { await cache.set(key, value as any, { ttl, tags }); } catch (e: any) {   // unavailable: serve uncached
      console.warn(`runtime cache set ${key.split(":")[0]} skipped:`, e?.message ?? e);
    }
    return value;
  }
  const hit = local.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const value = await fn();
  local.set(key, { until: Date.now() + ttl * 1000, value, tags });
  return value;
}

async function expire(tags: string[]): Promise<void> {
  if (onVercel()) { await getCache().expireTag(tags); return; }
  for (const [k, v] of local) if (v.tags.some((t) => tags.includes(t))) local.delete(k);
}

// low-cost and minimal modes hold shared results longer (fewer database reads)
export const communityCached = <T>(key: string, fn: () => Promise<T>, ttl = 300) => cached(`community:${key}`, Math.round(ttl * effectsNow().cacheScale), [COMMUNITY_TAG], fn);
export const invalidateCommunity = () => expire([COMMUNITY_TAG]);

/** Per-member derived data (e.g. the ranked best places), keyed by the caller on a version so a change is a new key. */
export const memberCached = <T>(uid: string, key: string, fn: () => Promise<T>, ttl = 900) =>
  cached(`member:${uid}:${key}`, ttl, [`member:${uid}`], fn);
