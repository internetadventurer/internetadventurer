/**
 * The newsletter: new journeys from our explorers, now and then.
 *
 * Like a mailing list run by a careful librarian: you're added only after you confirm from your own inbox (double
 * opt-in), every issue is put together from published journeys and read by an editor before it goes out, and every
 * issue carries a one-click way off the list (a link, and the List-Unsubscribe headers mail apps turn into a button).
 * We keep the address, how it joined and its state; the link's token is stored only as a hash.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db, queryOne, queryRows } from "../db/client.js";
import { env, siteUrl } from "../env.js";
import * as mailer from "./mailer.js";
import { isEditor } from "./publishing.js";

const now = () => Math.floor(Date.now() / 1000);
const newId = () => randomBytes(9).toString("base64url");
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const bad = (m: string, s: 400 | 403 | 404 | 409 | 429 = 400) => new HTTPException(s, { message: m });
const EMAIL = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,190}\.[a-z]{2,}$/i;
const MAX_SEND = 5_000;   // one request sends at most this many; a bigger list needs a queue first

/** A subscriber's unsubscribe token: their id, signed, so every link they were ever sent keeps working. */
const sign = (id: string) => createHmac("sha256", `newsletter:${env("BETTER_AUTH_SECRET") ?? ""}`).update(id).digest("base64url").slice(0, 32);
const unsubToken = (id: string) => `${id}.${sign(id)}`;
function idFrom(token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
// links in emails open a page with a button (mail scanners follow links; only a person presses the button)
const link = (path: "confirm" | "unsubscribe", token: string) => `${siteUrl()}/newsletter?${path}=${encodeURIComponent(token)}`;
const oneClick = (token: string) => `${siteUrl()}/api/v1/public/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;

async function perHour(key: string, limit: number) {
  const hour = new Date().toISOString().slice(0, 13);
  const r = (await db().execute(sql`insert into service_quota(name, period, used) values (${key}, ${hour}, 1)
    on conflict (name, period) do update set used = service_quota.used + 1 returning used`)).rows[0] as any;
  if (Number(r.used) > limit) throw bad("That's a lot of sign-ups from here: try again in an hour.", 429);
}

/**
 * Subscribe an address. A new or unconfirmed one gets a confirmation email; a confirmed one is left as it is. The answer
 * is the same either way, so the form can't be used to find out who's subscribed.
 */
export async function subscribe(rawEmail: unknown, from: { who: string; userId?: string | null; verified?: boolean }) {
  const email = String(rawEmail ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) throw bad("That doesn't look like an email address.");
  await perHour(`newsletter_signup:${from.who}`, 5);
  const token = randomBytes(24).toString("base64url");
  const have = await queryOne<any>(db(), sql`select * from newsletter_subscribers where email = ${email}`);
  // a member's own, verified address needs no confirmation email: they proved it when they verified it
  const direct = Boolean(from.userId && from.verified);
  if (!have) {
    await db().execute(sql`insert into newsletter_subscribers(id, email, user_id, state, token_hash, source, created_at, confirmed_at)
      values (${newId()}, ${email}, ${from.userId ?? null}, ${direct ? "confirmed" : "pending"}, ${hash(token)}, ${from.userId ? "account" : "public"},
        ${now()}, ${direct ? now() : null})`);
  } else if (have.state !== "confirmed") {
    await db().execute(sql`update newsletter_subscribers set state = ${direct ? "confirmed" : "pending"}, token_hash = ${hash(token)},
      user_id = coalesce(user_id, ${from.userId ?? null}), confirmed_at = ${direct ? now() : null}, unsubscribed_at = null where id = ${have.id}`);
  } else return { ok: true, state: from.userId ? "confirmed" : "check-inbox" };
  if (!direct) await mailer.newsletterConfirm(email, link("confirm", token));
  return { ok: true, state: direct ? "confirmed" : "check-inbox" };
}

export async function confirm(token: string) {
  const r = await queryOne<any>(db(), sql`update newsletter_subscribers set state = 'confirmed', confirmed_at = ${now()}
    where token_hash = ${hash(token)} and state = 'pending' returning id`);
  if (r) return "confirmed";
  const have = await queryOne<any>(db(), sql`select state from newsletter_subscribers where token_hash = ${hash(token)}`);
  return have?.state === "confirmed" ? "confirmed" : "invalid";
}

export async function unsubscribe(token: string) {
  const id = idFrom(token);
  if (!id) return "invalid";
  const r = await queryOne<any>(db(), sql`update newsletter_subscribers set state = 'unsubscribed', unsubscribed_at = coalesce(unsubscribed_at, ${now()})
    where id = ${id} returning id`);
  return r ? "unsubscribed" : "invalid";
}

// ------------------------------------------------------------------------------------------- members' own
export async function mine(uid: string, email: string | null) {
  const r = await queryOne<any>(db(), sql`select state from newsletter_subscribers where user_id = ${uid} or (${email}::text is not null and email = lower(${email}))
    order by (state = 'confirmed') desc limit 1`);
  return { state: (r?.state ?? "none") as string, email };
}
export async function leave(uid: string, email: string | null) {
  await db().execute(sql`update newsletter_subscribers set state = 'unsubscribed', unsubscribed_at = ${now()}
    where (user_id = ${uid} or (${email}::text is not null and email = lower(${email}))) and state <> 'unsubscribed'`);
  return mine(uid, email);
}

// ------------------------------------------------------------------------------------------------ issues
async function requireEditor(uid: string) { if (!(await isEditor(uid))) throw bad("Only editors can do that.", 403); }
const str = (v: unknown, max: number) => { const s = v == null ? "" : String(v).trim(); return s ? s.slice(0, max) : null; };

/** Journeys published since the last issue went out: the default contents of a new one. */
async function sinceLastIssue() {
  const last = await queryOne<{ at: number }>(db(), sql`select max(sent_at) at from newsletter_issues where state = 'sent'`);
  return queryRows<any>(db(), sql`select slug, title, summary, published_at from publications where state = 'approved'
    and published_at > ${last?.at ?? 0} order by published_at limit 20`);
}

async function itemsOf(slugs: string[]) {
  if (!slugs.length) return [];
  const rows = await queryRows<any>(db(), sql`select slug, title, summary from publications where state = 'approved'
    and slug in (${sql.join(slugs.map((s) => sql`${s}`), sql`, `)})`);
  const by = new Map(rows.map((r) => [r.slug, r]));
  return slugs.map((s) => by.get(s)).filter(Boolean).map((r: any) => ({ slug: r.slug, title: r.title, summary: r.summary, url: `${siteUrl()}/journey/${r.slug}` }));
}

export async function desk(uid: string) {
  await requireEditor(uid);
  const counts = await queryOne<any>(db(), sql`select count(*) filter (where state = 'confirmed')::int confirmed,
    count(*) filter (where state = 'pending')::int pending, count(*) filter (where state = 'unsubscribed')::int unsubscribed from newsletter_subscribers`);
  const issues = await queryRows<any>(db(), sql`select * from newsletter_issues order by created_at desc limit 20`);
  return { subscribers: counts, recent: await sinceLastIssue(), issues: await Promise.all(issues.map(async (i) => ({
    id: i.id, subject: i.subject, intro: i.intro, state: i.state, created_at: i.created_at, sent_at: i.sent_at, sent_count: i.sent_count,
    failed_count: i.failed_count, items: await itemsOf((i.items as any[]).map((x) => x.slug)) }))) };
}

export async function createIssue(uid: string, b: { subject?: string; intro?: string; slugs?: string[] }) {
  await requireEditor(uid);
  const slugs = Array.isArray(b.slugs) ? b.slugs.map(String).slice(0, 20) : (await sinceLastIssue()).map((r) => r.slug);
  const subject = str(b.subject, 150) ?? `New journeys from our explorers, ${new Date().toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`;
  const id = newId();
  await db().execute(sql`insert into newsletter_issues(id, subject, intro, items, created_by, created_at, updated_at)
    values (${id}, ${subject}, ${str(b.intro, 5000) ?? ""}, ${JSON.stringify(slugs.map((slug) => ({ slug })))}::jsonb, ${uid}, ${now()}, ${now()})`);
  return desk(uid);
}

export async function editIssue(uid: string, id: string, b: { subject?: string; intro?: string; slugs?: string[] }) {
  await requireEditor(uid);
  const i = await queryOne<any>(db(), sql`select * from newsletter_issues where id = ${id}`);
  if (!i) throw bad("No such issue.", 404);
  if (i.state !== "draft") throw bad("It has been sent: it can't change now.", 409);
  const subject = b.subject === undefined ? i.subject : str(b.subject, 150);
  if (!subject) throw bad("Give the issue a subject.");
  const items = b.slugs === undefined ? i.items : (b.slugs ?? []).map((slug: string) => ({ slug: String(slug) }));
  await db().execute(sql`update newsletter_issues set subject = ${subject}, intro = ${b.intro === undefined ? i.intro : str(b.intro, 5000) ?? ""},
    items = ${JSON.stringify(items)}::jsonb, updated_at = ${now()} where id = ${id}`);
  return desk(uid);
}

export async function preview(uid: string, id: string) {
  await requireEditor(uid);
  const i = await queryOne<any>(db(), sql`select * from newsletter_issues where id = ${id}`);
  if (!i) throw bad("No such issue.", 404);
  const items = await itemsOf((i.items as any[]).map((x) => x.slug));
  return { subject: i.subject, intro: i.intro, items };
}

/** An editor approves the issue and it goes to every confirmed subscriber, each with their own unsubscribe link. */
export async function send(uid: string, id: string) {
  await requireEditor(uid);
  // claim the draft first, so a double click (or two editors) can't send it twice
  const i = await queryOne<any>(db(), sql`update newsletter_issues set state = 'sending', sent_by = ${uid}, updated_at = ${now()}
    where id = ${id} and state = 'draft' returning *`);
  if (!i) throw bad("It isn't a draft any more (already sent, or being sent).", 409);
  const items = await itemsOf((i.items as any[]).map((x) => x.slug));
  if (!items.length && !String(i.intro).trim()) {
    await db().execute(sql`update newsletter_issues set state = 'draft' where id = ${id}`);
    throw bad("The issue is empty: add a journey or an introduction.", 409);
  }
  const subs = await queryRows<any>(db(), sql`select id, email from newsletter_subscribers where state = 'confirmed' order by created_at limit ${MAX_SEND}`);
  let sent = 0, failed = 0;
  for (const s of subs) {
    const t = unsubToken(s.id);
    const r = await mailer.newsletterIssue(s.email, i.subject, i.intro, items, link("unsubscribe", t), oneClick(t));
    if (r.sent) sent++; else failed++;
  }
  await db().execute(sql`update newsletter_issues set state = 'sent', sent_at = ${now()}, sent_count = ${sent}, failed_count = ${failed} where id = ${id}`);
  return { ...(await desk(uid)), sent, failed };
}
