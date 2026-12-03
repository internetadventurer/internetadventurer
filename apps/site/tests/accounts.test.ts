/** Sign-in, approvals, member isolation, community pages, account export and deletion, writes consent, admin. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { harness } from "./harness.js";

let h: Awaited<ReturnType<typeof harness>>;
beforeEach(async () => { h = await harness(); });
afterEach(async () => { await h.close(); });

const syncOwner = async () => {
  await h.signIn("owner");
  await h.client.post("/api/v1/sync/restart");
  await h.drain();
};

describe("accounts", () => {
  it("guards everything private before sign-in and rejects a forged OAuth state", async () => {
    const c = h.client;
    expect((await c.json("/api/v1/session")).user).toBeNull();
    expect((await c.get("/api/v1/overview")).status).toBe(401);
    expect((await c.get("/checkins/export.csv")).status).toBe(401);
    expect((await c.json("/api/v1/public/home")).featured).toBeNull();
    const start = await c.get("/api/authentication/foursquare");
    const loc = start.headers.get("location")!;
    expect(loc).toContain("client_id=CID");
    expect(loc).toContain(encodeURIComponent("http://ia.test/api/v1/integrations/swarm/callback"));
    const forged = await c.get("/api/v1/integrations/swarm/callback?code=code-owner&state=forged");
    expect(forged.status).toBeGreaterThanOrEqual(300);
    expect((await c.json("/api/v1/session")).user).toBeNull();
  });

  it("approves the first member, keeps later ones pending until the administrator decides, and emails them", async () => {
    await syncOwner();
    const c = h.client;
    const ov = await c.json("/api/v1/overview");
    expect(ov.headline.activity.checkins).toBe(600);
    // public home and community: aggregates only
    const home = await c.json("/api/v1/public/home");
    expect(home.featured.name).toBeTruthy();
    expect(home.headline.records).toBeUndefined();
    expect(home.headline.activity.first).toBeUndefined();
    expect((await c.json("/api/v1/community")).totals.members).toBe(1);
    const board = await c.json("/api/v1/community/leaderboard");
    expect(board.rows[0]).toMatchObject({ handle: "d-owner", rank: 1 });
    expect(board.rows[0].id).toBeUndefined();
    expect((await c.get("/api/v1/community/leaderboard?by=password")).status).toBe(400);
    const prof = await c.json("/api/v1/community/explorers/d-owner");
    expect(prof.explorer.countries).toBe(ov.headline.reach.countries);
    expect(prof.ranks.countries).toBe(1);
    expect((await c.get("/api/v1/community/explorers/nobody")).status).toBe(404);
    expect((await c.json("/api/v1/community/globe")).countries.every((r: any) => r.explorers === 1 && r.iso_n3)).toBe(true);
    // going private removes the member from every community page
    await c.post("/api/authentication/update-user", { isPublic: false });
    expect((await c.json("/api/v1/community/leaderboard")).rows).toEqual([]);
    expect((await c.get("/api/v1/community/explorers/d-owner")).status).toBe(404);
    await c.post("/api/authentication/update-user", { isPublic: true });

    // Eve signs up: pending, can only reach her own account
    const eve = h.newClient();
    const r = await h.signIn("eve", eve);
    expect(r.headers.get("location")).toBe("/api/authentication/done");
    expect((await eve.get("/api/authentication/done")).headers.get("location")).toBe("/?beta=pending");
    expect((await eve.get("/api/v1/overview")).status).toBe(403);
    expect((await eve.get("/api/v1/sync/progress")).status).toBe(403);
    expect((await eve.get("/api/v1/account/export")).status).toBe(200);
    expect((await eve.get("/api/v1/admin/users")).status).toBe(403);

    const users = await c.json("/api/v1/admin/users");
    const e = users.users.find((u: any) => u.handle === "eve");
    expect(e).toMatchObject({ status: "pending", email: "eve@example.com" });
    expect((await c.post(`/api/v1/admin/users/${e.id}/status`, { status: "rejected" })).status).toBe(400);   // a reason is required
    const { outbox } = await import("../server/features/mailer.js");
    outbox.length = 0;
    const rej = await c.json(`/api/v1/admin/users/${e.id}/status`, { method: "POST", json: { status: "rejected", reason: "Beta is full this month" } });
    expect(rej.user.status).toBe("rejected");
    expect(rej.email.sent).toBe(true);
    expect(outbox.at(-1)).toMatchObject({ to: "eve@example.com" });
    expect(outbox.at(-1)!.text).toContain("Beta is full this month");
    const ok = await c.json(`/api/v1/admin/users/${e.id}/status`, { method: "POST", json: { status: "approved" } });
    expect(ok.user.status).toBe("approved");
    expect(outbox.length).toBe(2);
    await h.signIn("eve", eve);   // declining (a ban) ended her sessions
    const ownerId = (await c.json("/api/v1/session")).user.id;
    expect((await c.post(`/api/v1/admin/users/${ownerId}/status`, { status: "rejected", reason: "x" })).status).toBe(400);
    expect((await c.post("/api/authentication/delete-user", {})).status).toBe(400);   // the administrator can't be deleted

    // Eve, approved, sees only her own (empty) data
    expect(((await eve.json("/api/v1/status")).totals ?? {}).checkins ?? 0).toBe(0);
    expect((await eve.json("/checkins/export.json")).count).toBe(0);

    // exports: the owner's manifest and paged tables
    const man = await c.json("/api/v1/account/export");
    expect(Object.fromEntries(man.tables.map((t: any) => [t.name, t.rows])).checkins).toBe(600);
    // the whole Foursquare record: full profile as received, and every synced table (who you were with, stickers)
    expect(man.foursquare_profile?.id).toBeTruthy();
    expect(man.tables.map((t: any) => t.name)).toEqual(expect.arrayContaining(["fsq_items", "checkin_people", "checkin_stickers"]));
    expect((await c.json("/api/v1/account/export/checkin_people?after=0&limit=5")).rows).toBeInstanceOf(Array);
    let got: any[] = [], after = 0;
    for (;;) {
      const page = await c.json(`/api/v1/account/export/checkins?after=${after}&limit=250`);
      got = got.concat(page.rows);
      if (!page.next) break;
      after = page.next;
    }
    expect(got.length).toBe(600);
    expect(got[0].raw).toBeTruthy();
    expect(got[0].user_id).toBeUndefined();
    expect((await c.get("/api/v1/account/export/user")).status).toBe(404);

    // the scheduler needs the cron secret
    expect((await c.get("/api/v1/vercel/cron/schedule")).status).toBe(401);
    expect((await c.json("/api/v1/vercel/cron/schedule", { headers: { authorization: "Bearer cron-secret" } })).woken).toBeDefined();

    // Eve deletes her account: everything of hers goes, the owner's data stays (her offline copies too)
    const offline = await import("../server/features/offline.js");
    const eveId = (await eve.json("/api/v1/session")).user.id, page = new URL("http://x/api/v1/status");
    await offline.remember(eveId, page, "{}", "application/json");
    expect(await offline.recall(eveId, page)).not.toBeNull();
    // a fact she contributed stays as open data, without her name
    const { db: pdb } = await import("../server/db/client.js");
    const { sql: q } = await import("drizzle-orm");
    await pdb().execute(q`insert into places (id, kind, name, slug, cc, updated_at) values ('Q-eve', 'city', 'Eveton', 'eveton', 'us', 0) on conflict do nothing`);
    await pdb().execute(q`insert into claims(place_id, property, value, source_id, source_ref, retrieved_at, status, contributor)
      values ('Q-eve', 'guide', '{}'::jsonb, 'community', ${eveId}, 0, 'live', ${eveId})`);
    expect((await eve.json("/api/authentication/delete-user", { method: "POST", json: {} })).success).toBe(true);
    expect(await offline.recall(eveId, page)).toBeNull();
    const left = (await pdb().execute(q`select contributor, source_ref from claims where place_id = 'Q-eve'`)).rows as any[];
    expect(left).toEqual([{ contributor: null, source_ref: null }]);
    expect((await eve.json("/api/v1/session")).user).toBeNull();
    expect((await c.json("/api/v1/admin/users")).users.map((u: any) => u.handle)).toEqual(["d-owner"]);
    expect((await c.json("/api/v1/status")).totals.checkins).toBe(600);
  });

  it("never writes to Foursquare without consent, and publishes only the lists dispatched", async () => {
    await syncOwner();
    const c = h.client;
    expect(h.fake.writes).toEqual([]);
    expect((await c.post("/api/v1/lists/publish", { scopes: ["world"] })).status).toBe(403);   // consent first
    await c.post("/api/authentication/update-user", { allowWrites: true });
    await c.post("/api/v1/sync/restart");
    await h.drain();
    const created = () => Object.values(h.fake.meta).map(([, n]) => n).filter((n) => n.startsWith("Best of"));
    expect(h.fake.writes.length).toBeGreaterThan(0);
    expect(created()).toEqual([]);                       // saves only
    const cands = await c.json("/api/v1/lists/publish");
    expect(cands.ready).toBe(true);
    expect(cands.selection).toBeNull();
    const world = cands.lists.find((x: any) => x.key === "world");
    expect(world.places).toBeGreaterThan(0);
    expect((await c.post("/api/v1/lists/publish", { scopes: "nope" })).status).toBe(400);
    const r = await c.json("/api/v1/lists/publish", { method: "POST", json: { scopes: ["world"] } });
    expect(r.selection).toEqual(["world"]);
    expect(r.queued).toBeGreaterThan(0);
    await h.drain();
    expect(created()).toEqual([world.title]);           // only what was chosen
    const w = (await c.json("/api/v1/lists/publish")).lists.find((x: any) => x.key === "world");
    expect(w.published).toBe(w.places);
    // turning writes off parks anything queued: no further writes
    await c.post("/api/authentication/update-user", { allowWrites: false });
    const before = h.fake.writes.length;
    await c.post("/api/v1/lists/publish", { scopes: "all" }).catch(() => {});
    await c.post("/api/v1/sync/restart", { full: true });
    await h.drain();
    expect(h.fake.writes.length).toBe(before);
    // recreate: deletes the app's lists and rebuilds the selection
    await c.post("/api/authentication/update-user", { allowWrites: true });
    const rc = await c.json("/api/v1/lists/recreate", { method: "POST", json: {} });
    expect(rc.deleting).toBe(1);
    await h.drain();
    expect(h.fake.deleted.length).toBe(1);
    expect(created()).toEqual([world.title]);
  });

  it("reports full re-syncs, progress and administrator controls", async () => {
    await syncOwner();
    const c = h.client;
    let p = await c.json("/api/v1/sync/progress");
    expect(p).toMatchObject({ complete: true, run: 1 });
    expect(p.totals.checkins).toBe(600);
    expect(p.sync.stages.length).toBeGreaterThan(0);
    const r = await c.json("/api/v1/sync/restart", { method: "POST", json: { full: true } });
    expect(r).toMatchObject({ new_run: true, full: true, run: 2 });
    p = await c.json("/api/v1/sync/progress");
    expect(p).toMatchObject({ complete: false, full: true, state: "running" });
    await h.drain();
    p = await c.json("/api/v1/sync/progress");
    expect(p.complete).toBe(true);
    expect(p.totals.checkins).toBe(600);              // data kept, nothing duplicated

    const eve = h.newClient();
    await h.signIn("eve", eve);
    const eveId = (await eve.json("/api/v1/session")).user.id;
    expect((await c.post(`/api/v1/admin/users/${eveId}/sync`)).status).toBe(409);   // not approved yet
    await c.post(`/api/v1/admin/users/${eveId}/status`, { status: "approved", notify: false });
    expect((await c.json(`/api/v1/admin/users/${eveId}/sync`, { method: "POST", json: { full: true } })).full).toBe(true);
    await h.drain();
    expect((await c.json(`/api/v1/admin/users/${eveId}/progress`)).run).toBeGreaterThanOrEqual(1);
    expect((await c.post(`/api/v1/admin/users/${eveId}/lists`, { scopes: "all" })).status).toBe(403);   // needs Eve's consent
    expect((await c.get("/api/v1/admin/users/nobody/progress")).status).toBe(404);
  });

  it("reports a rate-limit pause and recovers", async () => {
    {
      await h.signIn("owner");
      h.fake.rateLimit = 10; h.fake.calls = 0;   // Foursquare: 10 calls an hour; we keep 10% spare
      await h.client.post("/api/v1/sync/restart");
      await h.drain();
      const p = await h.client.json("/api/v1/sync/progress");
      expect(p.state).toBe("paused");
      expect(p.pause.blocked).toBe(true);
      const g = p.pause.groups.find((x: any) => x.group === "users");
      expect(g).toMatchObject({ label: "Profile & checkins", limit: 10 });
      expect(g.pending).toBeGreaterThanOrEqual(1);
      const users = p.rate.find((x: any) => x.group === "users");
      expect(users).toMatchObject({ limit: 10, budget: 9 });
      expect(p.pause.until).toBeGreaterThan(Date.now() / 1000 + 3000);
      expect((await h.client.json("/api/v1/status")).sync.pause.blocked).toBe(true);
      // once the window reopens the sync carries on by itself
      h.fake.rateLimit = 100000;
      const { withMember } = await import("../server/db/client.js");
      const { sql } = await import("drizzle-orm");
      const uid = (await h.client.json("/api/v1/session")).user.id;
      await withMember(uid, async (tx) => { await tx.execute(sql`update rate_state set paused_until = null`);
        await tx.execute(sql`update tasks set next_at = 0`); await tx.execute(sql`delete from api_calls`); });
      const { wake } = await import("../server/sync/queue.js");
      await wake(uid);
      await h.drain();
      const done = await h.client.json("/api/v1/sync/progress");
      expect(done.state).toBe("finished");
      expect(done.pause).toBeNull();
    }
  });

  it("manages profiles with Better Auth: edits, email change with verification, sessions, declined sign-in", async () => {
    await h.signIn("owner");
    const c = h.client;
    // edit name, home city, privacy; server-only fields are refused
    expect((await c.post("/api/authentication/update-user", { name: "  Dee Owner ", homeCity: "Lisbon, Portugal" })).ok).toBe(true);
    let me = (await c.json("/api/v1/session")).user;
    expect(me).toMatchObject({ name: "Dee Owner", home_city: "Lisbon, Portugal", role: "admin", status: "approved" });
    expect((await c.post("/api/authentication/update-user", { name: "" })).status).toBe(400);
    expect((await c.post("/api/authentication/update-user", { homeCity: "x".repeat(121) })).status).toBe(400);
    expect((await c.post("/api/authentication/update-user", { image: "https://evil.example/x.png" })).status).toBe(400);
    await c.post("/api/authentication/update-user", { role: "member", handle: "hijack", fsqId: "2" });
    me = (await c.json("/api/v1/session")).user;
    expect(me).toMatchObject({ role: "admin", handle: "d-owner" });
    // signing in again keeps the edits (Foursquare only fills the profile at first sign-in)
    await h.signIn("owner");
    expect((await h.client.json("/api/v1/session")).user.name).toBe("Dee Owner");

    // change email: nothing changes until the link sent to the new address is opened
    const { outbox } = await import("../server/features/mailer.js");
    outbox.length = 0;
    expect((await c.post("/api/authentication/change-email", { newEmail: "dee@new.example", callbackURL: "/account" })).ok).toBe(true);
    expect(outbox.at(-1)).toMatchObject({ to: "dee@new.example" });
    expect((await c.json("/api/v1/admin/users")).users[0].email).toBe("owner@example.com");
    const link = new URL(outbox.at(-1)!.text.match(/https?:\/\/\S+/)![0]);
    expect((await c.get(`${link.pathname}${link.search}`)).headers.get("location")).toBe("/account");
    expect((await c.json("/api/v1/admin/users")).users[0]).toMatchObject({ email: "dee@new.example", email_verified: true });

    // sessions: a second device shows up and can be signed out from here
    const other = h.newClient();
    await h.signIn("owner", other);
    const sessions = await c.json<any[]>("/api/authentication/list-sessions");
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect((await c.post("/api/authentication/revoke-other-sessions", {})).ok).toBe(true);
    expect((await c.json<any[]>("/api/authentication/list-sessions")).length).toBe(1);
    expect((await other.json("/api/v1/session")).user).toBeNull();
    expect((await c.json("/api/v1/session")).user).not.toBeNull();

    // a declined applicant can't sign in; the login page gets the reason code
    const eve = h.newClient();
    await h.signIn("eve", eve);
    const eveId = (await eve.json("/api/v1/session")).user.id;
    await c.post(`/api/v1/admin/users/${eveId}/status`, { status: "rejected", reason: "Beta is full", notify: false });
    expect((await eve.json("/api/v1/session")).user).toBeNull();
    const again = await h.signIn("eve", eve).catch((e) => e);
    expect(String(again?.headers?.get?.("location") ?? again)).toMatch(/banned/i);
    // members can't use the admin API directly either
    const max = h.newClient();
    await h.signIn("max", max);
    expect((await max.post("/api/authentication/admin/set-role", { userId: eveId, role: "admin" })).status).toBe(403);
  });

  it("processes nothing for an account until it's approved, so deleting it leaves nothing behind", async () => {
    await h.signIn("owner");
    const c = h.client;
    const eve = h.newClient();
    await h.signIn("eve", eve);
    const eveId = (await eve.json("/api/v1/session")).user.id;
    // things a pending member (or the administrator) might do before approval
    await eve.post("/api/authentication/update-user", { isPublic: false, allowWrites: true, homeCity: "Porto" });
    expect((await eve.get("/api/v1/sync/restart")).status).toBeGreaterThanOrEqual(400);
    expect((await eve.get("/api/v1/account/export")).status).toBe(200);
    for (const path of ["progress", "ops", "lists"]) expect((await c.get(`/api/v1/admin/users/${eveId}/${path}`)).status).toBe(409);
    expect((await c.post(`/api/v1/admin/users/${eveId}/sync`, {})).status).toBe(409);
    await h.newClient().req("/api/v1/integrations/swarm/webhook", { method: "POST", body: new URLSearchParams({ secret: "push-secret",
      user: JSON.stringify({ id: "2" }), checkin: JSON.stringify({ id: "pe", createdAt: 1900000000, venue: { id: "ve", name: "V" } }) }) });
    await h.drain();
    await (await import("../server/sync/worker.js")).schedule();
    await h.drain();
    const { db } = await import("../server/db/client.js");
    const { sql } = await import("drizzle-orm");
    const { MEMBER_TABLES } = await import("../server/db/schema.js");
    const owned = async () => {
      const out: Record<string, number> = {};
      for (const t of [...MEMBER_TABLES, "user_stats", "user_countries", "journal_shares"])
        out[t] = Number(((await db().execute(sql`select count(*) n from ${sql.identifier(t)} where user_id = ${eveId}`)).rows[0] as any).n);
      return out;
    };
    expect(Object.values(await owned()).every((n) => n === 0)).toBe(true);
    // deleting her removes only the Better Auth rows; there was nothing else
    expect((await eve.json("/api/authentication/delete-user", { method: "POST", json: {} })).success).toBe(true);
    for (const t of ["user", "session", "account"])
      expect(Number(((await db().execute(sql`select count(*) n from ${sql.identifier(t)} where ${sql.identifier(t === "user" ? "id" : "user_id")} = ${eveId}`)).rows[0] as any).n)).toBe(0);
  });

  it("keeps the first account as administrator; OWNER_EMAIL adds one, also when set after sign-up", async () => {
    process.env.OWNER_EMAIL = "someone-else@example.com";
    await h.signIn("owner");                           // first account: administrator even when OWNER_EMAIL is someone else
    expect((await h.client.json("/api/v1/session")).user.role).toBe("admin");
    delete process.env.OWNER_EMAIL;
    const eve = h.newClient();
    await h.signIn("eve", eve);
    expect((await eve.json("/api/v1/session")).user.role).toBe("pending");
    process.env.OWNER_EMAIL = " Eve@Example.com ";
    try {
      await h.signIn("eve", eve);                      // signs in again after OWNER_EMAIL names her
      expect((await eve.json("/api/v1/session")).user).toMatchObject({ role: "admin", status: "approved" });
      const max = h.newClient();
      await h.signIn("max", max);                      // with OWNER_EMAIL set, nobody else is promoted
      expect((await max.json("/api/v1/session")).user.role).toBe("pending");
    } finally {
      delete process.env.OWNER_EMAIL;
    }
    // an account created before the rule (no administrator at all) is repaired at the next sign-in
    const { db } = await import("../server/db/client.js");
    const { user } = await import("../server/db/schema.js");
    await db().update(user).set({ role: "pending" });
    await h.signIn("owner");
    expect((await h.client.json("/api/v1/session")).user.role).toBe("admin");
    expect((await h.client.post("/api/authentication/delete-user", {})).status).toBe(400);   // and can't be deleted
  });
});

