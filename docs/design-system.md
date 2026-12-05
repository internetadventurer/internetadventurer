<img src="assets/banner-design-system.svg" alt="Design system: One look for the site, the docs and the admin: tokens, type and components." width="100%" />

The site, the docs and Admin share one design system: the shared brand (tokens version 1) that Internet Adventurer has
in common with dustinwhittle.com and Alyrova. Internet Adventurer keeps its own copy and its own code; it shares only the
tokens and the rules. This page covers what the system is, where it lives and the rules to follow.

- **The tokens** live in `web/src/tokens.json`, as data. `web/src/index.css` defines each one as a CSS variable in both
  themes; `tests/brand-tokens.test.ts` proves the two match, that every text pair passes WCAG 2.2 AA, that no accent is
  yellow or orange, and that no component sets its own hex colour.
- **The components** live in `web/src/components/ui/`.
- **The docs' banners and diagrams** come from the same tokens, via `scripts/docs.ts`.

## The look: the route

Internet Adventurer is the **route**: the lines between places. Its accent is **beacon** (soft pink) for waypoints, map
pins, route lines and the "new country" moment, one beacon element per view. **Contour** lines sit behind travel
content (`.contour-bg`, page headers and navy bands draw one shared drawing as a mask). Sky, sea and navy are used as
in every brand of the family, and the primary button is **action** everywhere.

**The mark** is a trail of dots leading to a pin: a white trail and a beacon pin on a navy tile (`server/data/logo.svg`,
`web/public/favicon.svg`, `Logo.tsx`; the app icons and `og.png` are rendered from it).

## Two themes

**Daylight** and **Night watch**. The theme follows the device (`prefers-color-scheme`) until the visitor pins one with
the footer's Theme menu; the pin is `data-theme` on `<html>`, set before first paint by a one-line script in
`web/index.html` whose hash is the only inline script the CSP allows (`server/security/csp.ts`, `THEME_SCRIPT`). Dark
values are written twice on purpose (pinned, and following the device) and a test keeps them equal. Tailwind's `dark:`
variant covers both. Code that draws on a canvas or a map reads colours with `brand()` or `night()` (`lib/utils.ts`).

## Colour has a job

Every colour means one thing. A page never sets its own colours: it uses the tokens (Tailwind classes like
`bg-sky-soft text-sky-ink`, or `var(--…)`).

