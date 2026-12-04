/**
 * Federation against a real second server: Alice on a small Fedify server stands in for Mastodon. Our app is served on
 * its own port so both sides fetch and verify each other's signed requests over HTTP, as in production.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFederation, generateCryptoKeyPair, MemoryKvStore, type Context } from "@fedify/fedify";
import { Accept, Create, Endpoints, Follow, Note, Person, PUBLIC_COLLECTION, Undo, isActor } from "@fedify/fedify/vocab";
import { Temporal } from "temporal-polyfill";
import { harness } from "./harness.js";
import { PORT_OFFSET } from "./setup.js";

const OUR = 18571 + PORT_OFFSET, REMOTE = 18572 + PORT_OFFSET;
process.env.FED_ORIGIN = `http://127.0.0.1:${OUR}`;
process.env.FED_ALLOW_PRIVATE = "1";

let h: Awaited<ReturnType<typeof harness>>;
let ours: any, remote: any;
const got: any[] = [];   // what Alice's server received
let alice: Context<void>;

/** Alice's server: one actor, accepts follows at once, records everything delivered to her. */
async function remoteServer() {
  const keys = [await generateCryptoKeyPair("RSASSA-PKCS1-v1_5")];
  const f = createFederation<void>({ kv: new MemoryKvStore(), origin: `http://127.0.0.1:${REMOTE}`, allowPrivateAddress: true });
  f.setActorDispatcher("/users/{identifier}", async (ctx, identifier) => identifier !== "alice" ? null : new Person({
    id: ctx.getActorUri("alice"), preferredUsername: "alice", name: "Alice", inbox: ctx.getInboxUri("alice"),
    endpoints: new Endpoints({ sharedInbox: ctx.getInboxUri() }), followers: ctx.getFollowersUri("alice"),
    publicKey: (await ctx.getActorKeyPairs("alice"))[0].cryptographicKey,
  })).setKeyPairsDispatcher(async () => keys);
  f.setFollowersDispatcher("/users/{identifier}/followers", async () => ({ items: followersOfAlice }));
  f.setInboxListeners("/users/{identifier}/inbox", "/inbox").onError((_ctx, e) => { console.log("ALICE-ERR", String(e?.stack ?? e).slice(0, 900)); }).on(Follow, async (ctx, follow) => {
    got.push({ type: "Follow", id: follow.id?.href });
    const who = await follow.getActor(ctx);
    if (!who || !isActor(who)) return;
    followersOfAlice.push({ id: who.id!, inboxId: who.inboxId!, endpoints: null });
    await ctx.sendActivity({ identifier: "alice" }, who, new Accept({ id: new URL(`#accept-${Date.now()}`, ctx.getActorUri("alice")), actor: ctx.getActorUri("alice"), object: follow }));
  }).on(Accept, async (_ctx, a) => { got.push({ type: "Accept", actor: a.actorId?.href }); })
    .on(Create, async (ctx, c) => {
      const o = await c.getObject(ctx);
      got.push({ type: "Create", id: o?.id?.href, to: (o as any)?.toIds?.map((u: URL) => u.href), content: (o as any)?.content?.toString() });
    });
  const { serve } = await import("@hono/node-server");
  remote = serve({ fetch: (req: Request) => f.fetch(req, { contextData: undefined }), port: REMOTE });
  alice = f.createContext(new URL(`http://127.0.0.1:${REMOTE}`), undefined);
}
const followersOfAlice: any[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  h = await harness();
  await h.signIn("owner");
  const { serve } = await import("@hono/node-server");
  ours = serve({ fetch: h.app.fetch, port: OUR });
  await remoteServer();
});
afterAll(async () => { ours?.close(); remote?.close(); await h.close(); });

const me = async () => (await h.client.json("/api/v1/session")).user;
const circleOf = async (kind: string) => (await h.client.json("/api/v1/circles")).circles.find((c: any) => c.kind === kind);

