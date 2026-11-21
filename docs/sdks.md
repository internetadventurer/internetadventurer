<img src="assets/banner-sdks.svg" alt="Client libraries: Seven languages from one OpenAPI document, tested in each, released together." width="100%" />

How the API's client libraries are made, tested, versioned and released. Using them is on the site:
[Client libraries](https://internetadventurer.com/platform/documentation/libraries), and in each package's README.
Releasing them to the registries is an operational how-to:
[Releasing the client libraries](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-sdks.md).

## What there is

| Library | Package | Where | Needs | Tests |
|---|---|---|---|---|
| TypeScript and Node.js | `@internetadventurer/sdk` (npm) | [`sdks/typescript`](../sdks/typescript/README.md) | Node 20+, Deno, Bun or a browser | `node --test` against a stand-in `fetch` |
| Python | `internetadventurer` (PyPI) | [`sdks/python`](../sdks/python/README.md) | Python 3.10+, httpx | pytest with `httpx.MockTransport` |
| PHP | `internetadventurer/sdk` (Packagist) | [`sdks/php`](../sdks/php/README.md) | PHP 8.1+, curl, json | against PHP's built-in server |
| Go | `github.com/dustinwhittle/internetadventurer.com/sdks/go/v2` | [`sdks/go`](../sdks/go/README.md) | Go 1.22+ | `go test` with `httptest` |
| Ruby | `internetadventurer` (RubyGems) | [`sdks/ruby`](../sdks/ruby/README.md) | Ruby 3.1+ | minitest against a local server |
| curl | every operation as a command | [`sdks/curl/curl.sh`](../sdks/curl/curl.sh) | curl | `bash -n` |
| Postman | a collection with every example | [`sdks/postman`](../sdks/postman/internetadventurer.postman_collection.json) | Postman or Bruno | the collection's item count |

The same clients are also single files to download from the site (`/sdk/`, from `web/public/sdk/`), with a snapshot
of `openapi.json`. Both forms come from one generator, so they're always the same code.

## How they're made

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#EEEDFF", "primaryTextColor": "#0B0B1A", "primaryBorderColor": "#5B4BFF", "lineColor": "#5A5B70", "secondaryColor": "#E3F8F2", "tertiaryColor": "#F5F5FA", "fontFamily": "Inter, system-ui, sans-serif"}}}%%
flowchart LR
  OPS["server/features/extapi-spec.ts<br/>OPS: every operation"] --> OA["openapi()<br/>OpenAPI 3.1"]
  OA --> GEN["scripts/sdks.ts"]
  V["sdks/VERSION"] --> GEN
  GEN --> PKG["sdks/&lt;language&gt;/<br/>packages with tests"]
  GEN --> DL["web/public/sdk/<br/>single files · curl · Postman · openapi.json"]
  OA --> REF["/platform/documentation/reference<br/>and the MCP tools"]
```

1. **One list of operations.** `OPS` in [`server/features/extapi-spec.ts`](../server/features/extapi-spec.ts) names
   each operation, its method, path, scope, parameters and an example answer. It makes the REST route, the OpenAPI
   document, the reference page, the MCP tool and, through the generator, every library.
2. **The generator** ([`scripts/sdks.ts`](../scripts/sdks.ts)) reads the OpenAPI document back (not `OPS` directly, so
   the libraries see exactly what outside generators would) and writes, per language, a hand-written **core** and one
   **method per operation** named after its `operationId` (`listCheckins`, `list_checkins`, `ListCheckins`).
3. **The core** is the same in every language:
   - the bearer token, a `User-Agent` naming the library and version;
   - retries for 429 and 5xx with exponential backoff that honours `Retry-After` (at most 60 s); PATCH is retried only
     on 429, because a repeated edit could land after a newer one;
   - an `Idempotency-Key` on every POST, kept across retries, so a retried check-in or proposal acts once;
   - problem details (RFC 9457) raised as the library's error type with `status`, `title`, `detail`, `hint` and the
     request id;
   - pagination: for operations whose example answer carries a cursor (`next_cursor`, `next_before`, `next_from`),
     an extra `…All` method follows the pages and yields each item;
   - streaming: the NDJSON exports are read line by line, never buffered whole (PHP reads the body, then splits).
4. **Types.** TypeScript gets a parameter type and a response type per operation, inferred from the document's
   parameters and examples. The other languages take and return plain maps, as their HTTP libraries do.

## Changing them

| You want | Do |
|---|---|
| a new operation, or a changed one | change `OPS` (see [Development › An external API operation](development.md#where-to-change-things)), then `mise run sdk` |
| a change to every client's behaviour | change the core in `scripts/sdks.ts` for every language, then `mise run sdk` and `mise run sdk:test` |
| a new language | add a generator function, a package (manifest, README, test, LICENSE) to `files()`, its test to `scripts/sdk-release.ts`, and a row above and on the libraries page |

Never edit a file under `sdks/` or `web/public/sdk/` by hand: `tests/sdks.test.ts` fails when any differs from what
the generator writes (`mise run sdk -- --check` says which), and also runs the Node client end to end against the API.

## Testing

```sh
mise run sdk:test                 # every package's own tests, in its own language
mise run sdk:test -- --only go    # one
```

[`scripts/sdk-release.ts`](../scripts/sdk-release.ts) runs each package's tests with its own toolchain and skips a
language whose toolchain isn't installed, saying so. Node and Python come with this repository's `mise.toml`; Go, PHP
and Ruby aren't pinned, so setup stays quick: install them (`mise use go@1.24 php@8.3 ruby@3.3`, or your system's) to
run all five. Each test runs the client against a stand-in of the API and checks the same four things: pages followed,
an `Idempotency-Key` on POST, a 429 retried, and a problem raised as the library's error.

## Versions

- **One version for all**, in [`sdks/VERSION`](../sdks/VERSION), written into every manifest and client by the
  generator; [`sdks/CHANGELOG.md`](../sdks/CHANGELOG.md) records each release.
- **Semantic versioning against the API.** The API itself only adds things within `/v1`, so most releases are minor
  (new operations, new parameters). A major version changes a method's name or shape; for Go it also changes the
  module path (`…/sdks/go/v3`), as Go requires from v2 on.
- **Tags:** `sdks/v<version>` for the release, `sdks/go/v<version>` for Go's module proxy, and `v<version>` on the
  PHP split repository that Packagist reads.

## Releasing

```sh
mise run sdk:release -- 2.1.0              # version, changelog, regenerate, test and build every package; publishes nothing
mise run sdk:release -- 2.1.0 --publish    # the same, then npm, PyPI, RubyGems, and the tags for Go and PHP
```

The first form is safe anywhere and shows exactly what publishing would run. Publishing needs a clean tree and the
registry tokens in the environment (`NPM_TOKEN`, `UV_PUBLISH_TOKEN`, `GEM_HOST_API_KEY`), never in a file. The
accounts, tokens, the PHP split repository and the order of a release are in the operations how-to:
[Releasing the client libraries](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-sdks.md).
Until the repository is public, Go and Packagist can't fetch from it; npm, PyPI and RubyGems don't need it.

Read next: [The API and developer platform](api.md) · [Development](development.md) · [The phone app](mobile.md)
