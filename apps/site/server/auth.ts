/**
 * Better Auth: our own accounts (email and password with a verified address, password reset, magic links for
 * existing accounts), sessions in Postgres. Foursquare is a connection, not a way in: a signed-in member links it
 * (link-social) to import their history, and its token is stored encrypted. Creating an account through Foursquare is
 * off unless the auth.foursquare_signup setting allows it (the test suites, and older accounts, still sign in that way).
 *
 * Link flow: Account › Connections → /api/authentication/link-social (provider foursquare) → foursquare.com →
 * /api/v1/integrations/swarm/callback (the redirect URI registered with Foursquare, served by Better Auth's callback
 * handler) → /account?connected=foursquare, and the first import starts.
 *
 * Profiles are managed with Better Auth's own endpoints (the SPA uses the Better Auth client):
 *  - update-user: name, home city, public profile, writes consent (validated in a before-hook)
 *  - change-email: a verification link goes to the new address; verify-email completes the change
 *  - list-sessions / revoke-session / revoke-other-sessions; delete-user (fresh session; never the admin)
 *  - admin plugin: approval is the role (admin | member | pending); declining bans with a reason
 * The first account to sign in is the administrator (and can't be deleted); OWNER_EMAIL can name another.
 *
 * Passkeys and two-step sign-in, both optional for everyone, from Account › Security:
 *  - passkey plugin: sign in with Face ID, Touch ID, Windows Hello or a security key; a passkey is two factors on
 *    its own, so it never asks for a code
 *  - two-factor plugin: an authenticator app (TOTP) and ten one-time backup codes; with it on, every sign-in but a
 *    passkey (password, email link, Foursquare) asks for the app's code next. A link or an outside account lands on
 *    the login page's code step (?two-step=1) through twoStepRedirect, which runs after the plugin's own gate.
 */
import { passkey as passkeys } from "@better-auth/passkey";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { symmetricDecrypt } from "better-auth/crypto";
import { admin, genericOAuth, magicLink, twoFactor as twoFactorPlugin } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, userAc } from "better-auth/plugins/admin/access";
import { and, asc, count, eq, inArray, isNull, ne, sql as sqlTag } from "drizzle-orm";
import { AsyncLocalStorage } from "node:async_hooks";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db/client.js";
import { account, passkey, session, twoFactor, user, verification } from "./db/schema.js";
import { env, fsq, key, LOGIN_PATH, secret, siteUrl } from "./env.js";
import * as mailer from "./features/mailer.js";
import { wake } from "./sync/queue.js";

export const PROVIDER = "foursquare";

/** OpenStreetMap and Wikimedia sign-ins, registered only when their client id and secret are set (environment). */
function contributorProviders() {
  const out: any[] = [];
  for (const id of ["openstreetmap", "wikimedia"] as const) {
    const cfg = CONTRIBUTOR_CONFIG[id];
    if (!cfg.clientId() || !cfg.clientSecret()) continue;
    out.push({ providerId: id, name: cfg.name, clientId: cfg.clientId()!, clientSecret: cfg.clientSecret()!, authorizationUrl: cfg.authorizationUrl,
      tokenUrl: cfg.tokenUrl, scopes: cfg.scopes, pkce: true, disableSignUp: true, disableImplicitSignUp: true,
      async getUserInfo(tokens: { accessToken?: string }) {
        const { profile, justLinked } = await import("./features/contributors.js");
        const p = await profile(id, tokens.accessToken!);
        justLinked.set(`${id}:${p.id}`, { username: p.username, total: p.total, at: Date.now() });
        return { id: p.id, name: p.username, email: `${id}-${p.id}@${PLACEHOLDER_DOMAIN}`, emailVerified: false };
      } });
  }
  return out;
}
/** Strava, linked from Account to import activities as points; registered only when its client id and secret are set.
 * The code exchange and the athlete come from features/strava.ts (Strava wants credentials in the body, and the
 * authorize address the member is sent to is the admin's setting: routes/location.ts rewrites it). */
