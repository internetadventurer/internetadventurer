/** Transactional email (beta approvals / denials, email-change verification) through Resend. Plain messages, no tracking pixels.
 * Without RESEND_API_KEY nothing is sent and callers get {sent: false, skipped} so the admin UI can say so. */
import { Resend } from "resend";
import { setting } from "../config.js";
import { env, siteUrl } from "../env.js";
import { count } from "./costs.js";

export const sender = () => setting("email.from") || `Internet Adventurer <hello@${setting("email.domain")}>`;
export const configured = () => Boolean(env("RESEND_API_KEY"));

/** Tests capture mail here instead of calling Resend. @public (tests) */
export const outbox: { to: string; subject: string; text: string }[] = [];

const html = (text: string) => `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0B1F4D">`
  + text.trim().split("\n\n").map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`).join("")
  + "</div>";

async function send(to: string | null, subject: string, text: string) {
  if (!to) return { sent: false, skipped: "no email address on file" };
  if (env("MAIL_CAPTURE") === "1") { outbox.push({ to, subject, text }); return { sent: true, id: `test-${outbox.length}` }; }
  if (!configured()) return { sent: false, skipped: "email not configured (RESEND_API_KEY)" };
  count("emails");
  try {
    const { data, error } = await new Resend(env("RESEND_API_KEY")).emails.send({ from: sender(), to: [to], subject, text,
      html: html(text), ...(setting("email.reply_to") ? { replyTo: setting("email.reply_to") } : {}) });
    return error ? { sent: false, error: `Resend: ${error.message}`.slice(0, 200) } : { sent: true, id: data?.id };
  } catch (e) { // never fail the admin action because email is down
    return { sent: false, error: String(e).slice(0, 200) };
  }
}

/** A plain operations report to an administrator (clean-up, failover). */
export const opsReport = (to: string, subject: string, text: string) => send(to, subject, text);

export function decision(name: string | null, to: string | null, status: string, reason: string | null) {
  const first = (name || "there").split(" ")[0], site = siteUrl();
  if (status === "approved") {
    return send(to, "You're in — welcome to Internet Adventurer", `Hi ${first},\n\nGood news: your Internet Adventurer beta access is approved.\n\n`
      + `Sign in at ${site} with Foursquare and your travel history will start syncing into your atlas. `
      + "A big history can take a few hours to finish; it carries on in the background.\n\n"
      + (reason ? `A note from the admin: ${reason}\n\n` : "")
      + `Your profile is public by default; you can make it private any time from your Account page.\n\nHappy exploring,\nInternet Adventurer\n${site}`);
  }
  return send(to, "About your Internet Adventurer beta request", `Hi ${first},\n\nThanks for your interest in Internet Adventurer. `
    + `We're not able to approve your beta access right now.\n\nReason: ${reason || "not specified"}\n\n`
    + "Your account data has not been synced. You can remove Internet Adventurer from your connected apps in "
    + `your Foursquare settings at any time.\n\nInternet Adventurer\n${site}`);
}

/** Better Auth's change-email verification: the link goes to the new address and expires in an hour. */
export function verifyEmail(name: string | null, to: string, url: string) {
  const first = (name || "there").split(" ")[0];
  return send(to, "Confirm your new Internet Adventurer email", `Hi ${first},\n\nConfirm this address for your Internet Adventurer `
    + `account by opening the link below (it expires in an hour):\n\n${url}\n\nIf you didn't ask for this, ignore this email; `
    + `nothing changes.\n\nInternet Adventurer\n${siteUrl()}`);
}

/** Confirm a new account's address (sent on sign-up). */
export function confirmSignUp(name: string | null, to: string, url: string) {
  const first = (name || "there").split(" ")[0];
  return send(to, "Confirm your email for Internet Adventurer", `Hi ${first},\n\nWelcome to Internet Adventurer. Confirm your email by `
    + `opening the link below (it expires in an hour), and you're in:\n\n${url}\n\nIf you didn't sign up, ignore this email; `
    + `no account is created without it.\n\nInternet Adventurer\n${siteUrl()}`);
}

/** A password reset link. */
export function resetPassword(name: string | null, to: string, url: string) {
  const first = (name || "there").split(" ")[0];
  return send(to, "Reset your Internet Adventurer password", `Hi ${first},\n\nOpen the link below to choose a new password `
    + `(it expires in an hour and works once):\n\n${url}\n\nIf you didn't ask for this, ignore this email; your password `
    + `stays the same.\n\nInternet Adventurer\n${siteUrl()}`);
}

/** A one-time sign-in link, or the "your archive is ready" note that carries one. */
export function magicLink(name: string | null, to: string, url: string, purpose?: string) {
  const first = (name || "there").split(" ")[0];
  if (purpose === "archive")
    return send(to, "Your Internet Adventurer archive", `Hi ${first},\n\nYour complete Internet Adventurer record is ready for you to keep: `
      + "every checkin, place, list, trip and photo index as tidy JSON files, a PDF of your life on Foursquare, and the community roll-up.\n\n"
      + `Sign in with this link (it works for 24 hours, once) and choose "Download my archive" on your Account page:\n\n${url}\n\n`
      + `You don't need Foursquare to sign in with it.\n\nInternet Adventurer\n${siteUrl()}`);
  return send(to, "Sign in to Internet Adventurer", `Hi ${first},\n\nHere's your sign-in link. It works once and expires in 15 minutes:\n\n${url}\n\n`
    + `If you didn't ask for it, ignore this email; nobody can sign in without the link.\n\nInternet Adventurer\n${siteUrl()}`);
}

/** A safety alert to someone in a member's emergency circle: an SOS, or a plan they didn't mark safe in time. */
export function safetyAlert(to: string | null, a: { from: string; to: string; reason: "sos" | "overdue"; plan: { what: string; place: string | null; backBy: number } | null;
  url: string; hours: number; note: string }) {
  const first = (a.to || "there").split(" ")[0];
  const when = (t: number) => new Date(t * 1000).toUTCString().replace(":00 GMT", " UTC");
  const subject = a.reason === "sos" ? `${a.from} sent an SOS` : `${a.from} hasn't checked in as safe`;
  const plan = a.plan ? `Their plan: ${a.plan.what}${a.plan.place ? ` (${a.plan.place})` : ""}, back by ${when(a.plan.backBy)}.\n\n` : "";
  return send(to, subject, `Hi ${first},\n\n`
    + (a.reason === "sos" ? `${a.from} used SOS on Internet Adventurer and chose you as an emergency contact.\n\n`
      : `${a.from} planned to be back by now and hasn't marked themselves safe. You're one of their emergency contacts.\n\n`)
    + plan
    + `Where they were last seen, with every signal we have and how old it is (the link works for ${a.hours} hours, and ${a.from} can see that it was opened):\n${a.url}\n\n`
    + `${a.note}\n\nInternet Adventurer`);
}
