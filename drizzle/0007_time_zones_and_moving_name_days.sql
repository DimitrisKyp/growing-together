ALTER TABLE "special_dates" ALTER COLUMN "day" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "special_dates" ALTER COLUMN "month" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "time_zone" text DEFAULT 'Europe/Athens' NOT NULL;--> statement-breakpoint
ALTER TABLE "special_dates" ADD COLUMN "feast" text;--> statement-breakpoint
ALTER TABLE "special_dates" ADD CONSTRAINT "special_dates_when_check" CHECK (case when "special_dates"."feast" is null then "special_dates"."day" is not null and "special_dates"."month" is not null
        else "special_dates"."kind" = 'name_day' and "special_dates"."day" is null and "special_dates"."month" is null end);