function stravaProviders() {
  const id = key("STRAVA_CLIENT_ID"), sec = key("STRAVA_CLIENT_SECRET");
  if (!id || !sec) return [];
  return [{ providerId: "strava", name: "Strava", clientId: id, clientSecret: sec, authorizationUrl: "https://www.strava.com/oauth/authorize",
    scopes: ["read,activity:read_all"], pkce: false, disableSignUp: true, disableImplicitSignUp: true, authorizationUrlParams: { approval_prompt: "auto" },
    async getToken({ code }: { code: string }) { return (await import("./features/strava.js")).exchange(code); },
    async getUserInfo(tokens: { accessToken?: string }) { return (await import("./features/strava.js")).userInfo(tokens.accessToken!); } }];
}
const CONTRIBUTOR_CONFIG = {
  openstreetmap: { name: "OpenStreetMap", clientId: () => env("OSM_CLIENT_ID"), clientSecret: () => env("OSM_CLIENT_SECRET"),
    authorizationUrl: "https://www.openstreetmap.org/oauth2/authorize", tokenUrl: "https://www.openstreetmap.org/oauth2/token", scopes: ["read_prefs"] },
  wikimedia: { name: "Wikimedia", clientId: () => env("WIKIMEDIA_CLIENT_ID"), clientSecret: () => env("WIKIMEDIA_CLIENT_SECRET"),
    authorizationUrl: "https://meta.wikimedia.org/w/rest.php/oauth2/authorize", tokenUrl: "https://meta.wikimedia.org/w/rest.php/oauth2/access_token", scopes: [] as string[] },
};

/** Constant-time string comparison for shared secrets (cron, push webhook). */
export function safeEqual(got: string, want: string): boolean {
  const a = Buffer.from(got), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}
const PLACEHOLDER_DOMAIN = "members.internetadventurer.invalid";   // when Foursquare shares no (free) address

type FsqUser = { id: string; firstName?: string; lastName?: string; handle?: string; homeCity?: string;
  photo?: { prefix?: string; suffix?: string }; contact?: { email?: string } };

async function fsqProfile(token: string): Promise<FsqUser> {
  const url = new URL(`${fsq.apiBase()}/users/self`);
  url.search = new URLSearchParams({ oauth_token: token, v: fsq.version }).toString();
  const r = await fetch(url, { headers: { "Accept-Language": "en" } });
  if (!r.ok) throw new Error(`Foursquare profile: ${r.status}`);
  return ((await r.json()) as any).response.user;
}

const fullName = (p: FsqUser) => [p.firstName, p.lastName].filter(Boolean).join(" ") || p.id;
const photoUrl = (p: FsqUser) => (p.photo?.prefix ? `${p.photo.prefix}128x128${p.photo.suffix}` : null);

async function freeHandle(p: FsqUser): Promise<string> {
  const base = ((p.handle || [p.firstName, p.lastName].filter(Boolean).join("-") || `traveller-${p.id}`)
    .toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30)) || `traveller-${p.id}`;
  for (let n = 1; ; n++) {
    const h = n === 1 ? base : `${base}-${n}`;
    const taken = await db().select({ id: user.id }).from(user).where(eq(user.handle, h)).limit(1);
    if (!taken.length) return h;
  }
}

/** The Foursquare profile of the sign-in in progress: the create hook reads it to fill server-only fields. */
export const signInContext = new AsyncLocalStorage<{ profile?: FsqUser; refused?: string }>();

const decrypt = (data: string) => symmetricDecrypt({ key: secret(), data });

// ------------------------------------------------------------------------------- approval (admin plugin)
const ac = createAccessControl(defaultStatements);
const ROLES = { admin: ac.newRole(adminAc.statements), member: ac.newRole(userAc.statements), pending: ac.newRole(userAc.statements) };
const MEMBER_ROLES = ["admin", "member"];
/** Approved = an admin or member who isn't banned. */
export const APPROVED = and(inArray(user.role, MEMBER_ROLES), eq(user.banned, false));
export const isApproved = (u: Pick<Member, "role" | "banned">) => MEMBER_ROLES.includes(u.role) && !u.banned;
export const isAdmin = (u: Pick<Member, "role">) => u.role === "admin";
type Status = "approved" | "pending" | "rejected";
export const statusOf = (u: Pick<Member, "role" | "banned">): Status => (u.banned ? "rejected" : isApproved(u) ? "approved" : "pending");

/** The member's real address, or null for the placeholder. */
export const contactEmail = (u: Pick<Member, "email">) => (u.email.endsWith(`@${PLACEHOLDER_DOMAIN}`) ? null : u.email);

