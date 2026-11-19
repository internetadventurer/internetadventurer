/** The newsletter: sign-up (double opt-in), confirm and one-click unsubscribe links, members' own subscription, and
 * the editors' issues. */
import { Hono } from "hono";
import { contactEmail } from "../auth.js";
import * as news from "../features/newsletter.js";
import * as security from "../features/security.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function newsletterRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  const who = (c: any) => security.ipOf((n) => c.req.header(n)) || "unknown";

  // readers
  app.post("/api/v1/public/newsletter", async (c) => c.json(await news.subscribe((await body(c)).email, { who: who(c) }), 201));
  // the page's buttons (links in emails open the page; only a person presses the button)
  app.post("/api/v1/public/newsletter/confirm", async (c) => {
    const r = await news.confirm(String((await body(c)).token ?? ""));
    return r === "invalid" ? c.json({ detail: "That link isn't valid any more: subscribe again below.", state: r }, 400) : c.json({ state: r });
  });
  // the page's button, and RFC 8058 one-click: mail apps POST here (token in the query) from their own "Unsubscribe"
  app.post("/api/v1/public/newsletter/unsubscribe", async (c) => {
    const r = await news.unsubscribe(c.req.query("token") ?? String((await body(c)).token ?? ""));
    return r === "invalid" ? c.json({ detail: "That link isn't valid.", state: r }, 400) : c.json({ state: r });
  });

  // members: their own subscription, with their account's address
  const me = (c: any) => { const u = c.get("user"); return { email: contactEmail(u), verified: Boolean(u.emailVerified) }; };
  app.get("/api/v1/newsletter", async (c) => c.json(await news.mine(uid(c), me(c).email)));
  app.put("/api/v1/newsletter", async (c) => {
    const m = me(c);
    if (!m.email) return c.json({ detail: "Add an email address in Account first." }, 409);
    const r = await news.subscribe(m.email, { who: `user:${uid(c)}`, userId: uid(c), verified: m.verified });
    return c.json({ ...(await news.mine(uid(c), m.email)), sent_confirmation: r.state === "check-inbox" });
  });
  app.delete("/api/v1/newsletter", async (c) => c.json(await news.leave(uid(c), me(c).email)));

  // editors
  app.get("/api/v1/editorial/newsletter", async (c) => c.json(await news.desk(uid(c))));
  app.post("/api/v1/editorial/newsletter", async (c) => c.json(await news.createIssue(uid(c), await body(c)), 201));
  app.patch("/api/v1/editorial/newsletter/:id", async (c) => c.json(await news.editIssue(uid(c), c.req.param("id"), await body(c))));
  app.get("/api/v1/editorial/newsletter/:id/preview", async (c) => c.json(await news.preview(uid(c), c.req.param("id"))));
  app.post("/api/v1/editorial/newsletter/:id/send", async (c) => c.json(await news.send(uid(c), c.req.param("id"))));
  return app;
}
