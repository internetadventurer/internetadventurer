# Internet Adventurer API for PHP

The client for the [Internet Adventurer API](https://internetadventurer.com/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring `Retry-After`), an `Idempotency-Key` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the `…All` methods,
and exports streamed. Version 2.0.0, generated from the OpenAPI document; don't edit the client by hand.

## Install

```sh
composer require internetadventurer/sdk
```

## Use

```php
<?php
require 'vendor/autoload.php';

$ia = new InternetAdventurer\Client(getenv('IA_TOKEN'));
foreach ($ia->listCheckinsAll(['q' => 'coffee', 'from' => '2026-01-01']) as $k) {
    echo $k['at_iso'], ' ', $k['place']['name'], PHP_EOL;
}
try {
    $ia->proposePlaceChange($placeId, ['changes' => ['name' => 'Café Central'], 'note' => 'Renamed in May.']);
} catch (InternetAdventurer\ApiError $e) {
    echo $e->status, ' ', $e->getMessage(), ' ', $e->requestId, PHP_EOL;
}
```

PHP 8.1+ with the curl and json extensions; no other dependencies.

Get a key at https://internetadventurer.com/platform/dashboard (your own data), or connect other members with OAuth 2.1
(https://internetadventurer.com/platform/documentation#oauth). Every operation and its parameters: https://internetadventurer.com/platform/documentation/reference.

## Develop

```sh
composer test   # php tests/run.php: the client against a local stand-in server
```

Built by `mise run sdk` in the internetadventurer/internetadventurer repository (`scripts/sdks.ts`); how the libraries are made,
tested, versioned and released: `docs/sdks.md`. Changes: [CHANGELOG](../CHANGELOG.md).
