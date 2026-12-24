CREATE TABLE "event_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "event_notices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "purge_at" timestamp with time zone GENERATED ALWAYS AS (case stage when 'completed' then (completed_at at time zone 'UTC' + interval '24 hours') at time zone 'UTC' when 'cancelled' then '-infinity'::timestamptz else (day + 8)::timestamp at time zone time_zone end) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "event_notices" ADD CONSTRAINT "event_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_notices_user_id_idx" ON "event_notices" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_notices_event_id_idx" ON "event_notices" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "events_purge_at_idx" ON "events" USING btree ("purge_at");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_completed_check" CHECK (("events"."stage" = 'completed') = ("events"."completed_at" is not null));