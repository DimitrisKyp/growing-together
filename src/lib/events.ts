import "server-only";
import { and, asc, count, eq, gt, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { eventPeople, events, users } from "@/db/schema";
import { dayIn, daysBetween, parseDay, type Day } from "./calendar";
import { MAX_ACTIVE_EVENTS, type NewEvent } from "./event-rules";
import { selectFriends } from "./friends";
import { can, type EventAction, type EventState, type Viewer } from "./permissions";

// Reads the event tables, together with the other files that eslint.config.mjs names. Every function starts with the id of
// the person who is asking, from their session, and nothing leaves here without a yes from can().

type EventRow = typeof events.$inferSelect;

export function toDay(value: string): Day {
  const day = parseDay(value);
  if (!day) throw new Error("An event has an impossible day");
  return day;
}

export const daysAwayOf = (event: Pick<EventRow, "day" | "timeZone">, now: Date) =>
  daysBetween(dayIn(event.timeZone, now), toDay(event.day));

const stateOf = (event: EventRow, now: Date): EventState => ({
  visibility: event.visibility,
  stage: event.stage,
  albumOpen: daysAwayOf(event, now) <= 1,
});

// Past its deadline an event is gone, also when the job that deletes it hasn't run yet. This includes cancelled ones.
export const isAlive = (now: Date) => gt(events.purgeAt, now);

// The event, if this person may do this with it. Null is the only other answer: "you may not" would already tell the
// celebrant that there is something to find.
export async function findEvent(
  userId: string,
  eventId: string,
  action: EventAction,
  now = new Date(),
  from: Pick<typeof db, "select"> = db,
) {
  const [row] = await from
    .select({ event: events, role: eventPeople.role, isCelebrant: eventPeople.isCelebrant })
    .from(events)
    .innerJoin(eventPeople, and(eq(eventPeople.eventId, events.id), eq(eventPeople.userId, userId)))
    .where(and(eq(events.id, eventId), isAlive(now)));
  if (!row) return null;
  const viewer: Viewer = { role: row.role, isCelebrant: row.isCelebrant };
  const may = (other: EventAction) => can(viewer, other, stateOf(row.event, now));
  return may(action) ? { event: row.event, viewer, may } : null;
}

export async function getEvent(userId: string, eventId: string, now = new Date()) {
  const found = await findEvent(userId, eventId, "view", now);
  if (!found) return null;
  const people = await db
    .select({
      id: users.id,
      name: users.name,
      role: eventPeople.role,
      isCelebrant: eventPeople.isCelebrant,
      rsvp: eventPeople.rsvp,
      isListed: eventPeople.showAsContributor,
    })
    .from(eventPeople)
    .innerJoin(users, eq(users.id, eventPeople.userId))
    .where(eq(eventPeople.eventId, eventId))
    .orderBy(asc(eventPeople.joinedAt), asc(users.name));

  const { title, occasion, visibility, stage, day, purgeAt } = found.event;
  const { isCelebrant } = found.viewer;
  // After the reveal. Before it, can() has already said no.
  const isSurprised = isCelebrant && visibility === "secret";
  const canAnswer = found.may("answer");
  return {
    title,
    occasion,
    visibility,
    stage,
    day: toDay(day),
    daysAway: daysAwayOf(found.event, now),
    isSurprised,
    // Only once it is completed: before that, the day can still change.
    deletedAt: stage === "completed" ? purgeAt : null,
    canManage: found.may("changeStage"),
    canLeave: found.may("leave") && people.filter(person => person.role).length > 1,
    canInvite: stage === "planning" && found.may("manageMembers"),
    celebrants: people.filter(person => person.isCelebrant).map(({ id, name }) => ({ name, isMe: id === userId })),
    // Without the celebrants of a secret event: they have no role.
    members: people.flatMap(({ id, name, role, rsvp, isListed }) =>
      role && (isListed || !isSurprised) ? [{ name, role, rsvp: canAnswer ? rsvp : null, isMe: id === userId }] : [],
    ),
    canAnswer,
    // Null for people who have no choice.
    isListed: canAnswer && !isCelebrant ? (people.find(person => person.id === userId)?.isListed ?? null) : null,
  };
}

// The events somebody is part of, soonest first.
export async function listEvents(userId: string, now = new Date()) {
  const rows = await db
    .select({ event: events, role: eventPeople.role, isCelebrant: eventPeople.isCelebrant })
    .from(eventPeople)
    .innerJoin(events, eq(events.id, eventPeople.eventId))
    .where(
      and(
        eq(eventPeople.userId, userId),
        isAlive(now),
        // A secret event never leaves the database for its celebrant. can() below would stop it too.
        or(eq(eventPeople.isCelebrant, false), eq(events.visibility, "open"), eq(events.stage, "completed")),
      ),
    )
    .orderBy(asc(events.day), asc(events.createdAt));
  const visible = rows.filter(({ event, ...viewer }) => can(viewer, "view", stateOf(event, now)));
  if (visible.length === 0) return [];

  const celebrants = await db
    .select({ eventId: eventPeople.eventId, id: users.id, name: users.name })
    .from(eventPeople)
    .innerJoin(users, eq(users.id, eventPeople.userId))
    .where(
      and(
        eq(eventPeople.isCelebrant, true),
        inArray(
          eventPeople.eventId,
          visible.map(({ event }) => event.id),
        ),
      ),
    )
    .orderBy(asc(users.name));
  return visible.map(({ event }) => ({
    id: event.id,
    title: event.title,
    visibility: event.visibility,
    isCompleted: event.stage === "completed",
    day: toDay(event.day),
    daysAway: daysAwayOf(event, now),
    celebrants: celebrants.filter(person => person.eventId === event.id).map(({ id, name }) => ({ name, isMe: id === userId })),
  }));
}

// `input` has passed eventInput(). Whether the people are friends is checked here, because only the database knows.
export async function createEvent(userId: string, { celebrants, ...input }: NewEvent, timeZone: string) {
  const [active] = await db
    .select({ total: count() })
    .from(eventPeople)
    .innerJoin(events, eq(events.id, eventPeople.eventId))
    .where(and(eq(eventPeople.userId, userId), eq(eventPeople.role, "admin"), eq(events.stage, "planning"), isAlive(new Date())));
  if (active.total >= MAX_ACTIVE_EVENTS) return { status: "too-many" as const };

  return db.transaction(async tx => {
    const others = celebrants.filter(id => id !== userId);
    const friends = others.length > 0 ? await selectFriends(userId, tx).where(inArray(users.id, others)) : [];
    if (friends.length !== others.length) return { status: "not-friends" as const };

    const { visibility } = input;
    const [{ id }] = await tx
      .insert(events)
      .values({ ...input, timeZone })
      .returning({ id: events.id });
    await tx.insert(eventPeople).values([
      { eventId: id, visibility, userId, role: "admin", rsvp: "going", isCelebrant: celebrants.includes(userId) },
      ...others.map(other => ({
        eventId: id,
        visibility,
        userId: other,
        // In an open event they take part from the start.
        role: visibility === "open" ? ("member" as const) : null,
        isCelebrant: true,
      })),
    ]);
    return { status: "created" as const, id };
  });
}
