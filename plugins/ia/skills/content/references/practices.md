# Content: practices

Researched December 2026 (sources inline; [V] page opened, [S] seen in search, [B] background knowledge). General
information, not legal, tax or financial advice. When a source goes out of date, update this file (skill-upkeep).

## 7. Plain language, content design, voice, microcopy

**Facts.** GOV.UK moved its content guidance to a separate consolidated site in June 2026 and rewrote more than 130 pages [V: insidegovuk.blog.gov.uk/2026/06/08/launching-gov-uks-new-content-and-publishing-guidance/]. Core rules are stable [S: gov.uk/guidance/content-design/writing-for-gov-uk; plainlanguage.gov]: start from the user's need, short sentences, common words, point first, one idea per paragraph, active voice, descriptive headings. The repo rule "plain words, short sentences" matches. Add a one-page voice guide: calm, honest, specific, no hype, never promise what code does not enforce.

Microcopy: buttons are verbs naming the result ("Delete my account"); errors say what broke and what to do (as `errText` does); empty states say what appears and how; privacy controls state who can see what, in the control; dates and units follow locale.

**(a) Checklist**: UI and policy reading age about 9 to 12; sentences under about 20 words; one question per page, in the title; jargon (DPIA, ActivityPub, OAuth) glossed once; legal pages open with "The short version"; every claim matches the code; absolute dates; AGENTS.md rules kept (no feature switches, purges or bring-your-own-AI in public copy).

**(b) Red flags**: "seamless", "powerful"; "we take privacy seriously"; passive voice hiding the actor; Foursquare shown as the product.

**(c) Stop (human review)**: copy making legal, safety or security promises; last-seen and SOS features; breach or incident notices; policy changes affecting existing members; translation of legal text.

---

## 8. Documentation, changelogs, release notes

**Facts.** Diátaxis sorts docs by action or cognition, and study or work: tutorials, how-to guides, reference, explanation [V: diataxis.fr/start-here/]. Changelogs follow Keep a Changelog groups (Added, Changed, Deprecated, Removed, Fixed, Security) with semantic versioning for the API and SDKs [B]. "Docs change with the behaviour, same commit" is the right control.

**(a) Checklist**: one quadrant per doc; banner present; reference generated from the OpenAPI spec; each API change has a changelog line, migration note and SDK regeneration; privacy-relevant changes appear in plain words; security fixes described after they ship; each release note says what members must do (often nothing).

**(b) Red flags**: tutorials stuffed with background; "misc fixes"; unshipped features described as live; broken links.

**(c) Stop**: breaking public API changes; security advisories; changes to retention or export format.

---

## 9. SEO, answer engines, localization

**Facts.**
- Google's guide to generative AI features says no special markup, no llms.txt, no chunking and no AI-specific rewriting are needed. Structured data still helps rich results. First-hand, unique, accurate and updated content wins; mass pages risk the scaled-content-abuse policy [V: developers.google.com/search/docs/fundamentals/ai-optimization-guide].
- The site's edge is real data and first-hand journeys. Use Article, BreadcrumbList and Dataset markup only where it matches visible text [B].
- **hreflang**: every version links to all versions and itself, plus x-default; full URLs, valid codes, no IP-based redirect [S: developers.google.com/search/docs/advanced/crawling/localized-versions; details B].
- For answer engines: direct first-sentence answers, dated and cited facts, crawlable HTML, canonical open data [B].
- Localization: human-reviewed translation; legal pages in the audience's language with a stated authoritative version; locale formats.

**(a) Checklist**: one intent per page; title and H1 match the question; the first paragraph answers it; source and date shown; unique data on the page; canonical, sitemap and reciprocal hreflang; JSON-LD matches visible content; private and unpublished pages `noindex` and out of the sitemap; real alt and link text; no near-duplicate templated pages.

**(b) Red flags**: AI pages at scale; keyword stuffing; markup for hidden content; indexing member pages; one-way hreflang; blocking crawlers while promising openness.

**(c) Stop**: a manual action or traffic collapse; AI-crawler or training-opt-out policy; machine-translated terms; new ways to publish member-derived content to search.

---

## 10. Community posts, newsletters, accessible content

**Facts.** Public posts use the same voice guide. Never publish member names, places or timing without opt-in. Newsletter rules are in section 2. Accessible content basics [B]: one H1, ordered headings; alt text states purpose, empty for decoration; link text works alone ("Read the privacy policy", not "click here"); no text in images; captions and transcripts; plain-text email part; avoid long ALL CAPS blocks (Terms.tsx uses them for warranty text, which is traditional but hard to read).

**(a) Checklist**: facts sourced and dated; no personal data or exact places of real people; screenshots scrubbed of member data and tokens; AI-assisted text labelled and checked; descriptive links, external ones marked; correction path stated; policy-change posts carry a date and a one-line "what this means for you".

**(b) Red flags**: screenshots with real members' places; announcing unshipped features; tagging members without consent; shutdown messaging that contradicts the Terms; replying with legal or security advice.

**(c) Stop**: harassment, doxxing or threats; a safety report about a real person; press or regulator contact; incident posts; anything speaking for a foundation or partner.

---

Not verified: EU unfair-terms and digital-content rules in detail; DSA and Online Safety Act scope for this service; any 2026 CJEU ruling on the DPF; EAA scope for free services; the terms for Swarm member OAuth.
