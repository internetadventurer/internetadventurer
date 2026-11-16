/**
 * Lists on the member's Foursquare account: the best-of selection, one-click opt-in lists (Your story, Next journeys,
 * saved trip plans), re-creating and re-indexing. Writing happens in the sync; these routes only plan it.
 */
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, withMember, type Tx } from "../db/client.js";
import { kvGet, kvSet } from "../db/kv.js";
import { user } from "../db/schema.js";
import * as story from "../features/story.js";
import * as publish from "../sync/publish.js";
import { wake } from "../sync/queue.js";
import { enqueue, listsSynced } from "../sync/tasks.js";
import { reindexLists, syncWrites } from "../sync/worker.js";
import { getUser, regionsFor } from "./helpers.js";
import type { Env } from "./types.js";

const WRITES_OFF = "Turn on 'Save & publish on my Foursquare account' first.";
const KEEP_NOTE = "The list stays on Foursquare; it just won't be updated any more.";
async function listsReady(tx: Tx) { return Boolean(await kvGet(tx, "run_complete")) || listsSynced(tx); }
async function requireWrites(uid: string) {
  if (!(await getUser(uid))?.allowWrites) throw new HTTPException(403, { message: WRITES_OFF });
}

export async function listCandidates(uid: string) {
  return withMember(uid, async (tx) => {
    const ready = await listsReady(tx), sel = await kvGet<publish.Selection>(tx, "publish_selection");
    return { ready, selection: sel, lists: ready ? await publish.candidates(tx, sel) : [] };
  });
}

/** Remember which lists to publish and plan them now; the sync does the writing. Opt-in keys (story, journeys)
 * survive a change of the best-of selection. */
export async function dispatchLists(uid: string, body: any) {
  const scopes = body?.scopes;
  if (scopes !== "all" && !Array.isArray(scopes)) throw new HTTPException(400, { message: 'scopes must be "all" or a list such as ["world", "top", "country:JP"]' });
  await requireWrites(uid);
  const out = await withMember(uid, async (tx) => {
    await syncWrites(tx, true);
    if (!(await listsReady(tx))) throw new HTTPException(409, { message: "Your first sync hasn't finished reading your lists yet. Try again once it has." });
    const prev = await kvGet<publish.Selection>(tx, "publish_selection");
    const keep = Array.isArray(prev) ? prev.filter((k) => k.startsWith("story:") || k.startsWith("journey:")) : [];
    const picked = scopes === "all" ? ["all"] : scopes.map(String);
    const merged = [...new Set([...picked, ...keep])].sort();
    const sel: publish.Selection = merged.length === 1 && merged[0] === "all" ? "all" : merged;
    const selection = sel === "all" || sel.length ? sel : null;
    await kvSet(tx, "publish_selection", selection);
    if (selection) await publish.plan(tx, selection);
    await kvSet(tx, "last_plan_at", Date.now() / 1000);
    const [{ n }] = (await tx.execute(sql`select count(*) n from tasks where kind in ('ml_ensure','ml_add','ml_remove') and status = 'pending'`)).rows as any[];
    return { selection, queued: n as number };
  });
  await db().update(user).set({ syncState: "running", syncMessage: `${out.queued.toLocaleString("en-US")} list updates queued` }).where(eq(user.id, uid));
  await wake(uid);
  return out;
}

/** Add one opt-in list to the member's selection, keeping everything else, and plan it. */
async function select(uid: string, key: string) {
  const cur = await withMember(uid, (tx) => kvGet<publish.Selection>(tx, "publish_selection"));
  return dispatchLists(uid, { scopes: cur === "all" ? ["all", key] : [...new Set([...(cur ?? []), key])] });
}
/** Stop updating one opt-in list (it stays on Foursquare). */
async function unselect(uid: string, key: string) {
  await withMember(uid, async (tx) => {
    const cur = await kvGet<publish.Selection>(tx, "publish_selection");
    if (Array.isArray(cur)) await kvSet(tx, "publish_selection", cur.filter((k) => k !== key));
  });
  return { ok: true, note: KEEP_NOTE };
}

