-- dustinwhittle.com is an ordinary app on the public API, not part of the platform: stop seeding it (0029, 0030 put it
-- in). On a fresh install nothing refers to the seeded row, so it goes. Where the app was ever used (a grant, a pending
-- code, a webhook, API usage), the row stays as a normal registered app, managed in Admin like any other: deleting it
-- would sign that site out.
DELETE FROM "apps" WHERE "id" = 'dustinwhittle-com'
  AND NOT EXISTS (SELECT 1 FROM "oauth_grants" WHERE "app_id" = 'dustinwhittle-com')
  AND NOT EXISTS (SELECT 1 FROM "oauth_codes" WHERE "app_id" = 'dustinwhittle-com')
  AND NOT EXISTS (SELECT 1 FROM "webhooks" WHERE "app_id" = 'dustinwhittle-com')
  AND NOT EXISTS (SELECT 1 FROM "api_usage" WHERE "app_id" = 'dustinwhittle-com');
