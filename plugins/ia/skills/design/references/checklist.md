# Design: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).

### Tokens and theming
1. **Three tiers: primitive (raw values), semantic (role: `primary`, `muted-foreground`), component (button-bg).** Pages read semantic tokens only; a rebrand or dark mode edits one tier. Why: no hex in components. [S] https://opensource.adobe.com/spectrum-design-data/spec/taxonomy/ , https://rangle.io/blog/developing-your-token-structure
2. **Keep token source in the DTCG format.** The Design Tokens Format Module 2025.10 is the first stable version (28 Oct 2025). It covers Display P3 and Oklch colour, aliases, and light/dark and brand themes without duplicate files. Why: one JSON feeds CSS, TS (charts), docs banners and the mobile app. [R] https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/ . Modules: Format, Color, Resolver. [R] https://www.designtokens.org/tr/2025.10/
3. **Dark mode is its own set of semantic values, not an inversion; follow the system setting.** Apple: avoid an app-specific appearance setting; look good in both; aim 4.5:1 minimum, 7:1 for small text; use semantic colours, not hard-coded values. [R] https://developer.apple.com/design/human-interface-guidelines/dark-mode.md

### Contrast, size, focus (WCAG 2.2 is the standard to meet)
5. **Text 4.5:1 (3:1 for large text).** WCAG 3 has not chosen a contrast algorithm (Editor's Draft, April 2026). APCA was dropped from drafts in 2023 and is still draft guidance. WCAG 3 is likely years away. Why: use WCAG 2.x ratios for conformance; use APCA only as an extra check and document it. [R] https://adrianroselli.com/2026/04/wcag3-contrast-as-of-april-2026.html
6. **UI parts and chart marks need 3:1 (1.4.11, AA).** A field border that is the only cue to the field must meet it. Hairlines can render fainter, so go stronger. [R] https://w3.org/WAI/WCAG22/Understanding/non-text-contrast
7. **Targets at least 24x24 CSS px (2.5.8, AA)**, with spacing and inline-text exceptions. [R] https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
8. **Focus is never fully hidden by sticky UI (2.4.11, AA).** [R] https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html?from=dout.dev
9. **Focus indicator: 2px solid outline with 3:1 change (2.4.13 Focus Appearance is AAA, a good target).** A solid 2px outline is the simplest way. [R] https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance
10. **Do not signal state by colour alone** (status, errors, chart series). Add icon, word, pattern or direct label. [R] https://www.smashingmagazine.com/2024/02/accessibility-standards-empower-better-chart-visual-design

### Type, space, shape
11. **One named type scale (6-8 steps), minimum body 14-16px, small print kept for rare labels.** Refactoring UI-style advice: a fixed scale, not one-off sizes. [S] no page opened; treat as team convention.
12. **One spacing scale and one rhythm per context** (already tokenised here as `--space-*`).

### Motion
13. **Wrap non-essential motion in `prefers-reduced-motion: no-preference`; for reduce, remove movement but keep state feedback** (fade or outline). Auto-moving content needs a pause. WCAG 2.3.3 (AAA) animation from interactions. [S] https://web.dev/learn/accessibility/motion (blocked by robots; not read), https://developer.apple.com/design/human-interface-guidelines/motion.md
14. **Motion explains cause and effect; short, with easing.** [S] https://m3.material.io (Material 3 motion; search listed m1/atlassian pages only, not read).

### States
15. **Loading: show status (skeleton or text), say what is loading, keep layout stable.** NN/g heuristic 1: keep users informed with prompt feedback. [R] https://nngroup.com/articles/ten-usability-heuristics/
16. **Empty: say why it is empty and the next step; do not just say "Nothing here".** [S] https://design-system.agriculture.gov.au/patterns/loading-error-empty-states
17. **Error: say what happened and how to fix it; specific, plain, no "oops/sorry/please/invalid"; keep the user's input; summary at top plus message by the field; link with `aria-describedby`; prefix "Error:" for screen readers.** GOV.UK. NN/g heuristic 9: plain language, state the problem, suggest a fix. Heuristic 5: prevent errors or confirm costly actions. [R] https://design-system.service.gov.uk/components/error-message , https://nngroup.com/articles/ten-usability-heuristics/

### Content
18. **Short sentences, key words first, sentence case, no jargon, spell out acronyms, link text that stands alone, no "click the green button".** Fix a confusing UI instead of explaining it. [R] https://gov.uk/service-manual/design/writing-for-user-interfaces . This matches the repo rule "plain words, short sentences".
19. **One `<h1>` that says what the page does; each page has a purpose label.** (same GOV.UK page)

### Charts and maps
20. **Charts: marks 3:1; text 4.5:1; direct labels over legends; second cue besides colour; neutral grey for context and bold colour for the point; controlled animation; a table alternative.** [R] https://www.smashingmagazine.com/2024/02/accessibility-standards-empower-better-chart-visual-design
21. **Maps: keyboard operable; a text description; categories by pattern, label or symbol and not colour alone; high-contrast symbols; a non-map data view.** [R] https://www.nps.gov/maps/web/accessibility . More: [S] https://leafletjs.com/examples/accessibility/ , https://learn.microsoft.com/azure/azure-maps/map-accessibility


## 3. Design-review checklist for the design worker

Apply to a diff (read the classes) or a screenshot (look, then measure). For each item answer PASS, FAIL or CAN'T TELL; cite file:line or a screen region; propose one small fix per FAIL. Do not edit `dist/`, `sdks/`, or applied migrations.

**Tokens**
1. No new hex, `rgb()`, or `text-white` outside night/poster panels; colour comes from semantic tokens. Any new value is added to `index.css` with a light and a dark value.
2. Spacing, radius and type use the named steps in `design-system.md`; no new `text-[Npx]` below 12px; no `!important` in components.
3. A new variant goes in the `cva` of the existing component, not a one-off class string.

**Contrast and state** (compute with the ratio formula; screenshots: sample pixels)
4. Body and small text at least 4.5:1; large text 3:1, in light and dark.
5. Field edges, outline buttons, chart marks, map symbols, focus ring at least 3:1 against what is next to them.
6. Colour is never the only cue: each status, series and map category has an icon, word, pattern or direct label.
7. Hover, focus, selected, disabled, loading, error: all are drawn, and focus is visible and not covered by sticky UI.

**Keyboard and structure**
8. Tab order follows reading order; every control is reachable and has a visible name (`aria-label` on icon buttons); targets at least 24px, 44px for the main touch actions.
9. One `<h1>`; headings in order; landmarks and a skip link; links make sense alone.
10. Forms: visible label, help and error tied by `aria-describedby`, `aria-invalid`, error summary on submit, input kept after an error.

**Motion**
11. Every new animation sits inside `prefers-reduced-motion: no-preference` (or uses `motion-safe:`), is under about 300ms for UI, and anything that runs more than 5s can be paused.
12. Reduced-motion still shows the state change (fade, outline), not nothing.

**States**
13. Loading names what is loading and keeps layout stable. Empty says why and offers the next step. Error says what happened and how to fix it, with a retry. Offline and partial data have a message.

**Content** (the repo rule: plain words, short sentences)
14. Sentences under about 20 words; key word first; sentence case; no jargon, no "oops", "sorry", "please", "invalid"; acronyms spelled out once; buttons say the action ("Save place"), not "Submit".
15. Public copy talks about location history in general, and never mentions feature switches, purges or bring-your-own-AI (AGENTS.md).

**Charts and maps**
16. Each chart has `role="img"` with a one-line summary and a table or list alternative; direct labels; at most 6 colours; one highlighted series; animation off under reduced motion.
17. Each map has a labelled region, keyboard pan/zoom, a text list of the places shown, and no category told by colour alone; popup text at least 4.5:1.

**Report format:** a table of `# | verdict | evidence | fix | severity (P1 AA fail or our written rule broken / P2 / P3)`. Stop at P1 findings: do not approve a diff with any P1.

