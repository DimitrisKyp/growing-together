CREATE TABLE "event_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"occasion" text NOT NULL,
	"day" date NOT NULL,
	"completed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_history_people" (
	"history_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"is_celebrant" boolean NOT NULL,
	"is_listed" boolean NOT NULL,
	CONSTRAINT "event_history_people_history_id_user_id_pk" PRIMARY KEY("history_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "event_history_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "event_people" ADD COLUMN "show_as_contributor" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "event_history_people" ADD CONSTRAINT "event_history_people_history_id_event_history_id_fk" FOREIGN KEY ("history_id") REFERENCES "public"."event_history"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_history_people" ADD CONSTRAINT "event_history_people_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_history_people_user_id_idx" ON "event_history_people" USING btree ("user_id");