/** Every sign-in but a passkey asks for the second step when a member has turned it on. */
const TWO_STEP_PATHS = ["/sign-in/email", "/magic-link/verify", "/oauth2/callback/:providerId", "/callback/:id"];
/** These end in a browser redirect, so a pending second step goes to the login page's code step instead. */
const TWO_STEP_REDIRECTS = ["/magic-link/verify", "/oauth2/callback/:providerId", "/callback/:id"];

const twoStep = twoFactorPlugin({ issuer: "Internet Adventurer", allowPasswordless: true, backupCodeOptions: { amount: 10, length: 10 } });
{
  // widen the plugin's own sign-in gate (it stays first among the after hooks) beyond password sign-in
  const gate = twoStep.hooks?.after?.[0];
  if (gate) gate.matcher = (ctx) => TWO_STEP_PATHS.includes(ctx.path ?? "");
}

/** A link or Foursquare sign-in that still needs its second step: the gate answered with JSON, but the browser
 * expects a redirect. A plugin of its own so it runs after the gate. */
const twoStepRedirect = {
  id: "two-step-redirect",
  hooks: { after: [{
    matcher: (ctx: { path?: string }) => TWO_STEP_REDIRECTS.includes(ctx.path ?? ""),
    handler: createAuthMiddleware(async (ctx) => {
      const r = ctx.context.returned as { twoFactorRedirect?: boolean } | undefined;
      if (!(r && typeof r === "object" && "twoFactorRedirect" in r && r.twoFactorRedirect)) return;
      const q = (ctx.query ?? {}) as { callbackURL?: string };
      const next = q.callbackURL?.startsWith("/") && !q.callbackURL.startsWith("//") ? q.callbackURL : "/";
      throw ctx.redirect(`${LOGIN_PATH}?two-step=1&next=${encodeURIComponent(next)}`);
    }),
  }] },
} satisfies BetterAuthPlugin;

const PROFILE_LIMITS = { name: 80, homeCity: 120 };
const stripCtl = (v: string) => v.replace(/[\u0000-\u001f\u007f]/g, "").trim();

