CREATE TABLE "ui_daily" (
	"day" text NOT NULL,
	"kind" text NOT NULL,
	"a" text NOT NULL,
	"b" text DEFAULT '' NOT NULL,
	"n" bigint NOT NULL,
	CONSTRAINT "ui_daily_day_kind_a_b_pk" PRIMARY KEY("day","kind","a","b")
);
