import { sql } from "drizzle-orm";
import { boolean, check, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { routing } from "@/i18n/routing";
import { ROAST_LEVELS } from "@/lib/profile-rules";
import { THEME_CHOICES } from "@/lib/theme";
import { users } from "./auth";

// What people tell us about themselves. The row is made at the end of onboarding, so having one means "ready to use
// the app". It is separate from users, which belongs to Better Auth. The name stays there.
export const profiles = pgTable(
  "profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    // Three numbers, not a date: the year is optional, and a birthday is the same day in every timezone.
    birthDay: smallint("birth_day").notNull(),
    birthMonth: smallint("birth_month").notNull(),
    birthYear: smallint("birth_year"),
    showBirthYear: boolean("show_birth_year").notNull().default(false),
    // Leaves this person out when a friend's friends look at that friend's list.
    hiddenFromFriendLists: boolean("hidden_from_friend_lists").notNull().default(false),
    // For emails and reminders, which are written when nobody has a page open. Pages use the address (/en, /el).
    language: text("language", { enum: routing.locales }).notNull(),
    // For devices where no theme was chosen yet. Each device can still have its own.
    theme: text("theme", { enum: THEME_CHOICES }).notNull().default("system"),
    roastLevel: text("roast_level", { enum: ROAST_LEVELS }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  table => [
    // The form checks this too. Here it also holds for scripts and future code.
    check(
      "profiles_birthday_check",
      sql`${table.birthMonth} between 1 and 12 and ${table.birthDay} between 1 and
        case when ${table.birthMonth} = 2 then 29 when ${table.birthMonth} in (4, 6, 9, 11) then 30 else 31 end`,
    ),
  ],
).enableRLS();
