/** Federation for members: switch it on, approve or remove followers (and place them in circles), follow people
 * elsewhere. The ActivityPub endpoints themselves are Fedify's (features/federation.ts). */
import { Hono } from "hono";
import * as fed from "../features/federation.js";
import type { Env } from "./types.js";

const body = (c: any) => c.req.json().catch(() => ({}));

export function fedRoutes() {
  const app = new Hono<Env>();
  const uid = (c: any) => c.get("user").id as string;
  app.get("/api/v1/federation", async (c) => c.json(await fed.status(uid(c))));
  app.post("/api/v1/federation", async (c) => c.json(await fed.enable(uid(c), Boolean((await body(c)).enabled))));
  app.post("/api/v1/federation/followers/:id/accept", async (c) => c.json(await fed.decide(uid(c), c.req.param("id"), true, (await body(c)).circle_id ?? null)));
  app.post("/api/v1/federation/followers/:id/reject", async (c) => c.json(await fed.decide(uid(c), c.req.param("id"), false)));
  app.delete("/api/v1/federation/followers/:id", async (c) => c.json(await fed.removeFollower(uid(c), c.req.param("id"))));
  app.put("/api/v1/federation/followers/:id/circles/:circle", async (c) => c.json(await fed.place(uid(c), c.req.param("circle"), c.req.param("id"), true)));
  app.delete("/api/v1/federation/followers/:id/circles/:circle", async (c) => c.json(await fed.place(uid(c), c.req.param("circle"), c.req.param("id"), false)));
  app.post("/api/v1/federation/following", async (c) => c.json(await fed.follow(uid(c), String((await body(c)).handle ?? "")), 201));
  app.delete("/api/v1/federation/following/:id", async (c) => c.json(await fed.unfollow(uid(c), c.req.param("id"))));
  return app;
}