export const auth = betterAuth({
  appName: "Internet Adventurer",
  baseURL: siteUrl(),
  basePath: "/api/authentication",
  secret: secret(),
  database: drizzleAdapter(db(), { provider: "pg", schema: { user, session, account, verification, passkey, twoFactor } }),
  // no cookie cache: signing out a device, or declining an applicant, must take effect on the next request
  session: { expiresIn: 30 * 86400, updateAge: 86400, freshAge: 86400 },
  onAPIError: { errorURL: `${siteUrl()}${LOGIN_PATH}` },   // sign-in failures land on the login page with ?error=<code>
  // linking is explicit (a signed-in member connects Foursquare); its placeholder address never matches anyone's email
  account: { encryptOAuthTokens: true, accountLinking: { enabled: true, allowDifferentEmails: true, trustedProviders: [PROVIDER, "openstreetmap", "wikimedia", "strava"] } },
  emailAndPassword: {
    enabled: true, requireEmailVerification: true, minPasswordLength: 10, maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true, resetPasswordTokenExpiresIn: 3600,
    async sendResetPassword({ user: u, url }) { await mailer.resetPassword(u.name, u.email, url); },
  },
  advanced: { database: { generateId: () => crypto.randomUUID() } },
  emailVerification: {
    sendOnSignUp: true, autoSignInAfterVerification: true,
    expiresIn: 3600,
    // a new account confirms its address; a change of address confirms the new one
    async sendVerificationEmail({ user: u, url }) {
      if (u.emailVerified) await mailer.verifyEmail(u.name, u.email, url); else await mailer.confirmSignUp(u.name, u.email, url);
    },
  },
  user: {
    changeEmail: { enabled: true },   // always verified: the link goes to the new address
    deleteUser: {
      enabled: true,
      async beforeDelete(u: any) {
        if (u.role === "admin") throw new APIError("BAD_REQUEST", { message: "The administrator account can't be deleted." });
      },
      // remembered (outside the backed-up tables) so a restore never brings a deleted account back
      async afterDelete(u: any) {
        const { stateGet, stateSet } = await import("./features/settings.js");
        const gone = await stateGet<string[]>("deleted_users", []);
        if (!gone.includes(u.id)) await stateSet("deleted_users", [...gone, u.id].slice(-5000));
        // facts they contributed stay as open data (CC0), without their name
        const { db } = await import("./db/client.js");
        const { sql } = await import("drizzle-orm");
        await db().execute(sql`update claims set contributor = null, source_ref = null where contributor = ${u.id} or (source_id = 'community' and source_ref = ${u.id})`);
        // and when: backups keep a deleted member for at most 30 days (archive.scrubDeleted)
        const at = await stateGet<Record<string, number>>("deleted_users_at", {});
        await stateSet("deleted_users_at", { ...at, [u.id]: Math.floor(Date.now() / 1000) });
        // their offline copies go at once (they're a cache, not a backup)
        await import("./features/offline.js").then((o) => o.dropMember(u.id)).catch((e) => console.error(`offline copies of ${u.id} not deleted`, e));
        // and their location history on object storage (the table rows go with the account)
        await import("./features/storage.js").then((s) => s.delPrefix(`points/${u.id}/`)).catch((e) => console.error(`points of ${u.id} not deleted`, e));
        await import("./features/storage.js").then((s) => s.delPrefix(`photos/${u.id}/`)).catch((e) => console.error(`photo thumbnails of ${u.id} not deleted`, e));
        // their tours went with the account; the tours' stops have no owner column, so they're cleared here (and by the clean-up)
        await import("./features/tours.js").then((t) => t.dropOrphanStops()).catch((e) => console.error(`tour stops of ${u.id} not deleted`, e));
      },
    },
    additionalFields: {
      homeCity: { type: "string", required: false, input: true },
      isPublic: { type: "boolean", required: false, input: true },
      showLevel: { type: "boolean", required: false, input: true },
      allowWrites: { type: "boolean", required: false, input: true },
      ...Object.fromEntries(["fsqId", "handle", "syncState", "syncMessage"].map((k) => [k, { type: "string", required: false, input: false }])),
      ...Object.fromEntries(["decidedAt", "lastSeen", "lastTick", "lastDaily"].map((k) => [k, { type: "number", required: false, input: false }])),
    } as const,
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/update-user") return;
      const b = (ctx.body ?? {}) as Record<string, unknown>;
      for (const k of ["image", "email"]) if (k in b) throw new APIError("BAD_REQUEST", { message: `${k} can't be changed here.` });
      if ("name" in b) {
        const v = stripCtl(String(b.name ?? ""));
        if (!v || v.length > PROFILE_LIMITS.name) throw new APIError("BAD_REQUEST", { message: `Name must be 1–${PROFILE_LIMITS.name} characters.` });
        b.name = v;
      }
      if ("homeCity" in b) {
        const v = b.homeCity == null ? "" : stripCtl(String(b.homeCity));
        if (v.length > PROFILE_LIMITS.homeCity) throw new APIError("BAD_REQUEST", { message: `Home city must be at most ${PROFILE_LIMITS.homeCity} characters.` });
        b.homeCity = v || null;
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/update-user" || !ctx.context.session) return;
      const b = (ctx.body ?? {}) as Record<string, unknown>;
      await onProfileChange(ctx.context.session.user.id, { allowWrites: "allowWrites" in b, isPublic: "isPublic" in b || "showLevel" in b || "name" in b || "homeCity" in b,
        switches: "isPublic" in b || "showLevel" in b });
    }),
  },
  plugins: [
    // passkeys are bound to the site's own host (internetadventurer.com in production, localhost in development)
    passkeys({ rpID: new URL(siteUrl()).hostname, rpName: "Internet Adventurer", origin: new URL(siteUrl()).origin }),
    twoStep,
    twoStepRedirect,
    // email sign-in links: only for existing accounts with a real address (sign up with email and password)
    magicLink({
      // links sent with the archive email last a day; a link you ask for yourself lasts 15 minutes
      disableSignUp: true, expiresIn: 24 * 3600,
      async sendMagicLink({ email, url, token, metadata }) {
        const u = (await db().select({ name: user.name, email: user.email }).from(user).where(eq(user.email, email)).limit(1))[0];
        if (!u || email.endsWith(`@${PLACEHOLDER_DOMAIN}`)) return;   // no account: say nothing, send nothing
        if (metadata?.purpose !== "archive")
          await db().update(verification).set({ expiresAt: new Date(Date.now() + 15 * 60_000) }).where(eq(verification.identifier, `magic-link:${token}`));
        await mailer.magicLink(u.name, email, url, metadata?.purpose);
      },
    }),
    admin({ ac, roles: ROLES, defaultRole: "pending", adminRoles: ["admin"],
      bannedUserMessage: "Your beta request wasn't approved. Check your email for the reason." }),
    genericOAuth({
      config: [{
        providerId: PROVIDER,
        name: "Foursquare",
        clientId: fsq.clientId(),
        clientSecret: fsq.clientSecret(),
        authorizationUrl: fsq.authUrl(),
        tokenUrl: fsq.tokenUrl(),
        redirectURI: fsq.redirectUri(),
        pkce: false,                      // Foursquare's v2 OAuth predates PKCE
        scopes: [],
        // Foursquare exchanges the code with a GET, and the redirect_uri must be the registered one sent at
        // authorize time; Better Auth would pass its internal callback path here, so it's set explicitly.
        async getToken({ code }) {
          const url = new URL(fsq.tokenUrl());
          url.search = new URLSearchParams({ client_id: fsq.clientId(), client_secret: fsq.clientSecret(),
            grant_type: "authorization_code", redirect_uri: fsq.redirectUri(), code }).toString();
          const r = await fetch(url);
          const body = (await r.json().catch(() => ({}))) as { access_token?: string; error?: string; meta?: { errorType?: string } };
          if (!r.ok || !body.access_token) {
            const why = body.error ?? body.meta?.errorType ?? "no token";
            const store = signInContext.getStore();
            if (store && why === "access_denied") store.refused = why;   // the callback route turns this into its own message
            throw new Error(`Foursquare token exchange failed (${r.status} ${why})`);
          }
          return { accessToken: body.access_token, tokenType: "bearer" };
        },
        async getUserInfo(tokens) {
          const p = await fsqProfile(tokens.accessToken!);
          const store = signInContext.getStore();
          if (store) store.profile = p;
          // A per-account placeholder keeps sign-in keyed to the Foursquare account (never matched by email);
          // the create hook swaps in the real address. Profiles are edited here afterwards, so no override.
          return { id: String(p.id), name: fullName(p), image: photoUrl(p) ?? undefined, emailVerified: false,
            email: `fsq-${p.id}@${PLACEHOLDER_DOMAIN}` };
        },
        overrideUserInfo: false,
      },
      // OpenStreetMap and Wikimedia: linked from Account › Connections to become a Contributor, never a way to sign up
      ...contributorProviders(), ...stravaProviders()],
    }),
  ],
  databaseHooks: {
    user: {
      create: {
        async before(u: any) {
          const viaFsq = signInContext.getStore()?.profile;
          const [{ n }] = await db().select({ n: count() }).from(user);
          const owner = env("OWNER_EMAIL")?.trim().toLowerCase();
          if (!viaFsq) {   // our own account: email and password (or an administrator creating one)
            const mail = String(u.email).trim().toLowerCase();
            const isOwner = n === 0 || (Boolean(owner) && mail === owner);
            return { data: { ...u, email: mail, fsqId: null, homeCity: null, handle: await freeHandle({ id: crypto.randomUUID().slice(0, 8), firstName: u.name }),
              role: isOwner ? "admin" : "pending", allowWrites: false, isPublic: false, lastSeen: Math.floor(Date.now() / 1000) } };
          }
          const { setting } = await import("./config.js");
          if (!setting<boolean>("auth.foursquare_signup"))
            throw new APIError("FORBIDDEN", { message: "Create your account with your email first, then connect Foursquare from your Account page to import your history." });
          const p: FsqUser = viaFsq;
          const mail = p.contact?.email?.trim().toLowerCase();
          const free = mail?.includes("@") && !(await db().select({ id: user.id }).from(user).where(eq(user.email, mail)).limit(1)).length;
          const isOwner = n === 0 || (Boolean(owner) && mail === owner);   // the first account is always the administrator
          return { data: { ...u, email: free ? mail : u.email, fsqId: String(p.id), homeCity: p.homeCity ?? null,
            handle: await freeHandle(p), role: isOwner ? "admin" : "pending", allowWrites: false, isPublic: false,
            lastSeen: Math.floor(Date.now() / 1000) } };
        },
      },
      update: {   // opening the change-email link proves the new address
        async before(data: any, ctx) {
          if (ctx?.path === "/verify-email" && data.email) return { data: { ...data, emailVerified: true } };
        },
      },
    },
    account: {
      create: {
        // connecting Foursquare: remember the Foursquare id (real-time pushes find the member by it) and start the import
        async after(a: any) {
          if (a.providerId === "openstreetmap" || a.providerId === "wikimedia") {
            const { justLinked, linked } = await import("./features/contributors.js");
            const seen = justLinked.get(`${a.providerId}:${a.accountId}`); justLinked.delete(`${a.providerId}:${a.accountId}`);
            if (seen) await db().execute(sqlTag`insert into contributor_stats(user_id, provider, username, total, baseline, linked_at, checked_at)
              values (${a.userId}, ${a.providerId}, ${seen.username}, ${seen.total}, ${seen.total}, ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)})
              on conflict (user_id, provider) do update set username = excluded.username, total = excluded.total, checked_at = excluded.checked_at`);
            else await linked(a.userId, a.providerId, String(a.accountId), null);
            return;
          }
          if (a.providerId === "strava") { await (await import("./features/strava.js")).linked(a.userId, String(a.accountId)); return; }
          if (a.providerId !== PROVIDER) return;
          await db().update(user).set({ fsqId: String(a.accountId) }).where(and(eq(user.id, a.userId), isNull(user.fsqId)));
          const [u] = await db().select({ role: user.role, banned: user.banned }).from(user).where(eq(user.id, a.userId)).limit(1);
          if (u && isApproved(u)) await wake(a.userId).catch(() => {});
        },
      },
    },
    session: {
      create: {
        async after(s: any) {
          await db().update(user).set({ lastSeen: Math.floor(Date.now() / 1000) }).where(eq(user.id, s.userId));
          await ensureAdministrator(s.userId);
          // an approved member who has never synced starts right away (not at the next 30-minute cron)
          const [u] = await db().select({ role: user.role, banned: user.banned, lastTick: user.lastTick }).from(user).where(eq(user.id, s.userId)).limit(1);
          const linked = (await db().select({ id: account.id }).from(account).where(and(eq(account.userId, s.userId), eq(account.providerId, PROVIDER))).limit(1)).length > 0;
          if (!linked) return;   // nothing to import until Foursquare (or another source) is connected
          if (u && isApproved(u) && u.lastTick == null) await wake(s.userId).catch(() => {});
          // returning members: refresh every list at most twice a day so curators' changes reach Best and the community
          else if (u && isApproved(u)) await import("./sync/worker.js").then((w) => w.reindexLists(s.userId, 12 * 3600)).catch(() => {});
        },
      },
    },
  },
});

