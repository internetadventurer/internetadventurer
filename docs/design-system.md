<img src="assets/banner-design-system.svg" alt="Design system: One look for the site, the docs and the admin: tokens, type and components." width="100%" />

The site, the docs and Admin share one design system. This page covers what it is, where it lives and the few rules to follow.

- **The brand book.** The full brand book (logos, motifs, prototypes and every token with its contrast notes) is the **Internet Adventurer** Design System artifact.
- **The code.** It lives in `web/src/index.css` (tokens) and `web/src/components/ui/` (components).
- **The docs.** The banners and diagrams in these docs come from the same palette, via `scripts/docs.ts`.

## The look: vivid explorer

Clean pages with plenty of white space, bold display headlines, and one signature: the **horizon gradient**
(indigo `#5B4BFF` → violet `#C04BFF` → coral `#FF6A4D`). It fills the mark, lights the night panels (heroes and page
headers), underlines a title, and colours one phrase in a headline (`.text-horizon`). Use it once or twice a page,
never behind body text.

**The mark** is a trail of dots leading to a pin, white on the horizon tile (`server/data/logo.svg`,
`web/public/favicon.svg`, `Logo.tsx`; the app icons and `og.png` are rendered from it).

## Colour has a job

Every colour means one thing. A page never sets its own colours: it uses the tokens.

| Token (Tailwind) | Light · dark | Means |
|---|---|---|
| `primary` (indigo) | #5B4BFF · #9C90FF | you and your actions: buttons, links, your data on maps, focus |
| `ice` (indigo tint) | #EEEDFF · indigo at 16% | a tint behind indigo: selected chips, the audience badge |
| `violet`, `coral` | #C04BFF, #FF6A4D | the horizon's other stops: decoration only (gradients, charts), never text |
| `ok` / teal | #0E9F7E · #3FE0B5 (`mint` #6FF2CF on night) | been there; done |
| `provenance` (sun) | #8F5B00 · #FFC233 | where a fact came from: source labels, footnote chips (`provenance-soft` behind them) |
| `open` (sky) | #006FB0 · #4CC3FF | the open layer: open data, the platform, APIs, the app gallery |
| `warn`, `bad` | #9A5E00 · #FFC24D, #C0262D · #FF8A8F | status only, always with an icon and a word, never decoration |
| `paper` | #FBF8F3 · #15130F | the archive's reading page: journeys and cited answers |
| `night`, `navy` | #0E0B24, #1A1446 | the poster ground (heroes, banners) in both themes, lit by the horizon colours |
| `foreground`, `muted-foreground`, `border` | #0B0B1A, #5A5B70, #E6E6F0 (dark #F4F4FA, #A3A3BA, #2A2A3D) | text and hairlines; a control's edge is never only a hairline |

Each part of the app keeps its own pair of colours for its page headers (`--sec-a`, `--sec-b`): Story (coral to
sun), Places (teal to sky), Play (pink to sun), Together (indigo to violet), Info (indigo to coral).

Text on a coloured fill uses `primary-foreground`, never `text-white`. In dark mode the status fills are light, so white text on them fails contrast.

## Type

- **Bricolage Grotesque** for display: every `h1` and `h2`, and `.font-display`, at 700 to 800 with tight tracking.
- **Inter** for everything else on screen.
- **Source Serif 4** for long reading on paper (`.paper-prose`): journeys, and later cited answers.
- **JetBrains Mono** for code, keys and IDs (`code`, `kbd` and `pre` pick it up automatically).

## Page layout

Every page, in the site, the platform, the docs and Admin, sits in one frame (`.page-frame` in `Layout.tsx`): the
full width beside the sidebar, up to 1600px, with the same gutters (24px on phones, 40px from tablets up). Pages
don't set a width of their own, text included; only dialog-like pages (sign-in, the consent screen, an invitation,
an error) keep a narrow card. The frame also sets the vertical rhythm, once, in `index.css`:

| Between | Space | Token |
|---|---|---|
| The page header and what follows | 24px | `--space-header` |
| Sections of a page | 32px | `--space-section` |
| Cards in a section (`gap-4`) | 16px | `--space-group` |
| Things inside a card (`space-y-3`) | 12px | `--space-card` |

