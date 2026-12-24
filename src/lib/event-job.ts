import "server-only";
import { and, count, eq, lt, lte, ne, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { eventHistory, eventHistoryPeople, eventNotices, eventPeople, events } from "@/db/schema";
import { hourIn } from "./calendar";
import { addNotices, deliverNotices } from "./event-notices";
import { daysAwayOf, isAlive } from "./events";
import { FIRST_HOUR, LAST_HOUR } from "./reminder-rules";

const HOUR_MS = 60 * 60 * 1000;
// Admins are asked what happened this many days after the event, unless they already said it. On the last of these days
// it is still there; when that day is over it gets deleted.
const ASK_AFTER_DAYS = [1, 4, 7];
// The news that an event was cancelled is the only trace of it, so that doesn't stay for long either.
const KEEP_NOTICES_MS = 7 * 24 * HOUR_MS;
// The job runs every hour. An event that is still here this long after its deadline means that it didn't.
const LATE_MS = 3 * HOUR_MS;

const logFailure = (what: string, error: unknown) =>
  console.error(what, error instanceof Error ? error.message.split("\n")[0] : typeof error);

// The hourly work on events. Every step can be repeated: a run that crashes, or two at the same time, do no harm. One
// event's problem never stops the others.
export async function runEventJob(now = new Date()) {
  const result = { asked: 0, deleted: 0, late: 0, sent: 0, failed: 0 };

  const [late] = await db
    .select({ total: count() })
    .from(events)
    .where(and(ne(events.stage, "cancelled"), lt(events.purgeAt, new Date(now.getTime() - LATE_MS))));
  result.late = late.total;

  // ----- Ask the admins of events whose day has passed
  const overdue = await db
    .select()
    .from(events)
    // Every time zone's "yesterday" is before tomorrow in UTC. daysAwayOf() decides exactly.
    .where(and(eq(events.stage, "planning"), isAlive(now), lte(events.day, sql`${now.toISOString()}::timestamptz::date + 1`)));
  for (const event of overdue) {
    const hour = hourIn(event.timeZone, now);
    const step = ASK_AFTER_DAYS.filter(days => -daysAwayOf(event, now) >= days).length;
    if (step <= event.timesAsked || hour < FIRST_HOUR || hour > LAST_HOUR) continue;
    try {
      result.asked += await db.transaction(async tx => {
        // Only one run gets the row. The day is checked again, because somebody may have just moved the event.
        const claimed = await tx
          .update(events)
          .set({ timesAsked: step })
          .where(and(eq(events.id, event.id), eq(events.stage, "planning"), eq(events.day, event.day), lt(events.timesAsked, step)))
          .returning({ id: events.id });
        if (claimed.length === 0) return 0;
        const admins = await tx
          .select({ id: eventPeople.userId })
          .from(eventPeople)
          .where(and(eq(eventPeople.eventId, event.id), eq(eventPeople.role, "admin")));
        // The new question replaces the old one.
        await tx.delete(eventNotices).where(and(eq(eventNotices.eventId, event.id), eq(eventNotices.kind, "overdue")));
        const ids = admins.map(({ id }) => id);
        await addNotices(tx, event, "overdue", ids);
        return 1;
      });
    } catch (error) {
      logFailure("Asking about an event failed", error);
      result.failed++;
    }
  }

  // ----- Delete events past their deadline, and cancelled ones
  const expired = await db.select({ id: events.id }).from(events).where(lte(events.purgeAt, now)).limit(1000);
  for (const { id } of expired) {
    try {
      result.deleted += await db.transaction(async tx => {
        // Photo files (task 8.6) and unpaid balances (phase 6) have to be dealt with here, before the row: it is the only
        // thing that still knows about them.
        // The people, invitations and tasks go with the row (on delete cascade).
        const deleted = await tx
          .delete(events)
          .where(and(eq(events.id, id), lte(events.purgeAt, now)))
          .returning({ id: events.id });
        if (deleted.length > 0) await tx.delete(eventNotices).where(and(eq(eventNotices.eventId, id), ne(eventNotices.kind, "cancelled")));
        return deleted.length;
      });
    } catch (error) {
      logFailure("Deleting an event failed", error);
      result.failed++;
    }
  }

  // ----- Leftovers
  const people = db.select().from(eventHistoryPeople).where(eq(eventHistoryPeople.historyId, eventHistory.id));
  await db.delete(eventHistory).where(notExists(people));
  await db.delete(eventNotices).where(lt(eventNotices.createdAt, new Date(now.getTime() - KEEP_NOTICES_MS)));

  const delivered = await deliverNotices(now);
  result.sent = delivered.sent;
  result.failed += delivered.failed;
  return result;
}