describe("federation", () => {
  it("is off until the member turns it on, and needs a public name", async () => {
    const u = await me();
    expect((await fetch(`http://127.0.0.1:${OUR}/.well-known/webfinger?resource=acct:${u.handle}@127.0.0.1:${OUR}`)).status).toBe(404);
    const s = await h.client.json("/api/v1/federation", { method: "POST", json: { enabled: true } });
    expect(s).toMatchObject({ enabled: true, address: `@${u.handle}@127.0.0.1:${OUR}` });
    const wf = await (await fetch(`http://127.0.0.1:${OUR}/.well-known/webfinger?resource=acct:${u.handle}@127.0.0.1:${OUR}`)).json();
    const self = wf.links.find((l: any) => l.rel === "self").href;
    expect(self).toBe(`http://127.0.0.1:${OUR}/ap/users/${u.id}`);
    const actor = await (await fetch(self, { headers: { accept: "application/activity+json" } })).json();
    expect(actor).toMatchObject({ type: "Person", preferredUsername: u.handle, manuallyApprovesFollowers: true });
    expect(actor.publicKey.publicKeyPem).toMatch(/BEGIN PUBLIC KEY/);
  });

  it("a follow from another server waits for approval; approved followers get only the check-ins meant for them", async () => {
    const u = await me();
    const ourActor = await alice.lookupObject(`http://127.0.0.1:${OUR}/ap/users/${u.id}`);
    expect(isActor(ourActor)).toBe(true);
    await alice.sendActivity({ identifier: "alice" }, ourActor as any, new Follow({ id: new URL(`http://127.0.0.1:${REMOTE}/follows/1`), actor: alice.getActorUri("alice"), object: (ourActor as any).id }));
    let s = await h.client.json("/api/v1/federation");
    expect(s.followers).toHaveLength(1);
    expect(s.followers[0]).toMatchObject({ state: "pending", name: "Alice" });
    expect(got.filter((g) => g.type === "Accept")).toHaveLength(0);   // nothing until the member says yes
    const family = await circleOf("family");
    await h.client.json(`/api/v1/federation/followers/${s.followers[0].id}/accept`, { method: "POST", json: { circle_id: family.id } });
    await wait(200);
    expect(got.filter((g) => g.type === "Accept")).toHaveLength(1);
    s = await h.client.json("/api/v1/federation");
    expect(s.followers[0]).toMatchObject({ state: "accepted", circles: [family.id] });

    // to Family: delivered to Alice alone, not public
    const fam = await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Picnic spot", lat: 40.41, lng: -3.68, note: "Family lunch", circles: [family.id] } });
    expect(fam.federated).toBe(1);
    await wait(200);
    let creates = got.filter((g) => g.type === "Create");
    expect(creates).toHaveLength(1);
    expect(creates[0].to).toEqual([alice.getActorUri("alice").href]);
    expect(creates[0].content).toContain("Picnic spot");
    // to Friends (Alice isn't in it): nothing leaves
    const friends = await circleOf("friends");
    expect((await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Office", lat: 40.42, lng: -3.69, circles: [friends.id] } })).federated).toBe(0);
    // public: to all followers, with the public address
    const pub = await h.client.json("/api/v1/checkin", { method: "POST", json: { name: "Retiro", lat: 40.4153, lng: -3.6845, public: true } });
    expect(pub).toMatchObject({ public: true, federated: 1 });
    await wait(200);
    creates = got.filter((g) => g.type === "Create");
    expect(creates).toHaveLength(2);
    expect(creates[1].to).toContain(PUBLIC_COLLECTION.href);
    // only public notes can be fetched
    const accept = { headers: { accept: "application/activity+json" } };
    const note = await fetch(`http://127.0.0.1:${OUR}/ap/notes/${pub.id}`, accept);
    expect(note.status).toBe(200);
    // public is cities and up: the note names no place and carries no coordinates
    const body = await note.text();
    expect(body).not.toContain("Retiro");
    expect(body).not.toMatch(/latitude|40\.4153/);
    expect((await fetch(`http://127.0.0.1:${OUR}/ap/notes/${fam.id}`, accept)).status).toBe(404);
  });

  it("members follow people on other servers and see their posts", async () => {
    const r = await h.client.json("/api/v1/federation/following", { method: "POST", json: { handle: alice.getActorUri("alice").href } });
    expect(r).toMatchObject({ pending: true, actor: { name: "Alice" } });
    await wait(300);
    expect((await h.client.json("/api/v1/federation")).following[0]).toMatchObject({ state: "accepted", name: "Alice" });
    // Alice posts publicly: it lands in our member's feed
    const note = new Note({ id: new URL(`http://127.0.0.1:${REMOTE}/notes/9`), attribution: alice.getActorUri("alice"), content: "<p>Sunset at <b>Big Sur</b></p>",
      published: Temporal.Now.instant(), tos: [PUBLIC_COLLECTION], ccs: [alice.getFollowersUri("alice")] });
    await alice.sendActivity({ identifier: "alice" }, "followers", new Create({ id: new URL(`http://127.0.0.1:${REMOTE}/notes/9#create`), actor: alice.getActorUri("alice"),
      object: note, tos: note.toIds, ccs: note.ccIds }));
    await wait(300);
    const feed = await h.client.json("/api/v1/circles/feed");
    expect(feed.checkins.find((c: any) => c.remote)).toMatchObject({ note: "Sunset at Big Sur", by: { name: "Alice" } });
  });

  it("an unfollow from the other server removes them from every circle; turning federation off hides the member", async () => {
    const u = await me();
    await alice.sendActivity({ identifier: "alice" }, { id: new URL(`http://127.0.0.1:${OUR}/ap/users/${u.id}`), inboxId: new URL(`http://127.0.0.1:${OUR}/ap/users/${u.id}/inbox`) } as any,
      new Undo({ id: new URL(`http://127.0.0.1:${REMOTE}/undo/1`), actor: alice.getActorUri("alice"),
        object: new Follow({ id: new URL(`http://127.0.0.1:${REMOTE}/follows/1`), actor: alice.getActorUri("alice"), object: new URL(`http://127.0.0.1:${OUR}/ap/users/${u.id}`) }) }));
    await wait(200);
    expect((await h.client.json("/api/v1/federation")).followers).toEqual([]);
    await h.client.json("/api/v1/federation", { method: "POST", json: { enabled: false } });
    expect((await fetch(`http://127.0.0.1:${OUR}/ap/users/${u.id}`, { headers: { accept: "application/activity+json" } })).status).toBe(404);
  });
});
