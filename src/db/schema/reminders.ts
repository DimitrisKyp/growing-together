import { date, pgTable, primaryKey, smallint, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";

// One row per person per day: "today's reminder for this person is taken care of". The primary key is what keeps the
// job from sending twice, even when it runs twice at the same moment.
export const reminderDeliveries = pgTable(
  "reminder_deliveries",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The day where that person lives.
    day: date("day", { mode: "string" }).notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull(),
    attempts: smallint("attempts").notNull().default(1),
    // Empty while it is being sent, or when sending failed.
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  table => [primaryKey({ columns: [table.userId, table.day] })],
).enableRLS();
