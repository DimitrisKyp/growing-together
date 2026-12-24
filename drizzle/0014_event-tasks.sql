CREATE TABLE "event_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"title" text NOT NULL,
	"is_surprise" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"assignee_id" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_tasks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_people" ADD COLUMN "rsvp" text;--> statement-breakpoint
ALTER TABLE "event_tasks" ADD CONSTRAINT "event_tasks_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_tasks" ADD CONSTRAINT "event_tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_tasks" ADD CONSTRAINT "event_tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_tasks_event_id_idx" ON "event_tasks" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_tasks_created_by_idx" ON "event_tasks" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "event_tasks_assignee_id_idx" ON "event_tasks" USING btree ("assignee_id");--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_rsvp_check" CHECK ("event_people"."role" is not null or "event_people"."rsvp" is null);