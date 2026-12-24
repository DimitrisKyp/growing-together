import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, pgTable, primaryKey, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { EVENT_VISIBILITIES, NOTICE_KINDS, OCCASIONS, RSVPS } from "@/lib/event-rules";
import { users } from "./auth";

// Only the src/lib/event*.ts files that eslint.config.mjs names may read these tables, because they ask can() every time.

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    occasion: text("occasion", { enum: OCCASIONS }).notNull(),
    visibility: text("visibility", { enum: EVENT_VISIBILITIES }).notNull(),
    // An event that was deleted has no row, so that stage isn't here.
    stage: text("stage", { enum: ["planning", "completed", "cancelled"] })
      .notNull()
      .default("planning"),
    day: date("day", { mode: "string" }).notNull(),
    // The creator's. It decides when that day starts, for everyone in the event.
    timeZone: text("time_zone").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // How often the admins were asked what happened, after the day had passed.
    timesAsked: smallint("times_asked").notNull().default(0),
    // When everything about the event is deleted: 24 hours after it is completed, or when the seventh day after its date is
    // over. Postgres works it out, so it can't be forgotten when an event is postponed. From then on nobody can read the
    // event, even if the job that deletes it is late.
    purgeAt: timestamp("purge_at", { withTimezone: true })
      .notNull()
      .generatedAlwaysAs(
        // The detour through UTC is needed: Postgres only accepts calculations that give the same answer in every time zone.
        sql`case stage when 'completed' then (completed_at at time zone 'UTC' + interval '24 hours') at time zone 'UTC' when 'cancelled' then '-infinity'::timestamptz else (day + 8)::timestamp at time zone time_zone end`,
      ),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    // For the foreign key below.
    unique("events_id_visibility_unique").on(table.id, table.visibility),
    index("events_purge_at_idx").on(table.purgeAt),
    check("events_completed_check", sql`(${table.stage} = 'completed') = (${table.completedAt} is not null)`),
  ],
).enableRLS();

// Everybody who has something to do with an event, including the celebrants: the people it is for. There can be more than
// one, such as a couple on their anniversary.
export const eventPeople = pgTable(
  "event_people",
  {
    eventId: uuid("event_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // A copy of the event's. A check sees only its own row, so it needs this one here. The foreign key keeps the two the
    // same, and so also stops anyone from changing an event's visibility.
    visibility: text("visibility", { enum: EVENT_VISIBILITIES }).notNull(),
    // Empty for the celebrants of a secret event, who are kept here only so that it can be hidden from them.
    role: text("role", { enum: ["admin", "member"] }),
    // Empty until they answer.
    rsvp: text("rsvp", { enum: RSVPS }),
    isCelebrant: boolean("is_celebrant").notNull().default(false),
    // Whether their name is on the list that the celebrants see after the reveal, and in the history.
    showAsContributor: boolean("show_as_contributor").notNull().default(true),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    primaryKey({ columns: [table.eventId, table.userId] }),
    index("event_people_user_id_idx").on(table.userId),
    foreignKey({
      name: "event_people_event_fk",
      columns: [table.eventId, table.visibility],
      foreignColumns: [events.id, events.visibility],
    }).onDelete("cascade"),
    check("event_people_secret_check", sql`not (${table.visibility} = 'secret' and ${table.isCelebrant} and ${table.role} is not null)`),
    // Nobody asks the celebrant of a secret event whether they are coming.
    check("event_people_rsvp_check", sql`${table.role} is not null or ${table.rsvp} is null`),
    check("event_people_reason_check", sql`${table.role} is not null or ${table.isCelebrant}`),
  ],
).enableRLS();

// Somebody who was asked to join. They stay an outsider until they accept, which deletes this row and adds one above.
export const eventInvitations = pgTable(
  "event_invitations",
  {
    // Its own id for the link, so that the event's id stays unknown to whoever hasn't accepted.
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Kept, so that inviting again can't undo a "no".
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    unique("event_invitations_event_user_unique").on(table.eventId, table.userId),
    index("event_invitations_user_id_idx").on(table.userId),
    index("event_invitations_inviter_id_idx").on(table.inviterId),
    check("event_invitations_not_self_check", sql`${table.userId} <> ${table.inviterId}`),
  ],
).enableRLS();

// The planning checklist.
export const eventTasks = pgTable(
  "event_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    // Hidden from the celebrants, also in an open event. Hidden is the default, so forgetting it can't spoil anything.
    isSurprise: boolean("is_surprise").notNull().default(true),
    // When somebody deletes their account, their tasks stay for the others.
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    index("event_tasks_event_id_idx").on(table.eventId),
    index("event_tasks_created_by_idx").on(table.createdBy),
    index("event_tasks_assignee_id_idx").on(table.assigneeId),
  ],
).enableRLS();

// News about an event. Written in the same transaction as the change itself, so one can't happen without the other, and
// sent afterwards; the hourly job tries again what failed. The home page shows the same rows until they are dismissed.
export const eventNotices = pgTable(
  "event_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Not a foreign key, and with a copy of the title: "it was cancelled" has to outlive the event.
    eventId: uuid("event_id").notNull(),
    title: text("title").notNull(),
    kind: text("kind", { enum: NOTICE_KINDS }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    attempts: smallint("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  table => [index("event_notices_user_id_idx").on(table.userId), index("event_notices_event_id_idx").on(table.eventId)],
).enableRLS();

// The summary that stays when an event is deleted, saved when it is completed. It has the event's id, so it can't be saved
// twice. Names aren't copied: when people delete their account, they disappear from here too.
export const eventHistory = pgTable("event_history", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  occasion: text("occasion", { enum: OCCASIONS }).notNull(),
  day: date("day", { mode: "string" }).notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
}).enableRLS();

export const eventHistoryPeople = pgTable(
  "event_history_people",
  {
    historyId: uuid("history_id")
      .notNull()
      .references(() => eventHistory.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isCelebrant: boolean("is_celebrant").notNull(),
    // False for people who didn't want their name on the list. They still have the summary themselves.
    isListed: boolean("is_listed").notNull(),
  },
  table => [primaryKey({ columns: [table.historyId, table.userId] }), index("event_history_people_user_id_idx").on(table.userId)],
).enableRLS();
