CREATE TABLE "profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"birth_day" smallint NOT NULL,
	"birth_month" smallint NOT NULL,
	"birth_year" smallint,
	"show_birth_year" boolean DEFAULT false NOT NULL,
	"language" text NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"roast_level" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_birthday_check" CHECK ("profiles"."birth_month" between 1 and 12 and "profiles"."birth_day" between 1 and
        case when "profiles"."birth_month" = 2 then 29 when "profiles"."birth_month" in (4, 6, 9, 11) then 30 else 31 end)
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;