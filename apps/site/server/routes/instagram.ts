/** Instagram: connect (Instagram Login), import (the ZIP, read in the browser), sync, disconnect, pictures. */
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import * as ig from "../features/instagram.js";
import { member } from "./helpers.js";
import type { Env } from "./types.js";

const STATE = "ig_state";
const http = async <T>(f: () => Promise<T>): Promise<T> => {
  try { return await f(); } catch (e: any) { if (e?.status) throw new HTTPException(e.status, { message: e.message }); throw e; }
};

export function instagramRoutes() {
  const app = new Hono<Env>();

  app.get("/api/v1/instagram", (c) => member(c, (tx) => ig.status(tx)).then((s) => c.json(s)));

  // Instagram Login: off to Instagram with a one-time state, back to the callback, then to the account page
  app.get("/api/v1/instagram/connect", (c) => http(async () => {
    const { url, state } = ig.authorize();
    setCookie(c, STATE, state, { httpOnly: true, secure: c.req.url.startsWith("https:"), sameSite: "Lax", path: "/api/v1/instagram", maxAge: 600 });
    return c.redirect(url);
  }));
  app.get("/api/v1/instagram/callback", async (c) => {
    const back = (q: string) => c.redirect(`/account?instagram=${q}#instagram`);
    const state = getCookie(c, STATE);
    deleteCookie(c, STATE, { path: "/api/v1/instagram" });
    const { code, state: got, error } = c.req.query();
    if (error) return back("cancelled");
    if (!code || !state || got !== state) return back("expired");
    try { await ig.connect(c.get("user").id, code); } catch { return back("failed"); }
    await ig.sync(c.get("user").id, 8_000).catch(() => null);   // the newest posts right away; the scheduler does the rest
    return back("connected");
  });
  app.post("/api/v1/instagram/sync", (c) => http(async () => c.json(await ig.sync(c.get("user").id, 20_000))));
  app.post("/api/v1/instagram/disconnect", async (c) => {
    const b = await c.req.json().catch(() => ({}));
    await ig.disconnect(c.get("user").id, Boolean(b?.remove_posts));
    return c.json({ ok: true });
  });

  // the ZIP: post facts in batches, then one resized picture per post
  app.post("/api/v1/instagram/import", (c) => http(async () => {
    const b = await c.req.json().catch(() => null);
    return c.json(await member(c, (tx) => ig.importPosts(tx, b?.posts)));
  }));
  app.put("/api/v1/instagram/posts/:id/image", (c) => http(async () => {
    await ig.putImage(c.get("user").id, c.req.param("id"), await c.req.arrayBuffer(), Number(c.req.query("w")), Number(c.req.query("h")));
    return c.json({ ok: true });
  }));
  app.get("/api/v1/instagram/posts/:id/image", async (c) => {
    const r = await ig.image(c.get("user").id, c.req.param("id"));
    if (!r) throw new HTTPException(404);
    return r;
  });

  return app;
}
