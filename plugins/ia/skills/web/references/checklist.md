# Web: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).

### Performance
- **P1 Budgets that fail the build.** Set quantity budgets (JS/CSS per route, with a warn and an error level) and gate them in CI. [F] https://developer.mozilla.org/en-US/docs/Web/Performance/Performance_budgets
- **P2 Split by route; lazy-load heavy libraries** (keeps entry small, less input delay). [F] https://web.dev/articles/optimize-inp (also https://vite.dev/config/build-options [F]: `cssCodeSplit` keeps async CSS separate)
- **P3 Make the LCP resource discoverable early.** Put it in the initial HTML, `fetchpriority="high"` on one or two images, never lazy-load it, preload it if only a stylesheet or script references it. LCP good is 2.5 s or less at p75. [F] https://web.dev/articles/optimize-lcp
- **P4 Fonts: few families, WOFF2, subset, `font-display` chosen on purpose, preload only the critical file, `size-adjust` on the fallback.** Why: fonts referenced from CSS are found late, and the swap shifts layout. [F] https://web.dev/articles/font-best-practices
- **P5 Keep INP at or under 200 ms (p75).** Yield in long tasks, keep handlers lean, avoid layout thrash, use `content-visibility` for off-screen blocks. [F] https://web.dev/articles/inp and https://web.dev/articles/optimize-inp
- **P6 Measure in the field.** RUM for LCP, INP, CLS grouped by route, honouring privacy signals. [F] https://web.dev/articles/inp
- **P7 Router preload plus Query freshness.** Use `defaultPreload: "intent"`; if loaders feed Query, set `defaultPreloadStaleTime: 0` so Query's `staleTime` decides freshness. [F] https://tanstack.com/router/latest/docs/framework/solid/guide/preloading

### Accessibility (WCAG 2.2 AA)
- **A1 Automated axe in e2e, tagged wcag2a/2aa/21a/21aa (and the 2.2 tag if your axe-core version has it), plus manual checks.**  [F] https://playwright.dev/docs/accessibility-testing (page lists up to `wcag21aa`; confirm the 2.2 tag in the axe-core docs)
- **A2 2.4.11 Focus Not Obscured: sticky UI must not fully hide a focused control** (use `scroll-padding-top`). **2.5.7 Dragging: every drag has a single-pointer alternative. 2.5.8 Target Size: 24x24 CSS px or spacing. 3.3.8 Accessible Authentication: no cognitive test; allow password managers, passkeys, paste.** 4.1.1 Parsing is gone. [F] https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/ and https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- **A3 Modal dialogs follow the APG pattern** (focus in, trapped, Esc, focus back). Native `<dialog>` gives most of it. [F] https://www.w3.org/WAI/ARIA/apg/patterns/dialogmodal/
- **A4 Reduced motion covers CSS, JS and map camera moves.** [S] https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- **A5 Text alternatives for charts and maps** (`role="img"` plus a label, or an adjacent data table). WCAG 1.1.1. [S] https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html
- **A6 SPA navigation: skip link (2.4.1), and after a route change move focus or announce the new page.** Router frameworks do not do this for you. [S] https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html

### PWA and offline
- **W1 Strategy per resource:** cache-first for hashed assets, network-first for personal data, never cache POST; delete old caches on `activate`; guard `cache.put` against quota errors; clear private responses on logout. [F] https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching

### i18n
- **I1 One dictionary per locale, type-checked keys, `<html lang>` set, numbers and dates through `Intl`, plurals through `Intl.PluralRules`, no concatenated sentences.** [S] https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules

### Client errors, observability, security
- **E2 Report client errors** (`error`, `unhandledrejection`) to your own endpoint, rate-limited, no PII. [S] https://developer.mozilla.org/en-US/docs/Web/API/Window/unhandledrejection_event
- **E3 CSP with reporting; move to Trusted Types; sanitise every HTML sink.** [F] https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html and https://web.dev/articles/trusted-types

### Testing
- **T1 Playwright:** user-facing locators, web-first assertions, isolated tests, trace viewer on CI (not every run), several browsers via projects, Linux CI. [F] https://playwright.dev/docs/best-practices
- **T2 Test mobile builds too:** typecheck, `expo-doctor`, a bundle export, and unit tests for auth and refresh logic. [S] https://docs.expo.dev/develop/development-builds/introduction/ (expo-doctor is already in the app's scripts)

### API hygiene
- **API1 Problem Details errors, `Retry-After` on 429/503, RateLimit headers, idempotency keys on unsafe retries.** [F] https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/ (draft); RFC 9457 [S]
- **API2 Validators and caching:** `ETag` plus `If-None-Match` 304; `private, no-cache` for per-user JSON; `s-maxage` plus `stale-while-revalidate` for public JSON; immutable for hashed files. [S] https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching
- **API3 Cursor pagination with a hard page cap on every list endpoint.** [S] https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Link

