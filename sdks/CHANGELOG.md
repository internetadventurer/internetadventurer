# Changelog

Every client library (TypeScript and Node, Python, PHP, Go, Ruby) shares one version, kept in [`VERSION`](VERSION).
Newest first. How releases are made: [`docs/sdks.md`](../docs/sdks.md#releasing).

## 2.0.0 (2026-11-20)

- Everything a member can do in the site: check-in search and filters, editing check-ins made here, proposals for
  places and check-ins, lists, trips, privacy zones, circles, journeys, days per country and visits.
- Packages for npm, PyPI, Packagist, Go and RubyGems, each with its own tests.
- Retries honour `Retry-After`; every POST carries an `Idempotency-Key`; PATCH is retried only on 429.
