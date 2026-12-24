CREATE TABLE "special_dates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text,
	"day" smallint NOT NULL,
	"month" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "special_dates_day_check" CHECK ("special_dates"."month" between 1 and 12 and "special_dates"."day" between 1 and
        case when "special_dates"."month" = 2 then 29 when "special_dates"."month" in (4, 6, 9, 11) then 30 else 31 end),
	CONSTRAINT "special_dates_title_check" CHECK (("special_dates"."kind" = 'custom') = ("special_dates"."title" is not null))
);
--> statement-breakpoint
ALTER TABLE "special_dates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "special_dates" ADD CONSTRAINT "special_dates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "special_dates_user_id_idx" ON "special_dates" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "special_dates_one_name_day_idx" ON "special_dates" USING btree ("user_id") WHERE "special_dates"."kind" = 'name_day';