# The site and the API

Everything here runs from `apps/site`: `server/` (Hono on Node 26), `web/` (SolidJS 2), `api/` (Vercel Functions),
`drizzle/` (migrations). Vercel builds from this folder. How it's built and changed: [docs/development.md](../../docs/development.md).

- **Member data** is read and written through `withMember(uid, tx => …)`, so row-level security shows only that
  member's rows. Member tables have forced row-level security.
- **Handlers stay thin:** `server/routes/` parses and answers; the logic lives in `server/features/`.
- **Errors say what broke and what to do** (`server/errors.ts`); the UI shows `errText(e)`.
- **Settings** come from `setting("key")` (`server/config.ts`), keys from `key()`/`env()` (`server/env.ts`). A new key
  goes in `ENVIRONMENT` in `server/config.ts`, then `mise run docs` regenerates `docs/environment.md`.
- **Colours** come from the design system's tokens, never a page's own hex or palette.
- **Outside links** use `External` (`web/src/components/Links.tsx`): a new tab, said so.
- **A new API operation** is one entry in `server/features/extapi-spec.ts`, then `mise run sdk` regenerates `sdks/`.
- **The docs** are read at run time from the repository root's `docs/`; the build copies them into `apps/site/docs`
  (git-ignored) for the deployed function. Edit the root copy only.
- **Tests** run against a real Postgres and stand-ins (`tests/fake-foursquare.ts`): `pnpm turbo run test`, and the
  browser journeys with `pnpm turbo run e2e`.
