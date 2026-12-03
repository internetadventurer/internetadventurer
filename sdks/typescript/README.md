# Internet Adventurer API for TypeScript and Node.js

The client for the [Internet Adventurer API](https://internetadventurer.com/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring `Retry-After`), an `Idempotency-Key` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the `…All` methods,
and exports streamed. Version 2.0.0, generated from the OpenAPI document; don't edit the client by hand.

## Install

```sh
npm install @internetadventurer/sdk
```

## Use

```ts
import { InternetAdventurer, ApiError } from "@internetadventurer/sdk";

const ia = new InternetAdventurer({ token: process.env.IA_TOKEN });
for await (const k of ia.listCheckinsAll({ q: "coffee", from: "2026-01-01" })) console.log(k.at_iso, k.place?.name);

try {
  await ia.proposePlaceChange(placeId, { changes: { name: "Café Central" }, note: "Renamed in May." });
} catch (e) {
  if (e instanceof ApiError) console.error(e.status, e.detail, e.requestId);
}
```

Node 20+, Deno, Bun and browsers; no dependencies. Parameter and response types come from the OpenAPI document.

Get a key at https://internetadventurer.com/platform/dashboard (your own data), or connect other members with OAuth 2.1
(https://internetadventurer.com/platform/documentation#oauth). Every operation and its parameters: https://internetadventurer.com/platform/documentation/reference.

## Develop

```sh
npm install && npm test   # builds dist/ and runs test/ against a stand-in fetch
```

Built by `mise run sdk` in the internetadventurer/internetadventurer repository (`scripts/sdks.ts`); how the libraries are made,
tested, versioned and released: `docs/sdks.md`. Changes: [CHANGELOG](../CHANGELOG.md).
