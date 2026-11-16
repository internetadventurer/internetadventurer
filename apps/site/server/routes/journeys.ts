/** Next journeys: the top 50 regions to explore, and the trip planner (plan, save, list, delete). Publishing is in lists.ts. */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { queryRows } from "../db/client.js";
import { kvGet, kvSet, nowInt } from "../db/kv.js";
import * as journeys from "../features/journeys.js";
import * as tripplan from "../features/tripplan.js";
import { homeOf, member, regionsFor } from "./helpers.js";
import type { Env } from "./types.js";

const MAX_PLANS = 30;

const planInput = async (c: Context<Env>) => {
  const b = await c.req.json<{ days?: number; start?: string | null }>().catch(() => ({} as any));
  const days = Number(b.days);
  if (!Number.isFinite(days) || days < tripplan.MIN_DAYS || days > tripplan.MAX_DAYS)
    throw new HTTPException(400, { message: `Pick between ${tripplan.MIN_DAYS} days and 6 months` });
  return { days, start: typeof b.start === "string" && b.start ? b.start : null };
};

/** Lists the app keeps on Foursquare for journeys and plans: key → url and item count. */
const journeyLists = async (tx: any, like: string) => new Map((await queryRows(tx, sql`select m.key, m.item_count, l.url from managed_lists m
  left join lists l on l.id = m.list_id where m.key like ${like}`)).map((r) => [r.key as string, r]));

export function journeyRoutes() {
  const app = new Hono<Env>();
  app.get("/api/v1/journeys", (c) => member(c, async (tx, uid) => {
    const all = await regionsFor(uid, tx);
    const regions = journeys.top50(all);
    // one transaction = one connection: queries run one after another (never Promise.all on tx)
    const plans = await kvGet<Record<string, any>>(tx, "journey_plans", {}), sel = await kvGet<any>(tx, "publish_selection");
    const lists = await journeyLists(tx, "journey:%");
    const continents = Object.fromEntries(Object.keys(journeys.CONTINENTS).map((x) => [x, regions.filter((r) => r.continent === x).length]));
    return c.json({ continents, total: all.length, regions: regions.map((r) => { const l: any = lists.get(`journey:${r.id}`);
      return { ...r, plan: plans?.[r.id] ? { selected: Array.isArray(sel) && sel.includes(`journey:${r.id}`), url: l?.url ?? null,
        published: l?.item_count ?? 0 } : null }; }) });
  }));

  // a route of a given length through the ranked regions, every leg and stop explained
  app.post("/api/v1/journeys/plan", (c) => member(c, async (tx, uid) => {
    const input = await planInput(c);
    try { return c.json({ input, plan: tripplan.plan(await regionsFor(uid, tx), input, await homeOf(tx)) }); }
    catch (e: any) { throw new HTTPException(409, { message: String(e?.message ?? e) }); }
  }));
  app.get("/api/v1/journeys/plans", (c) => member(c, async (tx) => {
    const plans = await kvGet<Record<string, any>>(tx, "trip_plans", {}), pub = await kvGet<Record<string, any>>(tx, "journey_plans", {});
    const lists = await journeyLists(tx, "journey:trip-%");
    return c.json({ plans: Object.values(plans ?? {}).sort((a: any, b: any) => b.created - a.created).map((p: any) => {
      const l: any = lists.get(`journey:trip-${p.id}`);
      return { ...p, list: pub?.[`trip-${p.id}`] ? { url: l?.url ?? null, published: l?.item_count ?? 0 } : null }; }) });
  }));
  app.post("/api/v1/journeys/plans", (c) => member(c, async (tx, uid) => {
    const input = await planInput(c);
    const plans = (await kvGet<Record<string, any>>(tx, "trip_plans")) ?? {};
    if (Object.keys(plans).length >= MAX_PLANS) throw new HTTPException(400, { message: `You have ${MAX_PLANS} saved plans; delete one first` });
    const plan = tripplan.plan(await regionsFor(uid, tx), input, await homeOf(tx));
    const id = createHash("sha1").update(`${nowInt()}:${Math.random()}`).digest("hex").slice(0, 10);
    plans[id] = { id, created: nowInt(), input, plan };
    await kvSet(tx, "trip_plans", plans);
    return c.json(plans[id]);
  }));
  app.delete("/api/v1/journeys/plans/:id", (c) => member(c, async (tx) => {
    const plans = (await kvGet<Record<string, any>>(tx, "trip_plans")) ?? {};
    delete plans[c.req.param("id")];
    await kvSet(tx, "trip_plans", plans);
    return c.json({ ok: true });
  }));
  return app;
}
