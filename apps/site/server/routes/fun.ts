/** Passport, Year in review, Time machine, Bingo & quests, travel personality, and Labs (members). */
import { Hono } from "hono";
import * as fun from "../features/fun.js";
import { member, visitsFor } from "./helpers.js";
import type { Env } from "./types.js";

export function funRoutes() {
  const app = new Hono<Env>();
  app.get("/api/v1/passport", (c) => member(c, async (tx) => c.json(await fun.passport(tx))));
  app.get("/api/v1/wrapped", (c) => member(c, async (tx) => {
    const y = Number(c.req.query("year"));
    return c.json(await fun.wrapped(tx, Number.isInteger(y) && y > 1990 && y < 2100 ? y : undefined));
  }));
  app.get("/api/v1/timemachine", (c) => member(c, async (tx) => c.json(await fun.timemachine(tx))));
  app.get("/api/v1/bingo", (c) => member(c, async (tx, uid) => c.json(await fun.bingo(tx, await visitsFor(uid, tx)))));
  app.get("/api/v1/story/personality", (c) => member(c, async (tx) => c.json({ personality: await fun.personality(tx) })));
  app.get("/api/v1/labs/twin", async (c) => c.json(await fun.twin(c.get("user").id) ?? { twin: null, others: 0 }));
  app.get("/api/v1/labs/extremes", (c) => member(c, async (tx) => c.json(await fun.extremes(tx))));
  return app;
}