A page's root (or a fragment's parts) is stacked at the section gap whatever spacing it asks for, and an element with
nothing in it takes no room. `tests/layout.test.ts` fails on a page that narrows itself or adds a bigger section gap.

## Shape and space

| Token | Value | Used for |
|---|---|---|
| Pills | `rounded-full` | everything you press or read at a glance: buttons, badges, chips, tabs |
| Cards and panels | `rounded-3xl` (24px) | `Card` and any `border bg-card` panel, in web and Admin alike |
| Inputs and small rows | `rounded-xl` (12px) | form fields, list rows, popovers |
| Shadow | `.glow` (0 1px 2px at 6%) | cards; borders do most of the work |
| Focus | 2px indigo outline, 2px offset | every interactive element, set once in `index.css`; a **Skip to content** link comes first on every page, and moving to another page puts focus on its content (`<main id="main">`) |
| Control edge | `--control-edge` #767690 · #8A8AA5 | the edge of fields and outline buttons: 4.4:1 and 5.3:1 on the card, above the 3:1 WCAG 1.4.11 asks |
| Chart series | #5B4BFF, #057A5F, #C04BFF, #0077C2, #B4530A, then grey #7A7A94 | `PALETTE` in `lib/utils.ts`, in that order, never cycled: a sixth series is "other". Each is 3:1 on both cards and checked for colour blindness; series are always named, so colour is never the only cue. Every chart also carries its numbers as a table for screen readers (`ChartJS`) |

## Components

| Component | Where | Rule |
|---|---|---|
| `Button` | `ui/button.tsx` | primary is a flat indigo fill (the horizon gradient is for the one hero call to action, `.aurora`); outline has a 3:1 edge; one primary per view |
| `Badge` | `ui/badge.tsx` | status variants carry a word, not only a colour |
| `Card`, `CardHeader` | `ui/card.tsx` | the panel for web pages and every Admin section |
| `Audience`, `AudienceRings` | `ui/audience.tsx` | who sees something: a dot for only me, then a ring each for circles, members and public, always with the words |
| Source chip | `Place.tsx` facts | sun `provenance` on `provenance-soft`, beside every sourced fact |
| `Input`, `Textarea`, `Field` | `ui/input.tsx` | every form field: 40px high, 12px corners, a 3:1 edge; `Field` gives each a label, help and an error the same way, and ties the help and error to the field (`aria-describedby`, `aria-invalid`) |
| `Code`, `CodeTabs`, `CopyButton` | `features/platform/code.tsx` | code Solid renders (the developer docs, the dashboard): a copy button on every block, language tabs whose choice holds across the page; `tone="dark"` puts it on the night panel (the API reference's code column, in both themes) |
| Syntax highlighting | `lib/highlight.ts`, `lib/highlight-watch.ts` | every code block on the site, Markdown ones included, in the site's own themes (`ia-light`, `ia-dark`): keywords violet, functions indigo, strings teal, numbers sun, comments ink-muted; grammars load on first use |
| `SecretDialog` | `features/platform/secret.tsx` | a new secret: a modal with one-click copy and the warning that it's shown once |
| `.md-content` | `index.css` | Markdown in Admin › Docs and Content, site pages and journeys (add `paper-prose` for serif reading) |

## Web, docs and Admin

- **Admin** uses the same `Card`, `Button`, `Badge`, pill tabs and fields as the public pages, and no styles of its own: every hand-written admin control takes the `.field` class (`.field-sm` inside tables and toolbars) with its label above (`.field-label`), and panels sit in `.admin-stack` at one even spacing.
- **Docs read in the app** (Admin › Docs) render through `.md-content`.
- **Docs on GitHub** can't load our fonts or CSS, so `scripts/docs.ts` draws each banner from the poster palette. It also checks that every Mermaid diagram uses the shared palette (`MERMAID_INIT`), and `mise run docs` fails on one that doesn't.
- **Page header subtext** runs the full width of the page column, with no narrower measure of its own.

## Changing the system

1. Change the token in `web/src/index.css`. If the docs' palette changes too, update `PALETTE` and `MERMAID_INIT` in `scripts/docs.ts`.
2. Regenerate the banners with `mise run docs`.
3. Update the Design System artifact so the brand book matches.
