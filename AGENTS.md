# Working in this repository

Internet Adventurer: an open, private-by-default community for location history. This one repository holds the
site and API (`apps/site`), the phone app (`apps/mobile`), the client libraries (`sdks/`), how it runs in production
(`ops/`) and the docs (`docs/`). The open place research is its own repository, `internetadventurer/data`.

Each folder with its own rules has an `AGENTS.md`: [apps/site](apps/site/AGENTS.md) · [apps/mobile](apps/mobile/AGENTS.md) ·
[ops](ops/AGENTS.md). Read the one for the folder you're changing too.

## Commands

| Do | Command (from the repository root) |
|---|---|
| Set up from a fresh clone | `mise run setup` (then `mise run doctor` if anything is missing) |
| Run the site | `mise run dev` (http://localhost:8000) · offline with a demo member: `mise run demo` |
| Every check that gates a deploy | `mise run check` |
| One kind of check | `pnpm turbo run typecheck` · `unused` · `build` · `test` · `e2e`; `mise run docs`; `mise run ops:check` |
| Everything else | `mise tasks` |

Tools: Node 26 and pnpm 12, pinned in `mise.toml`, `.node-version` and `package.json` (`engines`, `packageManager`);
change them together. One lockfile (`pnpm-lock.yaml`) for every package; never add a `package-lock.json`.
Shared tool versions (TypeScript 7.1, `@types/node`, Vitest, Playwright, tsx, Turbo) come from the `catalog:` in
`pnpm-workspace.yaml`; a package asks for `catalog:`. The site's packages extend `@internetadventurer/tsconfig`.
Local services run with Podman through `apps/site/scripts/compose` (`CONTAINER_RUNTIME=docker` for Docker); `pnpm dev`
starts them first (`dev:services` in `turbo.json`). The SDKs are generated (`mise run sdk`): never edit them by hand.

## Rules

- **Check before you push.** `mise run check` passes, or nothing ships. GitHub Actions is paused (billing), so this runs
  locally; pushing `main` deploys production.
- **Fix the code, not the test,** unless the test checks something that changed on purpose.
- **Secrets live only in the environment** (Vercel, GitHub secrets, the vault). Never in a file, a commit, a log or a
  message. Everything that isn't a key is a setting in Admin.
- **Public repositories.** The code is AGPL-3.0, the data repository CC0. Everything committed is public for good, history
  included: no secret, no member or customer data, no private notes, ever.
- **A package imports only what it declares** (pnpm is strict). A fix to a dependency is a patch in `patches/`,
  listed in `pnpm-workspace.yaml`.
- **Public copy** is about location history in general (Foursquare is one import source). It never mentions feature
  switches, purges or bring-your-own-AI.
- **Paid APIs** stay behind their admin switch, off by default, with a monthly cap; never pay for data or licences.
- **Docs change with the behaviour,** in the same commit. Every doc starts with its banner; `mise run docs` checks the
  banners and every relative link.
- **Commit messages** say what changed and why. Never edit an applied migration.
- **Writing:** plain words, short sentences.
