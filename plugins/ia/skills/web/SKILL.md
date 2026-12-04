---
name: web
description: Builds and reviews browser UI that is fast, accessible (WCAG 2.2 AA) and robust. Use when changing pages, components, forms, maps, charts or offline support.
---
# Web

A page is done when it works for everyone who opens it: on a slow phone, with a keyboard or a screen reader, offline,
and when the API fails. Measure; don't assume.

## Process
1. **Start from the contract.** The API the page calls must exist; read its route and docs first. A page never invents data.
2. **Test first.** A browser test of what a person sees (role-based locators, web-first assertions), a unit test for logic.
3. **Build the smallest slice.** Reuse the design system's components and tokens (see the `design` skill). Load heavy
   libraries (maps, charts, editors, diagrams) on demand.
4. **Cover every state:** loading, empty, error (plain words, never raw server text), success, disabled, offline.
5. **Verify** with the checks below, in a real browser, and paste the evidence.

## The rules that matter most
- **Accessible:** every control has a name that includes its visible text; focus is visible and never hidden under a
  sticky bar; targets at least 24px; errors are tied to their field (`aria-describedby`, `aria-invalid`); a skip link and
  focus moved to the content after navigation; charts and maps have a text alternative; links in text are underlined;
  motion stops under `prefers-reduced-motion`; text 4.5:1, controls and graphics 3:1, in light and dark.
- **Fast:** LCP 2.5s, INP 200ms, CLS 0.1 at the 75th percentile. The LCP image is never lazy and has
  `fetchpriority="high"`; images have width and height; no long tasks on input; a first-load budget that fails the build.
  Say whether a number is lab or field. Never invent a metric.
- **Robust:** errors in the browser are reported (type and route only, never personal data); the service worker caches
  hashed assets, never personal responses, and cleans up old caches; network calls have timeouts.
- **Secure:** no `innerHTML` without a sanitiser; the Content Security Policy is not loosened; nothing personal in a URL.
- **International:** text through the translation dictionary, numbers and dates through `Intl`, plurals through
  `Intl.PluralRules`, `<html lang>` set, no sentences built by concatenation.

Full checklist with sources: [references/checklist.md](references/checklist.md).

## Red flags
- A test's assertion was changed to make it pass, or a test was skipped.
- A new dependency for something the platform does (dialogs, dates, fetch).
- A hard-coded colour, pixel font size or English string in a component.
- A page that only works signed in, online, or with a mouse.

## Verification
- Type-check and the touched tests pass; the axe browser check passes on touched pages in light and dark.
- No console errors on the page; the first-load budget holds.
- Report: files touched, commands run with their last lines, what you checked by hand.

## In Internet Adventurer
SolidJS 2 with TanStack Router and Query, Vite, Tailwind with tokens in `apps/site/web/src/index.css`. Components in
`web/src/components/ui/`; errors shown with `errText()`; outside links with `External`. Browser tests in
`apps/site/e2e/` (`a11y.spec.ts` runs axe); the budget is `web/scripts/budget.mjs`. Rules in `apps/site/AGENTS.md`.

## Learnings
<!-- Dated, one line each: what went wrong or was learned, and the rule it became. Newest first. -->
- 2026-12-04: axe flagged text caught mid-fade by the scroll-reveal animation; run axe with reduced motion so it judges
  the settled page.
- 2026-12-04: a tablist may contain only tabs; put any other control (a select) beside it.
