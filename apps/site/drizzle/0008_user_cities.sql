CREATE TABLE "user_cities" (
	"user_id" text NOT NULL,
	"cc" text NOT NULL,
	"city" text NOT NULL,
	"checkins" integer,
	"places" integer,
	"first_at" bigint,
	"last_at" bigint,
	CONSTRAINT "user_cities_user_id_cc_city_pk" PRIMARY KEY("user_id","cc","city")
);
--> statement-breakpoint
ALTER TABLE "user_cities" ADD CONSTRAINT "user_cities_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_cities_cc_city_index" ON "user_cities" USING btree ("cc","city");