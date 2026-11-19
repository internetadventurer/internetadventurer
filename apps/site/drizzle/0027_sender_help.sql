-- Mail comes from help@ (19 Nov 2026): an administrator's sender or reply-to still on hello@internetadventurer.com moves
-- to help@; any other address they chose stays as it is.
UPDATE "app_state" SET "v" = jsonb_set("v", '{email.from}', to_jsonb(replace("v"->>'email.from', 'hello@internetadventurer.com', 'help@internetadventurer.com')))
  WHERE "k" = 'config' AND "v"->>'email.from' LIKE '%hello@internetadventurer.com%';--> statement-breakpoint
UPDATE "app_state" SET "v" = jsonb_set("v", '{email.reply_to}', '"help@internetadventurer.com"')
  WHERE "k" = 'config' AND "v"->>'email.reply_to' = 'hello@internetadventurer.com';
