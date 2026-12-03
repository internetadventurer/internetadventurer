# Internet Adventurer API for Ruby

The client for the [Internet Adventurer API](https://internetadventurer.com/platform/documentation): every operation as a method, with your
token sent for you, retries for 429s and 5xx (honouring `Retry-After`), an `Idempotency-Key` on every POST so a
retried write acts once, problem details raised as errors with the request id, pages followed by the `…All` methods,
and exports streamed. Version 2.0.0, generated from the OpenAPI document; don't edit the client by hand.

## Install

```sh
gem install internetadventurer   # or in a Gemfile: gem "internetadventurer"
```

## Use

```ruby
require "internetadventurer"

ia = InternetAdventurer::Client.new(ENV.fetch("IA_TOKEN"))
ia.list_checkins_all(q: "coffee", from: "2026-01-01") { |k| puts "#{k["at_iso"]} #{k["place"]["name"]}" }
begin
  ia.propose_place_change(place_id, changes: { name: "Café Central" }, note: "Renamed in May.")
rescue InternetAdventurer::ApiError => e
  puts "#{e.status} #{e.detail} #{e.request_id}"
end
```

Ruby 3.1+, standard library only.

Get a key at https://internetadventurer.com/platform/dashboard (your own data), or connect other members with OAuth 2.1
(https://internetadventurer.com/platform/documentation#oauth). Every operation and its parameters: https://internetadventurer.com/platform/documentation/reference.

## Develop

```sh
ruby -Ilib test/test_client.rb   # the client against a local stand-in server
```

Built by `mise run sdk` in the internetadventurer/internetadventurer repository (`scripts/sdks.ts`); how the libraries are made,
tested, versioned and released: `docs/sdks.md`. Changes: [CHANGELOG](../CHANGELOG.md).
