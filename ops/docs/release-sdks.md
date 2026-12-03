# Releasing the client libraries

How a new version of the client libraries reaches npm, PyPI, Packagist, the Go module proxy and RubyGems. How they're
made and tested is in the app repository: [Client libraries](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/sdks.md).

## Once: the accounts

| Registry | Package | Set up |
|---|---|---|
| npm | `@internetadventurer/sdk` | an npm organisation `internetadventurer` with two-factor; an automation token for publishing, kept in the vault |
| PyPI | `internetadventurer` | a PyPI project with a scoped API token (`UV_PUBLISH_TOKEN`), in the vault |
| RubyGems | `internetadventurer` | a RubyGems account with MFA required; an API key with push only (`GEM_HOST_API_KEY`), in the vault |
| Packagist | `internetadventurer/sdk` | Packagist reads a repository whose root is the package: create `dustinwhittle/internetadventurer-php` (public), submit it on packagist.org, and add Packagist's GitHub hook |
| Go | `github.com/internetadventurer/internetadventurer.com/sdks/go/v2` | nothing to register: the module proxy reads tags from the repository once it's public |

Until `internetadventurer.com` is public, Go can't fetch the module; publish the other four and keep the Go
download (`/sdk/internetadventurer.go`) as the way in.

## Every release

1. **Decide the version.** New operations or parameters: a minor release (2.1.0). A renamed or reshaped method: a
   major one (3.0.0), which also moves Go's module path to `…/sdks/go/v3`. Fixes only: a patch.
2. **Prepare** in the app repository, on main, up to date:

   ```sh
   mise run sdk:release -- 2.1.0
   ```

   It moves `sdks/VERSION`, adds a changelog entry (the API's commits since the last release, or `--notes "…"`),
   regenerates every library, runs each one's tests in its own language and builds the packages. It publishes nothing,
   and ends by printing exactly what publishing will run. All five toolchains must be installed: a release can't skip
   a language.
3. **Review and commit** the new version, the changelog and the regenerated files, then deploy (`ia deploy`) so the
   site's downloads and libraries page match.
4. **Publish**, with the tokens in your shell's memory only (`direnv` loads them from the vault):

   ```sh
   mise run sdk:release -- 2.1.0 --publish
   ```

   npm, PyPI and RubyGems receive the packages; the tags `sdks/v2.1.0` and `sdks/go/v2.1.0` are pushed; the PHP folder
   is split out (`git subtree split --prefix sdks/php`) and pushed with the tag `v2.1.0` to the PHP repository,
   which Packagist picks up from its hook.
5. **Check** each registry shows the version (npm, PyPI, RubyGems, Packagist, and `go list -m …@v2.1.0` once public),
   and install it in a scratch project.

## When something goes wrong

| Problem | Fix |
|---|---|
| One registry refused (an expired token, a name clash) | fix it, then publish that one alone: `mise run sdk:release -- 2.1.0 --publish --only python` |
| A published version is broken | registries don't allow replacing a version: release a patch (2.1.1); on npm also `npm deprecate @internetadventurer/sdk@2.1.0 "use 2.1.1"`, on PyPI yank it, on RubyGems `gem yank` |
| Packagist shows the old version | Packagist › the package › Update, then check the hook |
| A token leaked | revoke it at the registry first, then rotate it in the vault |
