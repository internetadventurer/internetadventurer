CREATE TABLE "place_facts" (
	"venue_id" text PRIMARY KEY NOT NULL,
	"neighborhood" text,
	"locality" text,
	"region" text,
	"country" text,
	"landmark" text,
	"aliases" text[],
	"categories" text[],
	"website" text,
	"closed" text,
	"sources" text[] NOT NULL,
	"nominatim_at" bigint,
	"open_at" bigint,
	"at" bigint NOT NULL,
	"search_text" text
);
