CREATE TABLE "event_people" (
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"visibility" text NOT NULL,
	"role" text,
	"is_celebrant" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_people_event_id_user_id_pk" PRIMARY KEY("event_id","user_id"),
	CONSTRAINT "event_people_secret_check" CHECK (not ("event_people"."visibility" = 'secret' and "event_people"."is_celebrant" and "event_people"."role" is not null)),
	CONSTRAINT "event_people_reason_check" CHECK ("event_people"."role" is not null or "event_people"."is_celebrant")
);
--> statement-breakpoint
ALTER TABLE "event_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"occasion" text NOT NULL,
	"visibility" text NOT NULL,
	"stage" text DEFAULT 'planning' NOT NULL,
	"day" date NOT NULL,
	"time_zone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_id_visibility_unique" UNIQUE("id","visibility")
);
--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_people" ADD CONSTRAINT "event_people_event_fk" FOREIGN KEY ("event_id","visibility") REFERENCES "public"."events"("id","visibility") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_people_user_id_idx" ON "event_people" USING btree ("user_id");