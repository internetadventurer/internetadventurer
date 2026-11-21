# Client libraries

The Internet Adventurer API's clients, generated from its OpenAPI document by `scripts/sdks.ts`. One version for all
([`VERSION`](VERSION)); what changed: [`CHANGELOG.md`](CHANGELOG.md).

| Folder | Package | Install |
|---|---|---|
| [`typescript/`](typescript/README.md) | `@internetadventurer/sdk` | `npm install @internetadventurer/sdk` |
| [`python/`](python/README.md) | `internetadventurer` | `pip install internetadventurer` |
| [`php/`](php/README.md) | `internetadventurer/sdk` | `composer require internetadventurer/sdk` |
| [`go/`](go/README.md) | `github.com/dustinwhittle/internetadventurer.com/sdks/go/v2` | `go get github.com/dustinwhittle/internetadventurer.com/sdks/go/v2` |
| [`ruby/`](ruby/README.md) | `internetadventurer` | `gem install internetadventurer` |
| [`curl/`](curl/curl.sh) | every operation as a curl command | `bash curl.sh` (read it first) |
| [`postman/`](postman/internetadventurer.postman_collection.json) | a Postman collection | import it, set `token` |

Not published yet: until the first release, download the single files from
[internetadventurer.com/platform/documentation/libraries](https://internetadventurer.com/platform/documentation/libraries).

```sh
mise run sdk              # regenerate everything here from the OpenAPI document (never edit by hand)
mise run sdk:test         # each package's own tests, in its own language
mise run sdk:release -- 2.1.0    # version, changelog, test and build (add --publish to release)
```

How they're made, tested, versioned and released: [`docs/sdks.md`](../docs/sdks.md). Publishing to the registries:
[Releasing the client libraries](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-sdks.md).