/** Save a journey-like plan for publishing, and queue matching its must-sees to Foursquare venues (Places search). */
async function savePlan(tx: Tx, id: string, plan: { title: string; description: string; stops: any[]; venues: string[] }) {
  const plans = (await kvGet<Record<string, any>>(tx, "journey_plans")) ?? {};
  plans[id] = { title: plan.title.slice(0, 80), description: plan.description.slice(0, 300), sites: plan.stops.map((s) => s.collections[0]), venues: plan.venues };
  await kvSet(tx, "journey_plans", plans);
  const known = new Set((await tx.execute(sql`select collection || '|' || site_id k from site_venues`)).rows.map((x: any) => x.k));
  for (const s of plan.stops) {
    const c0 = s.collections[0];
    // still unmatched: (re)try, even if an earlier try was skipped while paid calls were off (a stored match costs nothing)
    if (!known.has(`${c0.collection}|${c0.id}`)) await enqueue(tx, "site_resolve", `${c0.collection}|${c0.id}`,
      { collection: c0.collection, id: c0.id, name: s.name, lat: s.lat, lng: s.lng, r: 2 }, { force: true });
  }
  return plans[id];
}

/** Delete the app's lists on the member's account and rebuild their selection from scratch. */
export async function recreateLists(uid: string) {
  await requireWrites(uid);
  const out = await withMember(uid, async (tx) => {
    await syncWrites(tx, true);
    return { deleting: await publish.recreate(tx), selection: await kvGet(tx, "publish_selection") };
  });
  await db().update(user).set({ syncState: "running", syncMessage: `Deleting ${out.deleting} lists, then rebuilding` }).where(eq(user.id, uid));
  await wake(uid);
  return out;
}

export function listRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  app.get("/api/v1/lists/publish", async (c) => c.json(await listCandidates(uid(c))));
  app.post("/api/v1/lists/publish", async (c) => c.json(await dispatchLists(uid(c), await c.req.json())));
  app.post("/api/v1/lists/recreate", async (c) => c.json(await recreateLists(uid(c))));
  // re-read every followed/created/saved/liked list from Foursquare and re-score favorites once they land
  app.post("/api/v1/lists/reindex", async (c) => c.json(await reindexLists(uid(c))));

  // Your story: proposed personal lists, published one by one
  app.post("/api/v1/story/lists/:key/publish", async (c) => {
    if (!(c.req.param("key") in story.STORY_LISTS)) throw new HTTPException(404, { message: "No such list" });
    return c.json(await select(uid(c), `story:${c.req.param("key")}`));
  });
  app.delete("/api/v1/story/lists/:key/publish", async (c) => c.json(await unselect(uid(c), `story:${c.req.param("key")}`)));

  // a saved trip plan: every must-see on the route, then places to eat and stay
  app.post("/api/v1/journeys/plans/:id/publish", async (c) => {
    const id = c.req.param("id");
    await requireWrites(uid(c));
    await withMember(uid(c), async (tx) => {
      const p = ((await kvGet<Record<string, any>>(tx, "trip_plans")) ?? {})[id];
      if (!p) throw new HTTPException(404, { message: "No saved plan with that id" });
      await savePlan(tx, `trip-${id}`, { title: `Trip plan: ${p.plan.title}`, description: `${p.plan.days} days · ${p.plan.legs.map((l: any) => l.where).join(" → ")}.`,
        stops: p.plan.legs.flatMap((l: any) => l.stops), venues: p.plan.legs.flatMap((l: any) => [...l.eat, ...l.stay]).map((x: any) => x.id) });
    });
    return c.json(await select(uid(c), `journey:trip-${id}`));
  });
  // a recommended region
  app.post("/api/v1/journeys/:id/publish", async (c) => {
    const id = c.req.param("id");
    await requireWrites(uid(c));
    const plan = await withMember(uid(c), async (tx) => {
      const r = (await regionsFor(uid(c), tx)).find((x) => x.id === id);
      if (!r) throw new HTTPException(404, { message: "That journey isn't in your recommendations any more" });
      return savePlan(tx, id, { title: `Next journey: ${r.where}`, stops: r.stops, venues: [...r.eat, ...r.stay].map((x: any) => x.id),
        description: `${r.days} days · ${r.stops.map((s: any) => s.name).slice(0, 8).join(" → ")}${r.stops.length > 8 ? " …" : ""}.` });
    });
    return c.json({ ...(await select(uid(c), `journey:${id}`)), plan });
  });
  app.delete("/api/v1/journeys/:id/publish", async (c) => c.json(await unselect(uid(c), `journey:${c.req.param("id")}`)));
  return app;
}
