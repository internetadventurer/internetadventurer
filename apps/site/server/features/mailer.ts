/** Transactional email (beta approvals / denials, email-change verification) through Resend. Plain messages, no tracking pixels.
 * The wording of each is a template (email-templates.ts) the administrator can change in Admin › Content.
 * Without RESEND_API_KEY nothing is sent and callers get {sent: false, skipped} so the admin UI can say so. */
import { Resend } from "resend";
import { setting } from "../config.js";
import { env, siteUrl } from "../env.js";
import { count } from "./costs.js";
import * as content from "./content.js";
import { EMAIL_BY_KEY, fill, parseTemplate } from "./email-templates.js";
import { escapeHtml, safeHref, toHtml } from "./markdown.js";

export const sender = () => setting("email.from") || `Internet Adventurer <help@${setting("email.domain")}>`;
/** Where the contact page's messages go. */
export const contactTo = () => setting("email.contact") || `help@${setting("email.domain")}`;
export const configured = () => Boolean(env("RESEND_API_KEY"));

/** Tests capture mail here instead of calling Resend. @public (tests) */
export const outbox: { to: string; subject: string; text: string; html: string; headers?: Record<string, string>; replyTo?: string }[] = [];

const wrap = (inner: string) => `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0B1F4D">${inner}</div>`;
/** Plain text as HTML paragraphs (reports and anything not from a template). */
const html = (text: string) => wrap(text.trim().split("\n\n").map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join(""));

async function send(to: string | null, subject: string, text: string, htmlBody = html(text), headers?: Record<string, string>, replyTo?: string) {
  if (!to) return { sent: false, skipped: "no email address on file" };
  if (env("MAIL_CAPTURE") === "1") { outbox.push({ to, subject, text, html: htmlBody, ...(headers ? { headers } : {}), ...(replyTo ? { replyTo } : {}) }); return { sent: true, id: `test-${outbox.length}` }; }
  if (!configured()) return { sent: false, skipped: "email not configured (RESEND_API_KEY)" };
  count("emails");
  try {
    const { data, error } = await new Resend(env("RESEND_API_KEY")).emails.send({ from: sender(), to: [to], subject, text,
      html: htmlBody, ...(headers ? { headers } : {}), ...((replyTo || setting("email.reply_to")) ? { replyTo: replyTo || setting("email.reply_to") } : {}) });
    return error ? { sent: false, error: `Resend: ${error.message}`.slice(0, 200) } : { sent: true, id: data?.id };
  } catch (e) { // never fail the admin action because email is down
    return { sent: false, error: String(e).slice(0, 200) };
  }
}

/**
 * One email from its template (Admin › Content's version when there is one, else the default in email-templates.ts):
 * the subject and text with the values filled in, and the Markdown rendered to HTML with the values filled in after,
 * escaped (a link placeholder becomes a link). @public (Admin › Content's preview)
 */
export function render(key: string, source: string, vars: Record<string, string>) {
  const t = EMAIL_BY_KEY.get(key)!;
  const { subject, body } = parseTemplate(source);
  const tokens: string[] = [];
  const marked = body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, k: string) => { tokens.push(k); return `iavar${tokens.length - 1}x`; });
  const value = (k: string) => {
    const v = vars[k] ?? "";
    return t.links?.includes(k) && /^https?:\/\//.test(v) ? `<a href="${escapeHtml(v)}">${escapeHtml(v)}</a>` : escapeHtml(v).replace(/\n/g, "<br>");
  };
  const href = (k: string) => { const v = vars[k] ?? ""; return safeHref(v) ? escapeHtml(v) : "#"; };
  const htmlBody = toHtml(marked).replace(/href="iavar(\d+)x"/g, (_m, i: string) => `href="${href(tokens[Number(i)])}"`)
    .replace(/iavar(\d+)x/g, (_m, i: string) => value(tokens[Number(i)])).replace(/<p>\s*<\/p>\n?/g, "");
  return { subject: fill(subject, vars).replace(/\s+/g, " ").trim(), text: fill(body, vars).trim(), html: wrap(htmlBody) };
}
const template = async (key: string, to: string | null, vars: Record<string, string>) => {
  const m = render(key, await content.text(key), vars);
  return send(to, m.subject, m.text, m.html);
};
const firstName = (name: string | null) => (name || "there").split(" ")[0];

