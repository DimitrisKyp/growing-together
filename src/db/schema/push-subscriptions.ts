import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sessions } from "./auth";

// Devices that want notifications. A device belongs to a session, not to a person: signing out, or resetting the
// password, deletes the session, and Postgres deletes this row with it. The next person on that device gets nothing.
export const pushSubscriptions = pgTable("push_subscriptions", {
  sessionId: uuid("session_id")
    .primaryKey()
    .references(() => sessions.id, { onDelete: "cascade" }),
  // An address at the browser's maker (Google, Apple...), different for every device.
  endpoint: text("endpoint").notNull().unique(),
  // The device's keys. Messages are encrypted with them, so the service in between can't read them.
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();
