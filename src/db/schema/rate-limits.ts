import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// One row per thing being counted (src/lib/rate-limit.ts). Rows are useless after expires_at and get deleted.
export const rateLimits = pgTable(
  "rate_limits",
  {
    // A keyed hash of the action plus the IP address and/or email, so neither can be read from here.
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  table => [index("rate_limits_expires_at_idx").on(table.expiresAt)],
).enableRLS();
