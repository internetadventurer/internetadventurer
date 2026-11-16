CREATE TABLE "usage_hourly" (
	"hour" text NOT NULL,
	"metric" text NOT NULL,
	"n" bigint NOT NULL,
	CONSTRAINT "usage_hourly_hour_metric_pk" PRIMARY KEY("hour","metric")
);
