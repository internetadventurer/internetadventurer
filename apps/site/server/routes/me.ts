/** Your story (eras, homes, favourites, trends, how you compare) and your Swarm stickers. */
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { isApproved } from "../auth.js";
import { db, withMember } from "../db/client.js";
import { kvGet } from "../db/kv.js";
import { user } from "../db/schema.js";
import { communityCached } from "../features/cache.js";
import * as story from "../features/story.js";
import type * as publish from "../sync/publish.js";
import { getUser } from "./helpers.js";
import type { Env } from "./types.js";
import * as progress from "../features/progress.js";

export function meRoutes() {
  const app = new Hono<Env>();
  // Swarm stickers are retired (our badges replace them); members keep their own in their archive export
  app.get("/api/v1/stickers", (c) => c.json({ detail: "Swarm stickers are retired; see your badges." }, 410));
  // your milestones, explorer level and badges (always yours to see; the community sees them only if you opt in)
  app.get("/api/v1/progress", async (c) => c.json(await progress.forMember(c.get("user").id)));

  app.get("/api/v1/story", async (c) => {
    const uid = c.get("user").id, u = await getUser(uid);
    return c.json(await withMember(uid, async (tx) => {
      const s = await story.cached(tx);
      const sel = await kvGet<publish.Selection>(tx, "publish_selection");
      const published = new Map((await tx.execute(sql`select m.key, m.list_id, m.item_count, l.url from managed_lists m
        left join lists l on l.id = m.list_id where m.key like 'story:%'`)).rows.map((r: any) => [r.key, r]));
      const lists = Object.entries(story.STORY_LISTS).map(([k, meta]) => {
        const p: any = published.get(`story:${k}`) ?? {};
        return { key: k, ...meta, places: s.lists[k as story.StoryListKey],
          selected: Array.isArray(sel) && sel.includes(`story:${k}`), list_id: p.list_id ?? null, url: p.url ?? null, published: p.item_count ?? 0 };
      });
      return { ...s, lists, writes: Boolean(u?.allowWrites) };
    }));
  });
  app.get("/api/v1/story/community", async (c) => {
    const uid = c.get("user").id;
    const s = await withMember(uid, (tx) => story.cached(tx));
    return c.json(await communityCached(`story:${uid}`, () => story.community(uid, s), 900));
  });
  app.get("/api/v1/story/compare/:handle", async (c) => {
    const uid = c.get("user").id, handle = c.req.param("handle");
    const [o] = await db().select({ id: user.id, handle: user.handle, name: user.name, image: user.image, isPublic: user.isPublic,
      role: user.role, banned: user.banned }).from(user).where(eq(user.handle, handle)).limit(1);
    if (!o || !isApproved(o as any) || (!o.isPublic && o.id !== uid)) throw new HTTPException(404, { message: "No public explorer by that name" });
    return c.json(await communityCached(`compare:${uid}:${o.id}`, () => story.compare(uid, { id: o.id, handle: o.handle!, name: o.name, image: o.image }), 900));
  });
  return app;
}