/** Checked at every sign-in: there is always an administrator (the first account; the oldest one if none is
 * left), and the account whose email is OWNER_EMAIL is one too, so setting it later takes effect at its next sign-in. */
async function ensureAdministrator(uid: string): Promise<void> {
  const promote = { role: "admin", banned: false, banReason: null, banExpires: null };
  const [anyAdmin] = await db().select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
  if (!anyAdmin) {
    const [first] = await db().select({ id: user.id }).from(user).orderBy(asc(user.createdAt), asc(user.id)).limit(1);
    if (first) await db().update(user).set(promote).where(eq(user.id, first.id));
  }
  const owner = env("OWNER_EMAIL")?.trim().toLowerCase();
  if (owner) await db().update(user).set(promote).where(and(eq(user.id, uid), eq(user.email, owner), ne(user.role, "admin")));
}

/** Side effects of a profile change, registered by the app (keeps this module free of sync imports). */
let onProfileChange: (uid: string, changed: { allowWrites: boolean; isPublic: boolean; switches: boolean }) => Promise<void> = async () => {};
export const setProfileChangeHandler = (fn: typeof onProfileChange) => { onProfileChange = fn; };

export type Member = typeof user.$inferSelect;

/** The member's Foursquare access token (decrypted), or null when they need to sign in again. */
export async function fsqToken(uid: string): Promise<string | null> {
  const [a] = await db().select({ t: account.accessToken }).from(account)
    .where(and(eq(account.userId, uid), eq(account.providerId, PROVIDER))).limit(1);
  if (!a?.t) return null;
  try { return await decrypt(a.t); } catch { return null; }
}