/** Confirm a newsletter subscription (double opt-in): nothing is sent to the address until this link is used. */
export const newsletterConfirm = (to: string, url: string) => template("email-newsletter-confirm", to, { first: "there", site: siteUrl(), url });

/**
 * One newsletter issue to one subscriber, with one-click unsubscribe (RFC 8058): a link in the message and the
 * List-Unsubscribe headers mail apps show as their own "Unsubscribe" button.
 */
export function newsletterIssue(to: string, subject: string, intro: string, items: { title: string; summary: string | null; url: string }[], unsubscribe: string, oneClick: string) {
  const list = items.map((i) => `${i.title}\n${i.summary ? `${i.summary}\n` : ""}${i.url}`).join("\n\n");
  const text = `${intro.trim()}\n\n${list}\n\n--\nYou subscribed to Internet Adventurer's newsletter. Unsubscribe in one click: ${unsubscribe}`;
  const body = `${toHtml(intro)}${items.map((i) => `<h3 style="margin:20px 0 4px"><a href="${escapeHtml(i.url)}">${escapeHtml(i.title)}</a></h3>`
    + (i.summary ? `<p style="margin:0">${escapeHtml(i.summary)}</p>` : "")).join("")}`
    + `<p style="margin-top:28px;font-size:13px;color:#5b6b8c">You subscribed to Internet Adventurer's newsletter. <a href="${escapeHtml(unsubscribe)}">Unsubscribe</a> in one click.</p>`;
  return send(to, subject, text, wrap(body), { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
}

/** A plain operations report to an administrator (clean-up, failover). */
export const opsReport = (to: string, subject: string, text: string) => send(to, subject, text);

export function decision(name: string | null, to: string | null, status: string, reason: string | null) {
  const vars = { first: firstName(name), site: siteUrl() };
  if (status === "approved") return template("email-approved", to, { ...vars, admin_note: reason ? `A note from the admin: ${reason}` : "" });
  return template("email-denied", to, { ...vars, reason: reason || "not specified" });
}

/** Better Auth's change-email verification: the link goes to the new address and expires in an hour. */
export const verifyEmail = (name: string | null, to: string, url: string) => template("email-verify", to, { first: firstName(name), site: siteUrl(), url });

/** Confirm a new account's address (sent on sign-up). */
export const confirmSignUp = (name: string | null, to: string, url: string) => template("email-confirm", to, { first: firstName(name), site: siteUrl(), url });

/** A password reset link. */
export const resetPassword = (name: string | null, to: string, url: string) => template("email-reset", to, { first: firstName(name), site: siteUrl(), url });

/** A one-time sign-in link, or the "your archive is ready" note that carries one. */
export const magicLink = (name: string | null, to: string, url: string, purpose?: string) =>
  template(purpose === "archive" ? "email-archive" : "email-signin", to, { first: firstName(name), site: siteUrl(), url });

/** A safety alert to someone in a member's emergency circle: an SOS, or a plan they didn't mark safe in time. */
export function safetyAlert(to: string | null, a: { from: string; to: string; reason: "sos" | "overdue"; plan: { what: string; place: string | null; backBy: number } | null;
  url: string; hours: number; note: string }) {
  const when = (t: number) => new Date(t * 1000).toUTCString().replace(":00 GMT", " UTC");
  const plan = a.plan ? `Their plan: ${a.plan.what}${a.plan.place ? ` (${a.plan.place})` : ""}, back by ${when(a.plan.backBy)}.` : "";
  return template(a.reason === "sos" ? "email-sos" : "email-overdue", to, { first: firstName(a.to), from: a.from, plan, url: a.url, hours: String(a.hours), note: a.note });
}

/** A message from the contact page, to the contact address, with the sender as reply-to so answering just works. */
export function contactMessage(m: { name: string; email: string; topic: string; message: string; member: string | null }) {
  const text = `${m.message}\n\nFrom: ${m.name} <${m.email}>${m.member ? `\nSigned in as: @${m.member}` : ""}\nTopic: ${m.topic}\nSent from the contact page at ${siteUrl()}/contact`;
  return send(contactTo(), `[Contact] ${m.topic}: ${m.name}`.slice(0, 150), text, html(text), undefined, m.email);
}
