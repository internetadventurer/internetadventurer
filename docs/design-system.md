<img src="assets/banner-design-system.svg" alt="Design system: One look for the site, the docs and the admin: tokens, type and components." width="100%" />

The site, the docs and Admin share one design system. This page covers what it is, where it lives and the few rules to follow.

- **The brand book.** The full brand book (logos, motifs, prototypes and every token with its contrast notes) is the **Internet Adventurer** Design System artifact.
- **The code.** It lives in `web/src/index.css` (tokens) and `web/src/components/ui/` (components).
- **The docs.** The banners and diagrams in these docs come from the same palette, via `scripts/docs.ts`.

## Colour has a job

Every colour means one thing. A page never sets its own colours: it uses the tokens.

| Token (Tailwind) | Light · dark | Means |
|---|---|---|
| `primary` (atlas) | #2453E0 · #7EA2FF | you and your actions: buttons, links, your data on maps, focus |
| `ice` (atlas-soft) | #EEF3FF · atlas at 14% | a tint behind atlas: selected chips, the audience badge |
| `ok` / mint | #1F9D61 · #5BD196 (`mint` #8FE0B5 on night) | been there; the quiet light (the assistant, highlights on night) |
| `provenance` | #8A5A12 · #E7B45C | where a fact came from: source labels, footnote chips (`provenance-soft` behind them) |
| `open` | #0B6E9E · #5CC3F0 (`open-bright` #38A3E0 on night) | the open layer: open data, the platform, APIs, the app gallery |
| `warn`, `bad` | #9A5E00 · #F2B24C, #B42F35 · #FF8A8F | status only, always with an icon and a word, never decoration |
| `paper` | #FAF7F1 · #15130F | the archive's reading page: journeys and cited answers |
| `night`, `navy` | #0B1020, #0B1F4D | the poster ground (heroes, banners) in both themes |
| `foreground`, `muted-foreground`, `border` | ink, ink-muted, line | text and hairlines; a control's edge is never only a hairline |

Text on a coloured fill uses `primary-foreground`, never `text-white`. In dark mode the status fills are light, so white text on them fails contrast.

## Type

- **Inter** for everything on screen: headings at 650 weight with tight tracking (`.font-display`), and body text.
- **Source Serif 4** for long reading on paper (`.paper-prose`): journeys, and later cited answers.
- **JetBrains Mono** for code, keys and IDs (`code`, `kbd` and `pre` pick it up automatically).

## Shape and space

| Token | Value | Used for |
|---|---|---|
| Pills | `rounded-full` | everything you press or read at a glance: buttons, badges, chips, tabs |
| Cards and panels | `rounded-3xl` (24px) | `Card` and any `border bg-card` panel, in web and Admin alike |
| Inputs and small rows | `rounded-xl` (12px) | form fields, list rows, popovers |
| Shadow | `.glow` (0 1px 2px at 6%) | cards; borders do most of the work |
| Focus | 2px atlas outline, 2px offset | every interactive element, set once in `index.css` |

## Components

| Component | Where | Rule |
|---|---|---|
| `Button` | `ui/button.tsx` | primary is a flat atlas fill; outline has a 3:1 edge; one primary per view |
| `Badge` | `ui/badge.tsx` | status variants carry a word, not only a colour |
| `Card`, `CardHeader` | `ui/card.tsx` | the panel for web pages and every Admin section |
| `Audience`, `AudienceRings` | `ui/audience.tsx` | who sees something: a dot for only me, then a ring each for circles, members and public, always with the words |
| Source chip | `Place.tsx` facts | ochre `provenance` on `provenance-soft`, beside every sourced fact |
| `Input`, `Textarea`, `Field` | `ui/input.tsx` | every form field: 40px high, 12px corners, a 3:1 edge; `Field` gives each a label, help and an error the same way |
| `Code`, `CodeTabs`, `CopyButton` | `features/platform/code.tsx` | code Solid renders (the developer docs, the dashboard): a copy button on every block, tabs for curl, Python and TypeScript |
| Syntax highlighting | `lib/highlight.ts`, `lib/highlight-watch.ts` | every code block on the site, Markdown ones included, in the site's own themes (`ia-light`, `ia-dark`): keywords atlas, functions open, strings mint, numbers provenance, comments ink-muted; grammars load on first use |
| `SecretDialog` | `features/platform/secret.tsx` | a new secret: a modal with one-click copy and the warning that it's shown once |
| `.md-content` | `index.css` | Markdown in Admin › Docs and Content, site pages and journeys (add `paper-prose` for serif reading) |

## Web, docs and Admin

- **Admin** uses the same `Card`, `Button`, `Badge`, pill tabs and fields as the public pages, and no styles of its own: every hand-written admin control takes the `.field` class (`.field-sm` inside tables and toolbars) with its label above (`.field-label`), and panels sit in `.admin-stack` at one even spacing.
- **Docs read in the app** (Admin › Docs) render through `.md-content`.
- **Docs on GitHub** can't load our fonts or CSS, so `scripts/docs.ts` draws each banner from the poster palette. It also checks that every Mermaid diagram uses the shared palette (`MERMAID_INIT`), and `npx tsx scripts/docs.ts --check` fails on one that doesn't.
- **Page header subtext** runs the full width of the page column, with no narrower measure of its own.

## Changing the system

1. Change the token in `web/src/index.css`. If the docs' palette changes too, update `PALETTE` and `MERMAID_INIT` in `scripts/docs.ts`.
2. Regenerate the banners with `npx tsx scripts/docs.ts`.
3. Update the Design System artifact so the brand book matches.
