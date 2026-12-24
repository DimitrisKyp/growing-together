import { sql } from "drizzle-orm";
import { check, index, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { SPECIAL_DATE_KINDS } from "@/lib/date-rules";
import { FEASTS } from "@/lib/easter";
import { users } from "./auth";
import { isDayOfYear } from "./checks";

// Dates people add about themselves, for their friends to see. Birthdays are in profiles, where every person has one.
export const specialDates = pgTable(
  "special_dates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: SPECIAL_DATE_KINDS }).notNull(),
    // Only for custom dates: "name day" is translated for whoever is reading.
    title: text("title"),
    // Either a day and a month, or a feast that moves with Easter. Its date is worked out when it is needed: a stored one
    // would be wrong the year after.
    day: smallint("day"),
    month: smallint("month"),
    feast: text("feast", { enum: FEASTS }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    index("special_dates_user_id_idx").on(table.userId),
    uniqueIndex("special_dates_one_name_day_idx")
      .on(table.userId)
      .where(sql`${table.kind} = 'name_day'`),
    check("special_dates_day_check", isDayOfYear(table.day, table.month)),
    // A check with an unknown (null) answer passes, so this one asks about nulls directly.
    check(
      "special_dates_when_check",
      sql`case when ${table.feast} is null then ${table.day} is not null and ${table.month} is not null
        else ${table.kind} = 'name_day' and ${table.day} is null and ${table.month} is null end`,
    ),
    check("special_dates_title_check", sql`(${table.kind} = 'custom') = (${table.title} is not null)`),
  ],
).enableRLS();
