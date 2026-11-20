/**
 * /platform/guidelines: the app guidelines and developer terms. Asking for review (the way an app reaches other members
 * and the gallery) means accepting this version; the server records which one (extapi.ts GUIDELINES_VERSION).
 */
import { For } from "solid-js";
import { Link } from "@tanstack/solid-router";
import { Card } from "~/components/ui/card";
import { DocSection, GUIDELINES_VERSION, P, PlatformPage } from "~/features/platform/shell";


const RULES: { id: string; title: string; items: string[] }[] = [
  { id: "honest", title: "Be honest about what your app does", items: [
    "Your name, logo, description and category describe your app truthfully, and don't imitate Internet Adventurer or another app.",
    "Ask only for the scopes your app uses, and say on your own site why it needs each one.",
    "Members see your privacy policy and terms on the consent screen; both must be public, in plain language, and match what your app does.",
  ] },
  { id: "data", title: "Treat members' data as theirs", items: [
    "Use a member's data only to provide the features they connected your app for. Never sell it, rent it, or use it to advertise to them or anyone else.",
    "Don't combine it with other data to identify, profile or track a person, and never infer sensitive things (health, beliefs, who they are with) from it.",
    "Keep it secure: tokens and secrets in your server's environment, never in a browser, an app bundle or a repository.",
    "When a member disconnects your app (the app.disconnected webhook) or asks you, delete what you keep for them within 30 days.",
    "Respect precision: if a member chose cities only, don't try to recover exact places.",
  ] },
  { id: "fair", title: "Use the platform fairly", items: [
    "Stay within your rate limit, and back off when the RateLimit headers say so. Ask us before you need more.",
    "Don't scrape the website, share credentials between apps, or work around a privacy control.",
    "Open data is free to use with credit (\"Data from Internet Adventurer\", linked), under each source's own licence as shown on its page.",
  ] },
  { id: "people", title: "Be good to people", items: [
    "No apps for surveillance, stalking, harassment or locating someone who hasn't chosen to share where they are.",
    "No apps that break the law where they're used, or that target children.",
    "Tell members plainly how to reach you, and answer within a reasonable time.",
  ] },
];
const TERMS: [string, string][] = [
  ["Access", "We give you a free, revocable licence to use the API under these terms. We may change limits, deprecate endpoints (with notice for anything in v1) or suspend an app that breaks these guidelines, telling you why."],
  ["Review", "Apps in development reach only their developer's own data. Review checks your listing, privacy policy and terms against these guidelines; it isn't an endorsement. Approval can be withdrawn."],
  ["Your responsibility", "You're responsible for your app and for how it handles members' data, including any law that applies to you. You keep the rights in your app; we keep ours in the platform and its data."],
  ["No warranty", "The API is provided as it is, without warranties. To the extent the law allows, we're not liable for indirect losses or for losses from outages or changes."],
  ["Changes", "We'll post new versions here with their date. Asking for review again accepts the current version; an approved app keeps the version it accepted until it next changes its listing."],
];

export default function PlatformGuidelines() {
  return (
    <PlatformPage testid="guidelines" title="App guidelines and developer terms" crumbs={[{ to: P.guidelines, label: "Guidelines" }]}
      subtitle={<>What every app on Internet Adventurer agrees to before it can reach other members or the gallery. Version {GUIDELINES_VERSION}.</>}>
      <nav aria-label="On this page" class="mb-8 flex flex-wrap gap-2 text-sm">
        <For each={[...RULES.map((r) => [r.id, r.title] as const), ["terms", "Developer terms"] as const, ["review", "How review works"] as const]}>
          {([h, l]) => <a href={`#${h}`} class="rounded-full px-3 py-1 ring-1 ring-border hover:bg-muted">{l}</a>}</For>
      </nav>
      <div class="space-y-12 text-[15px] leading-relaxed">
        <For each={RULES}>{(r) => (
          <DocSection id={r.id} title={r.title}>
            <ul class="list-disc space-y-1.5 pl-5"><For each={r.items}>{(i) => <li>{i}</li>}</For></ul>
          </DocSection>)}</For>
        <DocSection id="terms" title="Developer terms">
          <dl class="grid gap-4 md:grid-cols-2">
            <For each={TERMS}>{([t, d]) => <Card class="p-5"><dt class="font-semibold">{t}</dt><dd class="mt-1 text-sm text-muted-foreground">{d}</dd></Card>}</For>
          </dl>
        </DocSection>
        <DocSection id="review" title="How review works" lead="Review is how an app goes from you alone to every member, and into the gallery if you want.">
          <ol class="list-decimal space-y-1.5 pl-5">
            <li>On your app's page, fill in the listing: description, website, category, logo, privacy policy, terms of service and a redirect URI.</li>
            <li>Choose <b>Request review</b> and accept this version of the guidelines and terms.</li>
            <li>We check the listing and both documents, usually within a few days, and approve it or tell you what to change.</li>
            <li>Approved apps work for every member, and can turn on their gallery listing.</li>
          </ol>
          <p>Questions? <Link to="/contact" class="text-primary hover:underline">Write to us</Link>.</p>
        </DocSection>
      </div>
    </PlatformPage>
  );
}
