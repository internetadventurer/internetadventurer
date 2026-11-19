/**
 * The site's email templates: what each one says by default, which {{placeholders}} it may use and which it must keep.
 * Admin › Content edits them (features/content.ts keeps the versions); features/mailer.ts fills them in and sends them.
 *
 * A template is a "Subject: …" line, a blank line and the body in Markdown. The text part of the email is the body with
 * the values filled in; the HTML part is the Markdown rendered first and the values filled in afterwards, escaped, so a
 * member's name can never become formatting or a link. A placeholder that is a link ({{url}}) becomes a link in HTML.
 * Values that may be empty (an admin's note) are whole paragraphs, so leaving them out leaves no gap.
 */

export type EmailTemplate = { key: string; label: string; when: string; vars: Record<string, string>; required: string[]; links?: string[];
  sample: Record<string, string>; text: string };

const site = "https://internetadventurer.com";
const BASE = { first: "The recipient's first name (\"there\" when we don't know it)", site: "The site's address" };
const sample = { first: "Dana", site };

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  { key: "email-approved", label: "Beta access approved", when: "An administrator approves someone's beta request.",
    vars: { ...BASE, admin_note: "\"A note from the admin: …\" when the administrator wrote one, else nothing" }, required: ["site"], links: ["site"],
    sample: { ...sample, admin_note: "A note from the admin: welcome aboard!" },
    text: `Subject: You're in — welcome to Internet Adventurer

Hi {{first}},

Good news: your Internet Adventurer beta access is approved.

Sign in at {{site}} with Foursquare and your travel history will start syncing into your atlas. A big history can take a few hours to finish; it carries on in the background.

{{admin_note}}

Your profile is public by default; you can make it private any time from your Account page.

Happy exploring,
Internet Adventurer
{{site}}
` },
  { key: "email-denied", label: "Beta access denied", when: "An administrator denies a beta request (a reason is required).",
    vars: { ...BASE, reason: "The reason the administrator gave" }, required: ["reason"], links: ["site"],
    sample: { ...sample, reason: "Beta is full this month" },
    text: `Subject: About your Internet Adventurer beta request

Hi {{first}},

Thanks for your interest in Internet Adventurer. We're not able to approve your beta access right now.

Reason: {{reason}}

Your account data has not been synced. You can remove Internet Adventurer from your connected apps in your Foursquare settings at any time.

Internet Adventurer
{{site}}
` },
  { key: "email-verify", label: "Confirm a new email address", when: "A member changes their email address (the link goes to the new one).",
    vars: { ...BASE, url: "The confirmation link (expires in an hour)" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/api/authentication/verify-email?token=…` },
    text: `Subject: Confirm your new Internet Adventurer email

Hi {{first}},

Confirm this address for your Internet Adventurer account by opening the link below (it expires in an hour):

{{url}}

If you didn't ask for this, ignore this email; nothing changes.

Internet Adventurer
{{site}}
` },
  { key: "email-confirm", label: "Confirm a new account", when: "Someone signs up with an email address.",
    vars: { ...BASE, url: "The confirmation link (expires in an hour)" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/api/authentication/verify-email?token=…` },
    text: `Subject: Confirm your email for Internet Adventurer

Hi {{first}},

Welcome to Internet Adventurer. Confirm your email by opening the link below (it expires in an hour), and you're in:

{{url}}

If you didn't sign up, ignore this email; no account is created without it.

Internet Adventurer
{{site}}
` },
  { key: "email-reset", label: "Reset a password", when: "A member asks to reset their password.",
    vars: { ...BASE, url: "The reset link (expires in an hour, works once)" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/authentication/reset?token=…` },
    text: `Subject: Reset your Internet Adventurer password

Hi {{first}},

Open the link below to choose a new password (it expires in an hour and works once):

{{url}}

If you didn't ask for this, ignore this email; your password stays the same.

Internet Adventurer
{{site}}
` },
  { key: "email-signin", label: "Sign-in link", when: "Someone asks for a one-time sign-in link.",
    vars: { ...BASE, url: "The sign-in link (expires in 15 minutes, works once)" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/api/authentication/magic-link/verify?token=…` },
    text: `Subject: Sign in to Internet Adventurer

Hi {{first}},

Here's your sign-in link. It works once and expires in 15 minutes:

{{url}}

If you didn't ask for it, ignore this email; nobody can sign in without the link.

Internet Adventurer
{{site}}
` },
  { key: "email-archive", label: "Your archive is ready", when: "A member's complete archive is ready (it carries a sign-in link).",
    vars: { ...BASE, url: "The sign-in link (works for 24 hours, once)" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/api/authentication/magic-link/verify?token=…` },
    text: `Subject: Your Internet Adventurer archive

Hi {{first}},

Your complete Internet Adventurer record is ready for you to keep: every checkin, place, list, trip and photo index as tidy JSON files, a PDF of your life on Foursquare, and the community roll-up.

Sign in with this link (it works for 24 hours, once) and choose "Download my archive" on your Account page:

{{url}}

You don't need Foursquare to sign in with it.

Internet Adventurer
{{site}}
` },
  { key: "email-sos", label: "Safety: SOS", when: "A member uses SOS: everyone in their emergency circle gets this at once.",
    vars: { first: BASE.first, from: "The member who sent the SOS", plan: "Their open plan, when they have one (\"Their plan: …\"), else nothing",
      url: "Their last-seen page (an expiring link; they can see it was opened)", hours: "How many hours the link works", note: "What to do, and that we never call emergency services" },
    required: ["from", "url", "note"], links: ["url"],
    sample: { first: "Max", from: "Dana", plan: "Their plan: Half Dome (Yosemite), back by Tue, 18 Nov 2026 18:00 UTC.", url: `${site}/s/…`, hours: "48",
      note: "We never call emergency services. If you think they're in danger, call the local emergency number." },
    text: `Subject: {{from}} sent an SOS

Hi {{first}},

{{from}} used SOS on Internet Adventurer and chose you as an emergency contact.

{{plan}}

Where they were last seen, with every signal we have and how old it is (the link works for {{hours}} hours, and {{from}} can see that it was opened):
{{url}}

{{note}}

Internet Adventurer
` },
  { key: "email-overdue", label: "Safety: not back in time", when: "A member's plan passes its back-by time without them marking themselves safe.",
    vars: { first: BASE.first, from: "The member who is overdue", plan: "Their plan (\"Their plan: …, back by …\")",
      url: "Their last-seen page (an expiring link; they can see it was opened)", hours: "How many hours the link works", note: "What to do, and that we never call emergency services" },
    required: ["from", "url", "note"], links: ["url"],
    sample: { first: "Max", from: "Dana", plan: "Their plan: Half Dome (Yosemite), back by Tue, 18 Nov 2026 18:00 UTC.", url: `${site}/s/…`, hours: "48",
      note: "We never call emergency services. If you think they're in danger, call the local emergency number." },
    text: `Subject: {{from}} hasn't checked in as safe

Hi {{first}},

{{from}} planned to be back by now and hasn't marked themselves safe. You're one of their emergency contacts.

{{plan}}

Where they were last seen, with every signal we have and how old it is (the link works for {{hours}} hours, and {{from}} can see that it was opened):
{{url}}

{{note}}

Internet Adventurer
` },
  { key: "email-newsletter-confirm", label: "Newsletter: confirm your subscription", when: "Someone subscribes to the newsletter (nothing else is sent until they confirm).",
    vars: { ...BASE, url: "The confirmation link" }, required: ["url"], links: ["url", "site"],
    sample: { ...sample, url: `${site}/newsletter?confirm=…` },
    text: `Subject: Confirm your Internet Adventurer newsletter

Hi {{first}},

Someone (we hope you) asked to get Internet Adventurer's newsletter at this address: new journeys from our explorers, now and then.

Confirm here and you're in:

{{url}}

If it wasn't you, ignore this email: we won't write again.

Internet Adventurer
{{site}}
` },
];
export const EMAIL_BY_KEY = new Map(EMAIL_TEMPLATES.map((t) => [t.key, t]));

const PLACEHOLDER = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Split a template into its subject and body ("Subject: …", a blank line, then the body). Throws a readable error. */
export function parseTemplate(source: string): { subject: string; body: string } {
  const text = source.replace(/\r\n?/g, "\n");
  const m = /^Subject:[ \t]*(.*)\n(?:[ \t]*\n)?([\s\S]*)$/.exec(text);
  if (!m || !m[1].trim()) throw new Error("Start with a subject line, like \"Subject: Sign in to Internet Adventurer\", then a blank line and the message.");
  if (m[1].length > 200) throw new Error("The subject is too long (200 characters at most).");
  if (!m[2].trim()) throw new Error("The message is empty.");
  return { subject: m[1].trim(), body: m[2] };
}

/** Check a template: a subject, only the placeholders it knows, and every required one still there. Throws a readable error. */
export function checkTemplate(t: EmailTemplate, source: string) {
  const { subject, body } = parseTemplate(source);
  const used = new Set([...`${subject}\n${body}`.matchAll(PLACEHOLDER)].map((x) => x[1]));
  const unknown = [...used].filter((v) => !(v in t.vars));
  if (unknown.length) throw new Error(`Unknown placeholder${unknown.length > 1 ? "s" : ""} ${unknown.map((v) => `{{${v}}}`).join(", ")}. This email can use ${Object.keys(t.vars).map((v) => `{{${v}}}`).join(", ")}.`);
  const missing = t.required.filter((v) => !used.has(v));
  if (missing.length) throw new Error(`Keep ${missing.map((v) => `{{${v}}}`).join(" and ")}: this email doesn't work without ${missing.length > 1 ? "them" : "it"}.`);
  if (/\{\{(?![a-z_\s]+\}\})/.test(source)) throw new Error("A placeholder isn't closed: write them like {{first}}.");
}

/** Fill placeholders in plain text; whole lines left empty by an empty value collapse into one paragraph break. */
export function fill(text: string, vars: Record<string, string>) {
  return text.replace(PLACEHOLDER, (_m, k: string) => vars[k] ?? "").replace(/\n{3,}/g, "\n\n");
}
