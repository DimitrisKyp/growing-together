import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./auth";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const userId = (name: string) =>
  uuid(name)
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

// Accepting an invitation deletes it, so it works only once. The others are deleted after they expire.
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    inviterId: userId("inviter_id"),
    // In lower case, like users.email.
    email: text("email").notNull(),
    // A hash of the token in the link. Whoever reads this table still can't open an invitation.
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    // Declining is kept secret: to the sender it keeps looking open until it expires.
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    // Kept, so that inviting again can't undo a "no".
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  table => [uniqueIndex("invitations_inviter_email_idx").on(table.inviterId, table.email), index("invitations_email_idx").on(table.email)],
).enableRLS();

// One row per pair, with the smaller id first, so the same friendship can't be stored twice.
export const friendships = pgTable(
  "friendships",
  {
    userA: userId("user_a"),
    userB: userId("user_b"),
    createdAt: createdAt(),
  },
  table => [
    primaryKey({ columns: [table.userA, table.userB] }),
    index("friendships_user_b_idx").on(table.userB),
    check("friendships_order_check", sql`${table.userA} < ${table.userB}`),
  ],
).enableRLS();

// Blocked people can't invite the one who blocked them, and are never told.
export const blocks = pgTable(
  "blocks",
  {
    blockerId: userId("blocker_id"),
    blockedId: userId("blocked_id"),
    createdAt: createdAt(),
  },
  table => [
    primaryKey({ columns: [table.blockerId, table.blockedId] }),
    index("blocks_blocked_id_idx").on(table.blockedId),
    check("blocks_not_self_check", sql`${table.blockerId} <> ${table.blockedId}`),
  ],
).enableRLS();
