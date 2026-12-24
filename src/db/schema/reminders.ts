import { boolean, date, index, pgTable, primaryKey, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { REMINDER_CHANNELS } from "@/lib/reminder-rules";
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

// How somebody wants their reminders. No row means the defaults in src/lib/reminder-rules.ts.
export const reminderPreferences = pgTable("reminder_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  daysBefore: smallint("days_before").array().notNull(),
  channel: text("channel", { enum: REMINDER_CHANNELS }).notNull(),
  paused: boolean("paused").notNull(),
}).enableRLS();

// Friends somebody wants no reminders about. The friend is never told.
export const mutedFriends = pgTable(
  "muted_friends",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    friendId: uuid("friend_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  table => [primaryKey({ columns: [table.userId, table.friendId] }), index("muted_friends_friend_id_idx").on(table.friendId)],
).enableRLS();
