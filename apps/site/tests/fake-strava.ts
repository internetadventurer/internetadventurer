/**
 * A stand-in for Strava (OAuth and the API) for the test suites and the browser journeys: one athlete with three
 * activities (two with GPS streams, one on a treadmill). Mount it at <base> and point services.strava_oauth at
 * <base>/oauth and services.strava_api at <base>/api/v3.
 */
import { Hono } from "hono";

const DAY = 86400;
export class FakeStrava {
  start = Date.UTC(2024, 4, 1, 7, 0) / 1000;
  tokens = new Map<string, number>();   // access token → expires at
  refreshes = 0;
  calls = 0;
  revoked = false;
  activities = () => [
    { id: 101, name: "Morning run", start_date: new Date(this.start * 1000).toISOString(), start_latlng: [38.7223, -9.1393], map: { summary_polyline: "x" } },
    { id: 102, name: "Treadmill", start_date: new Date((this.start + DAY) * 1000).toISOString(), start_latlng: [], map: { summary_polyline: "" } },
    { id: 103, name: "Ride to Sintra", start_date: new Date((this.start + 2 * DAY) * 1000).toISOString(), start_latlng: [38.75, -9.2], map: { summary_polyline: "y" } },
  ];
  streams: Record<string, { latlng: number[][]; time: number[] }> = {
    101: { latlng: [[38.7223, -9.1393], [38.7230, -9.1400], [38.7240, -9.1410], [38.7250, -9.1420]], time: [0, 60, 120, 180] },
    103: { latlng: [[38.75, -9.2], [38.76, -9.25], [38.78, -9.3], [38.80, -9.39]], time: [0, 600, 1200, 1800] },
  };

  private issue() {
    const t = `st-${Math.random().toString(36).slice(2)}`;
    this.tokens.set(t, Math.floor(Date.now() / 1000) + 6 * 3600);
    return t;
  }
  app() {
    const app = new Hono();
    // the consent screen: approve at once and go back with a code
    app.get("/oauth/authorize", (c) => {
      const back = new URL(c.req.query("redirect_uri")!);
      back.searchParams.set("state", c.req.query("state") ?? "");
      back.searchParams.set("code", "strava-code");
      back.searchParams.set("scope", "read,activity:read_all");
      return c.redirect(back.toString(), 302);
    });
    app.post("/oauth/token", async (c) => {
      const b = Object.fromEntries(new URLSearchParams(await c.req.text()));
      if (!b.client_id || !b.client_secret) return c.json({ message: "Bad Request" }, 400);
      if (b.grant_type === "authorization_code" && b.code !== "strava-code") return c.json({ message: "Bad Request" }, 400);
      if (b.grant_type === "refresh_token") this.refreshes++;
      const access = this.issue();
      return c.json({ token_type: "Bearer", access_token: access, refresh_token: `rt-${access}`, expires_at: this.tokens.get(access), expires_in: 21600,
        ...(b.grant_type === "authorization_code" ? { athlete: { id: 4242, firstname: "Rita", lastname: "Runner" } } : {}) });
    });
    const ok = (c: any) => {
      this.calls++;
      const t = (c.req.header("authorization") ?? "").replace(/^Bearer /, "");
      return !this.revoked && (this.tokens.get(t) ?? 0) > Date.now() / 1000;
    };
    app.get("/api/v3/athlete", (c) => (ok(c) ? c.json({ id: 4242, firstname: "Rita", lastname: "Runner" }) : c.json({ message: "Authorization Error" }, 401)));
    app.get("/api/v3/athlete/activities", (c) => {
      if (!ok(c)) return c.json({ message: "Authorization Error" }, 401);
      const after = Number(c.req.query("after") ?? 0), per = Number(c.req.query("per_page") ?? 30);
      return c.json(this.activities().filter((a) => Date.parse(a.start_date) / 1000 > after).slice(0, per));
    });
    app.get("/api/v3/activities/:id/streams", (c) => {
      if (!ok(c)) return c.json({ message: "Authorization Error" }, 401);
      const s = this.streams[c.req.param("id")];
      if (!s) return c.json({ message: "Record Not Found" }, 404);
      return c.json({ latlng: { data: s.latlng }, time: { data: s.time }, altitude: { data: s.time.map(() => 20) }, velocity_smooth: { data: s.time.map(() => 3) } });
    });
    return app;
  }
}