| Tokens | Means |
|---|---|
| `paper`, `surface`, `line`, `ink`, `muted` | the page, raised panels, hairlines (decorative only), text, secondary text |
| `action`, `on-action` | the one primary button per view, for the thing the page is for |
| `sky`, `sky-ink`, `sky-soft` | the voyage: links (`sky-ink` in every brand), visited areas on maps, highlighted panels |
| `sea`, `sea-ink`, `sea-soft` | the good stuff: done, connected, been there |
| `beacon`, `beacon-ink`, `beacon-soft` | the route: pins, route lines, the new-place moment, travel callouts |
| `navy`, `navy-ink`, `navy-soft`, `on-navy` | deep bands (`.band-navy`: heroes, calls to action, the privacy band) and source labels |
| `lime`, `lime-ink`, `lime-soft` | Alyrova's accent: here only a chart step and the gold tier |
| `contour` | topographic lines and map grids: decoration only |
| `danger`, `warning` | status only, always with a word or an icon (`warning` is ours, not shared) |
| `focus`, `field-border` | the focus ring; the edge of fields and outline buttons (3:1, where `line` isn't) |

The rules: a fill takes its `on-*` text, never white (except `on-navy`, which is white); coloured text uses the `*-ink`
token (the beacon fill fails as text); on a navy band the action button turns paper, and coloured words there are the
beacon fill, at heading size only.

**Maps** (`mapColors()` in `lib/utils.ts`): places you've been and the route between them in beacon with a beacon-ink
edge (the pink alone is under 3:1 on a light map), places still to see in sky-ink, visited areas filled sky with
sky-ink edges and labels, anything private in the quiet grey. The globes sit on navy in both themes and use the Night
watch values.

**Charts**: five series, `chart-1` to `chart-5` (sky, beacon and lime at the lightness a chart mark needs in each
theme), then `field-border` grey for "other", in that order, never cycled (`series()`). They pass the dataviz palette
validator with no warnings in both themes. Series are always named and every chart carries its numbers as a table for
screen readers (`ChartJS`). Ramps are one hue each (`ramp("sky")`, `ramp("sea")`). One axis per chart.

## Type

- **Bricolage Grotesque** (display): every `h1` and `h2`, and `.font-display`.
- **Atkinson Hyperlegible Next** (body): everything else. Both are self-hosted (`@fontsource-variable/*`), never from
  Google Fonts.
- **The system's monospace face** for code, keys and IDs (`code`, `kbd` and `pre` pick it up): nothing to download.

| Class | Size / line height / weight | Use |
|---|---|---|
| `.t-hero` | 112px (clamps down) / 0.92 / 800 | one per page, the home page's title |
| `.t-title` | 72px / 0.95 / 800 | page titles |
| `.t-heading` | 44px / 1.05 / 700 | section headings |
| `.t-subheading` | 28px / 1.1 / 700 | card titles |
| `.t-figure` | 40px / 1 / 800, tabular | the number leading a stat tile |
| `.t-lead` | 22px / 1.5, muted | the intro under a title |
| `.t-body` | 18px / 1.6 | running text (the body default) |
| `.t-label` | 15px / 1.35 / 700 | labels, chips, button text: sentence case, never all caps |
| `.t-small` | 14px / 1.45, muted | footnotes, sources, captions |

Every page ends with where its data comes from.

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
| Shadow | `--shadow-lift` on hover (`.shadow-lift-hover`), `--shadow-hairline` under the header | nothing else casts a shadow |
| Focus | 2px `focus` outline, 2px offset | every interactive element, set once in `index.css`; a **Skip to content** link comes first on every page, and moving to another page puts focus on its content (`<main id="main">`) |
| Control edge | `field-border` | the edge of fields and outline buttons: 3:1 on paper and surface in both themes (WCAG 1.4.11) |
| Radius | `--radius-sm` 6, `md` 8, `lg` 12, `xl` 16, `pill` 999 | the brand's radii |

## Components

| Component | Where | Rule |
|---|---|---|
| `Button` | `ui/button.tsx` | the default is the `action` fill, one per view; everything else is `outline` (a 3:1 edge), `secondary` or a link. Text is the label style, bold |
| `Badge` | `ui/badge.tsx` | status variants carry a word, not only a colour |
| `Card`, `CardHeader` | `ui/card.tsx` | the panel for web pages and every Admin section |
| `Audience`, `AudienceRings` | `ui/audience.tsx` | who sees something: a dot for only me, then a ring each for circles, members and public, always with the words |
| Source chip | `Place.tsx` facts | `navy-ink` on `navy-soft`, beside every sourced fact |
| `Input`, `Textarea`, `Field` | `ui/input.tsx` | every form field: 40px high, 12px corners, a 3:1 edge; `Field` gives each a label, help and an error the same way, and ties the help and error to the field (`aria-describedby`, `aria-invalid`) |
| `Code`, `CodeTabs`, `CopyButton` | `features/platform/code.tsx` | code Solid renders (the developer docs, the dashboard): a copy button on every block, language tabs whose choice holds across the page; `tone="dark"` puts it on the navy panel (the API reference's code column, in both themes) |
| Syntax highlighting | `lib/highlight.ts`, `lib/highlight-watch.ts` | every code block on the site, Markdown ones included, in the site's own themes (`ia-light`, `ia-dark`) built from the tokens: keywords beacon-ink, functions sky-ink, strings sea-ink, numbers lime-ink, comments muted; grammars load on first use |
| `SecretDialog` | `features/platform/secret.tsx` | a new secret: a modal with one-click copy and the warning that it's shown once |
| `YourAtlas` | `components/YourAtlas.tsx` | the signed-in home's top, the brand's reference screen |
| `.md-content` | `index.css` | Markdown in Admin › Docs and Content, site pages and journeys (`paper-prose` for long reading) |

## Web, docs and Admin

- **Admin** uses the same `Card`, `Button`, `Badge`, pill tabs and fields as the public pages, and no styles of its own: every hand-written admin control takes the `.field` class (`.field-sm` inside tables and toolbars) with its label above (`.field-label`), and panels sit in `.admin-stack` at one even spacing.
- **Docs read in the app** (Admin › Docs) render through `.md-content`.
- **Docs on GitHub** can't load our fonts or CSS, so `scripts/docs.ts` draws each banner from the tokens (a navy band, contour lines, the mark). It also checks that every Mermaid diagram uses the shared palette (`MERMAID_INIT`), and `mise run docs` fails on one that doesn't.
- **Page header subtext** runs the full width of the page column, with no narrower measure of its own.

## Changing the system

1. Change the value in `web/src/tokens.json`, then the same value in all three blocks of `web/src/index.css` (Daylight,
   pinned Night watch, and the device's dark mode); `tests/brand-tokens.test.ts` fails until they agree and pass AA.
2. A change to a `shared` token is a change to the whole family: bump `version` and tell the dustinwhittle.com project.
   An Internet Adventurer-only token goes under `local`.
3. Regenerate the banners with `mise run docs`, then screenshot both themes at desktop and phone widths and run the axe
   check (`e2e/a11y.spec.ts`).
