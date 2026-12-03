# Internet Adventurer API for Go

The client for the [Internet Adventurer API](https://internetadventurer.com/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring `Retry-After`), an `Idempotency-Key` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the `…All` methods,
and exports streamed. Version 2.0.0, generated from the OpenAPI document; don't edit the client by hand.

## Install

```sh
go get github.com/internetadventurer/internetadventurer/sdks/go/v2@v2.0.0
```

## Use

```go
import ia "github.com/internetadventurer/internetadventurer/sdks/go/v2"

c := ia.New(os.Getenv("IA_TOKEN"))
err := c.ListCheckinsAll(ctx, ia.Params{"q": "coffee"}, func(k ia.Object) bool {
	fmt.Println(k["at_iso"], k["place"].(ia.Object)["name"])
	return true
})
var apiErr *ia.APIError
if errors.As(err, &apiErr) {
	fmt.Println(apiErr.Status, apiErr.Detail, apiErr.RequestID)
}
```

Go 1.22+, standard library only.

Get a key at https://internetadventurer.com/platform/dashboard (your own data), or connect other members with OAuth 2.1
(https://internetadventurer.com/platform/documentation#oauth). Every operation and its parameters: https://internetadventurer.com/platform/documentation/reference.

## Develop

```sh
go test ./...   # the client against an httptest server
```

Built by `mise run sdk` in the internetadventurer/internetadventurer repository (`scripts/sdks.ts`); how the libraries are made,
tested, versioned and released: `docs/sdks.md`. Changes: [CHANGELOG](../CHANGELOG.md).
