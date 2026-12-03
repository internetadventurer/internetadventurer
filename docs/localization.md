<img src="assets/banner-localization.svg" alt="Localization: the site in your language." width="100%" />

# Localization

The site speaks English, Spanish, Catalan, French and German. Visitors pick a language in the footer; the choice is
remembered in their browser and sets `<html lang>`. Without a choice, the browser's first language we have wins.

## How it works

- `apps/site/web/src/lib/i18n.ts`: `t(key, vars)` for text, `tOr(key, fallback)` for text keyed by a server id (a guide
  section, a role, a topic), and `num(n)` for numbers in the reader's format.
- `apps/site/web/src/locales/en.ts` is the source. Every other dictionary is typed `Dict`, so a missing or extra key
  fails `pnpm turbo run typecheck`. There is no silent English fallback for a written key.
- `tOr` is the one exception: server labels we haven't translated yet (topic names, for now) show in English.

## Translated so far

The footer and language picker, the place guide (`/place/<slug>/guide`), the street lookup (`/places/street`),
Contribute (`/open/contribute`) and the solutions guide (`/open/solutions`). Other pages are English for now; move
them over a page at a time.

## Adding a language

1. Copy `locales/en.ts` to `locales/<code>.ts`, typed `Dict`, and translate every value. Keep `{placeholders}`.
2. Add it to `LOCALES` and `DICTS` in `lib/i18n.ts`.
3. Run the type check and the browser journeys. Translators who aren't developers can send text through Contact.

## Adding text

Add the key to `en.ts` first, then to every other dictionary in the same change. Use plain words and short sentences
in every language.
