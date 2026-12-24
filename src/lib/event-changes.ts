import "server-only";
import { and, asc, count, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { eventNotices, eventPeople, events, eventTasks, users } from "@/db/schema";
import { dayIn, formatIsoDay } from "./calendar";
import { addNotices } from "./event-notices";
import { saveHistory } from "./event-history";
import { findEvent } from "./events";
import type { EventAction } from "./permissions";

// What admins can do to an event that is being planned, and leaving one. Every function starts with the id of the person
// who is asking, from their session.
//
// An event always has an admin. That rule is in the database (the trigger keep_event_admin, see
// drizzle/0016_keep-event-admin.sql), so it also holds when an account is deleted: whoever joined first takes over, and an
// event with nobody left is cancelled.

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type FoundEvent = NonNullable<Awaited<ReturnType<typeof findEvent>>>;

// Locks the event first and asks can() afterwards. Changes to one event happen one after the other, and somebody who has
// just lost their rights can't use them any more. Null if they may not.
function change<Result>(
  userId: string,
  eventId: string,
  action: EventAction,
  run: (tx: Transaction, found: FoundEvent) => Promise<Result>,
  now = new Date(),
): Promise<Result | null> {
  return db.transaction(async tx => {
    await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for("update");
    const found = await findEvent(userId, eventId, action, now, tx);
    return found?.event.stage === "planning" ? run(tx, found) : null;
  });
}

const person = (eventId: string, userId: string) => and(eq(eventPeople.eventId, eventId), eq(eventPeople.userId, userId));

// Only people who take part. The celebrants of a secret event have no role, so nothing is ever sent to them from here.
async function participants(tx: Transaction, eventId: string, except: string): Promise<string[]> {
  const rows = await tx
    .select({ id: eventPeople.userId })
    .from(eventPeople)
    .where(and(eq(eventPeople.eventId, eventId), isNotNull(eventPeople.role), ne(eventPeople.userId, except)));
  return rows.map(({ id }) => id);
}

export async function getManagePage(userId: string, eventId: string, now = new Date()) {
  const found = await findEvent(userId, eventId, "changeStage", now);
  if (!found) return null;
  const { event } = found;
  const people = await db
    .select({ id: users.id, name: users.name, role: eventPeople.role, isCelebrant: eventPeople.isCelebrant })
    .from(eventPeople)
    .innerJoin(users, eq(users.id, eventPeople.userId))
    .where(eq(eventPeople.eventId, eventId))
    .orderBy(asc(eventPeople.joinedAt), asc(users.name));
  const today = formatIsoDay(dayIn(event.timeZone, now));
  return {
    title: event.title,
    visibility: event.visibility,
    day: event.day,
    today,
    // Completing can't be undone and reveals a secret, so not before the day itself.
    canComplete: event.day <= today,
    celebrants: people.filter(({ isCelebrant }) => isCelebrant).map(({ id, name }) => ({ name, isMe: id === userId })),
    people: people.flatMap(({ id, name, role, isCelebrant }) => (role ? [{ id, name, role, isCelebrant, isMe: id === userId }] : [])),
  };
}

export function makeAdmin(userId: string, eventId: string, personId: string) {
  return change(userId, eventId, "manageMembers", async (tx, { event }) => {
    const changed = await tx
      .update(eventPeople)
      .set({ role: "admin" })
      .where(and(person(eventId, personId), eq(eventPeople.role, "member")))
      .returning({ id: eventPeople.userId });
    if (changed.length > 0) await addNotices(tx, event, "made_admin", [personId]);
    return "done" as const;
  });
}

// Also for yourself. Refused for the last admin: the trigger would choose somebody, and here a person can do that.
export function removeAdmin(userId: string, eventId: string, personId: string) {
  return change(userId, eventId, "manageMembers", async tx => {
    const [others] = await tx
      .select({ total: count() })
      .from(eventPeople)
      .where(and(eq(eventPeople.eventId, eventId), eq(eventPeople.role, "admin"), ne(eventPeople.userId, personId)));
    if (others.total === 0) return "last-admin" as const;
    await tx
      .update(eventPeople)
      .set({ role: "member" })
      .where(and(person(eventId, personId), eq(eventPeople.role, "admin")));
    return "done" as const;
  });
}

async function takeOut(tx: Transaction, eventId: string, personId: string) {
  await tx
    .update(eventTasks)
    .set({ assigneeId: null })
    .where(and(eq(eventTasks.eventId, eventId), eq(eventTasks.assigneeId, personId)));
  await tx.delete(eventNotices).where(and(eq(eventNotices.eventId, eventId), eq(eventNotices.userId, personId)));
  await tx.delete(eventPeople).where(person(eventId, personId));
}

// Not the celebrants: the event is for them. Nobody is told; the event is simply gone for that person.
export function removePerson(userId: string, eventId: string, personId: string) {
  return change(userId, eventId, "manageMembers", async tx => {
    const [found] = await tx
      .select({ isCelebrant: eventPeople.isCelebrant })
      .from(eventPeople)
      .where(and(person(eventId, personId), isNotNull(eventPeople.role)));
    if (found && !found.isCelebrant && personId !== userId) await takeOut(tx, eventId, personId);
    return "done" as const;
  });
}

// Whoever is alone has to cancel instead, which says what happens.
export function leaveEvent(userId: string, eventId: string) {
  return change(userId, eventId, "leave", async tx => {
    if ((await participants(tx, eventId, userId)).length === 0) return "alone" as const;
    await takeOut(tx, eventId, userId);
    return "left" as const;
  });
}

// `day` has passed eventDay(). The deadline for deleting moves by itself: Postgres works it out from the day.
export function changeDay(userId: string, eventId: string, day: string, now = new Date()) {
  return change(
    userId,
    eventId,
    "changeStage",
    async (tx, { event }) => {
      if (event.day === day) return "same" as const;
      await tx.update(events).set({ day, timesAsked: 0 }).where(eq(events.id, eventId));
      await tx.delete(eventNotices).where(and(eq(eventNotices.eventId, eventId), eq(eventNotices.kind, "overdue")));
      // Who could come on the old day may not be free on the new one.
      await tx
        .update(eventPeople)
        .set({ rsvp: null })
        .where(and(eq(eventPeople.eventId, eventId), ne(eventPeople.userId, userId)));
      await addNotices(tx, event, "postponed", await participants(tx, eventId, userId));
      return "done" as const;
    },
    now,
  );
}

// Hides the event from everyone at once. The hourly job deletes it.
export function cancelEvent(userId: string, eventId: string) {
  return change(userId, eventId, "changeStage", async (tx, { event }) => {
    await tx.update(events).set({ stage: "cancelled" }).where(eq(events.id, eventId));
    await tx.delete(eventNotices).where(eq(eventNotices.eventId, eventId));
    await addNotices(tx, event, "cancelled", await participants(tx, eventId, userId));
    await addNotices(tx, event, "cancelled", [userId], true);
    return "done" as const;
  });
}

export function completeEvent(userId: string, eventId: string, now = new Date()) {
  return change(
    userId,
    eventId,
    "changeStage",
    async (tx, { event }) => {
      if (event.day > formatIsoDay(dayIn(event.timeZone, now))) return "too-early" as const;
      await tx.update(events).set({ stage: "completed", completedAt: now }).where(eq(events.id, eventId));
      await tx.delete(eventNotices).where(eq(eventNotices.eventId, eventId));
      await saveHistory(tx, event, now);
      await addNotices(tx, event, "completed", await participants(tx, eventId, userId));
      if (event.visibility === "secret") {
        // The reveal: the first time that anything about this event is sent to the people it is for.
        const celebrants = await tx
          .select({ id: eventPeople.userId })
          .from(eventPeople)
          .where(and(eq(eventPeople.eventId, eventId), eq(eventPeople.isCelebrant, true)));
        const ids = celebrants.map(({ id }) => id);
        await addNotices(tx, event, "revealed", ids);
      }
      return "done" as const;
    },
    now,
  );
}
