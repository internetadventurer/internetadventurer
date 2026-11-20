import type { JSX } from "@solidjs/web";
import { Link } from "@tanstack/solid-router";
import { For } from "solid-js";
import { Overridable } from "./Overridable";

const LEGAL_UPDATED = "November 17, 2026";
export const CONTACT = "privacy@internetadventurer.com";

/** Shared shell for /privacy-policy and /terms-of-use: readable measure, table of contents, plain language. Admin › Content
 * can replace everything from the title to the last section with Markdown (`page` names it there). */
export function LegalPage(props: { page: string; title: string; intro: JSX.Element; sections: { id: string; h: string; body: JSX.Element }[] }) {
  return (
    <article class="mx-auto max-w-3xl pb-10">
      <div class="eyebrow text-glow">Internet Adventurer · Legal</div>
      <Overridable page={props.page}>
        <h1 class="font-display mt-2 text-4xl font-semibold md:text-5xl">{props.title}</h1>
        <p class="mt-2 text-sm text-muted-foreground">Effective and last updated {LEGAL_UPDATED}</p>
        <div class="mt-6 rounded-2xl border border-mint/40 bg-mint/10 p-5 text-[15px] leading-relaxed">{props.intro}</div>
        <nav class="mt-6 rounded-3xl border bg-card p-5 text-sm">
          <div class="mb-2 font-semibold">Contents</div>
          <ol class="grid list-decimal gap-1 pl-5 sm:grid-cols-2">
            <For each={props.sections}>{(s) => <li><a href={`#${s.id}`} class="text-muted-foreground hover:text-primary">{s.h}</a></li>}</For>
          </ol>
        </nav>
        <For each={props.sections}>{(s, i) => (
          <section id={s.id} class="scroll-mt-6 border-b py-6 last:border-0">
            <h2 class="font-display text-2xl font-semibold">{i() + 1}. {s.h}</h2>
            <div class="legal mt-3 space-y-3 text-[15px] leading-relaxed text-foreground/85">{s.body}</div>
          </section>
        )}</For>
      </Overridable>
      <p class="mt-6 text-sm text-muted-foreground">
        Questions? Email <a class="font-medium text-primary" href={`mailto:${CONTACT}`}>{CONTACT}</a>. See also our{" "}
        <Link to="/privacy-policy" class="font-medium text-primary">Privacy Policy</Link> and{" "}
        <Link to="/terms-of-use" class="font-medium text-primary">Terms of Use</Link>.
      </p>
    </article>
  );
}

/** Required Foursquare data attribution (Places API EULA §2.2 / Usage Guidelines: credit Foursquare wherever its data appears). */
/** The Foursquare mark and words, linking to Foursquare (their Trademark and Brand Feature Guidelines: the "Powered by
 * Foursquare" logo, implying no endorsement). */
export function PoweredByFoursquare(props: { class?: string }) {
  return (
    <a href="https://foursquare.com" target="_blank" rel="noopener" class={`inline-flex items-center gap-1.5 ${props.class ?? ""}`}>
      <svg viewBox="0 0 24 24" class="h-3.5 w-3.5" aria-hidden="true"><path fill="#F94877" d="M5 2h13.5c1 0 1.4.9 1.2 1.8l-3 15c-.2.8-.7 1.2-1.4 1.2h-4.1l-4.6 5V3.2C6.6 2.5 5.8 2 5 2z" /></svg>
      Powered by Foursquare
    </a>
  );
}

/** Pages that don't show place data from Foursquare: settings, the admin, the platform, legal and the product's own
 * pages. Everything else a member with an imported history sees can, so it carries the credit. */
const NO_FOURSQUARE = /^\/(administration|platform|developers|oauth|account|settings|privacy-policy|terms-of-use|legal|contact|open|built-with|about|newsletter|features|use-cases|authentication|privacy-center|safety|circles)(\/|$)/;
export const showsFoursquareData = (path: string) => !NO_FOURSQUARE.test(path);

/**
 * The credit Foursquare's terms ask for on every page or screen where its place data appears (Places API EULA 2.2,
 * the Visual Credit policy): shown under the page, only for members whose history came from Foursquare, only on pages
 * that show it. Venue names link back to Foursquare where we show a single venue.
 */
export function FoursquareCredit() {
  return (
    <p class="mt-10 flex items-center gap-2 text-xs text-muted-foreground" data-testid="fsq-credit">
      Place data on this page <PoweredByFoursquare class="font-medium text-foreground hover:text-primary" />
    </p>
  );
}
