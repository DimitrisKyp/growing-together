import "server-only";
import { and, asc, eq, inArray, isNull, notExists, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { eventInvitations, eventPeople, events, profiles, reminderPreferences, users } from "@/db/schema";
import { parseDay, type Day } from "./calendar";
import type { Occasion } from "./event-rules";
import { findEvent, isAlive } from "./events";
import { blockBetween, listInvitable } from "./friends";
import { listGroupMembers } from "./groups";
import { DEFAULT_PREFERENCES } from "./reminder-rules";

// Every function starts with the id of the person who is asking, from their session.

type Transaction = Pick<typeof db, "select" | "update" | "delete">;

// ----- For admins

const findEventToInviteTo = async (userId: string, eventId: string) => {
  const found = await findEvent(userId, eventId, "manageMembers");
  return found?.event.stage === "planning" ? found.event : null;
};

// What the invite page shows. Null for everybody who isn't an admin of this event.
export async function getInvitePage(userId: string, eventId: string) {
  const event = await findEventToInviteTo(userId, eventId);
  if (!event) return null;
  const [people, sent, invitable, groups] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, isCelebrant: eventPeople.isCelebrant })
      .from(eventPeople)
      .innerJoin(users, eq(users.id, eventPeople.userId))
      .where(eq(eventPeople.eventId, eventId))
      .orderBy(asc(users.name)),
    db
      .select({ id: eventInvitations.id, userId: users.id, name: users.name, declinedAt: eventInvitations.declinedAt })
      .from(eventInvitations)
      .innerJoin(users, eq(users.id, eventInvitations.userId))
      .where(eq(eventInvitations.eventId, eventId))
      .orderBy(asc(users.name)),
    listInvitable(userId),
    listGroupMembers(userId),
  ]);
  const taken = new Set([...people.map(person => person.id), ...sent.map(invitation => invitation.userId)]);
  const free = invitable.filter(person => !taken.has(person.id));
  return {
    title: event.title,
    visibility: event.visibility,
    celebrants: people.filter(person => person.isCelebrant).map(({ id, name }) => ({ name, isMe: id === userId })),
    friends: free.filter(person => person.via.length === 0).map(({ id, name }) => ({ id, name })),
    friendsOfFriends: free.filter(person => person.via.length > 0),
    groups: groups
      .map(({ name, memberIds }) => ({ name, memberIds: memberIds.filter(id => free.some(person => person.id === id)) }))
      .filter(group => group.memberIds.length > 0),
    sent: sent.map(({ id, name, declinedAt }) => ({ id, name, declined: declinedAt !== null })),
  };
}

// Null if this person may not invite. Otherwise the people who were invited, with what is needed to tell them.
// The ids come from the browser. Whoever can't be invited is left out, and that always includes the celebrants, who are
// in event_people even when the event is a secret from them.
export async function inviteToEvent(userId: string, eventId: string, ids: string[]) {
  if (!(await findEventToInviteTo(userId, eventId))) return null;
  const invitable = (await listInvitable(userId)).map(person => person.id).filter(id => ids.includes(id));
  if (invitable.length === 0) return [];
  const inEvent = db.select({ id: eventPeople.userId }).from(eventPeople).where(eq(eventPeople.eventId, eventId));
  const allowed = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, invitable), notInArray(users.id, inEvent)));
  if (allowed.length === 0) return [];
  const created = await db
    .insert(eventInvitations)
    .values(allowed.map(({ id }) => ({ eventId, userId: id, inviterId: userId })))
    .onConflictDoNothing()
    .returning({ id: eventInvitations.id });
  if (created.length === 0) return [];

  const rows = await db
    .select({
      invitationId: eventInvitations.id,
      userId: users.id,
      email: users.email,
      language: profiles.language,
      channel: reminderPreferences.channel,
    })
    .from(eventInvitations)
    .innerJoin(users, eq(users.id, eventInvitations.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(reminderPreferences, eq(reminderPreferences.userId, users.id))
    .where(
      inArray(
        eventInvitations.id,
        created.map(({ id }) => id),
      ),
    );
  return rows.map(row => ({ ...row, channel: row.channel ?? DEFAULT_PREFERENCES.channel }));
}
export type Invited = NonNullable<Awaited<ReturnType<typeof inviteToEvent>>>[number];

// Only while there is no answer. A "no" stays, or it could be undone by cancelling and inviting again.
export async function cancelEventInvitation(userId: string, eventId: string, invitationId: string) {
  if (!(await findEventToInviteTo(userId, eventId))) return;
  await db
    .delete(eventInvitations)
    .where(and(eq(eventInvitations.id, invitationId), eq(eventInvitations.eventId, eventId), isNull(eventInvitations.declinedAt)));
}

// ----- For the person who was invited

// All that an outsider may know. A secret one says who invited them and nothing else: no name, no occasion, no day.
export type ReceivedInvitation = { id: string; inviter: string; declined: boolean } & (
  { visibility: "secret" } | { visibility: "open"; title: string; occasion: Occasion; day: Day | null; celebrants: string[] }
);

const selectReceived = (from: Pick<typeof db, "select"> = db) =>
  from
    .select({ invitation: eventInvitations, inviter: users.name, event: events })
    .from(eventInvitations)
    .innerJoin(events, and(eq(events.id, eventInvitations.eventId), eq(events.stage, "planning"), isAlive(new Date())))
    .innerJoin(users, eq(users.id, eventInvitations.inviterId))
    .$dynamic();
const isMine = (userId: string) =>
  and(eq(eventInvitations.userId, userId), notExists(blockBetween(eventInvitations.inviterId, eventInvitations.userId)));

async function describe(rows: Awaited<ReturnType<typeof selectReceived>>): Promise<ReceivedInvitation[]> {
  const openIds = rows.filter(row => row.event.visibility === "open").map(row => row.event.id);
  const celebrants =
    openIds.length === 0
      ? []
      : await db
          .select({ eventId: eventPeople.eventId, name: users.name })
          .from(eventPeople)
          .innerJoin(users, eq(users.id, eventPeople.userId))
          .where(and(inArray(eventPeople.eventId, openIds), eq(eventPeople.isCelebrant, true)))
          .orderBy(asc(users.name));
  return rows.map(({ invitation, inviter, event }) => {
    const base = { id: invitation.id, inviter, declined: invitation.declinedAt !== null };
    if (event.visibility === "secret") return { ...base, visibility: "secret" };
    return {
      ...base,
      visibility: "open",
      title: event.title,
      occasion: event.occasion,
      day: parseDay(event.day),
      celebrants: celebrants.filter(person => person.eventId === event.id).map(person => person.name),
    };
  });
}

export async function listReceivedInvitations(userId: string) {
  return describe(
    await selectReceived()
      .where(and(isMine(userId), isNull(eventInvitations.declinedAt)))
      .orderBy(asc(eventInvitations.createdAt)),
  );
}

// Also after a "no", so that people can still change their mind.
export async function getReceivedInvitation(userId: string, invitationId: string): Promise<ReceivedInvitation | null> {
  const [invitation] = await describe(await selectReceived().where(and(isMine(userId), eq(eventInvitations.id, invitationId))));
  return invitation ?? null;
}

// The event's id, or null if there is nothing to accept any more.
export async function acceptEventInvitation(userId: string, invitationId: string): Promise<string | null> {
  return db.transaction(async tx => {
    // Locked, so an admin who cancels at the same moment comes either before or after, never in between.
    const [found] = await selectReceived(tx)
      .where(and(isMine(userId), eq(eventInvitations.id, invitationId)))
      .for("update", { of: eventInvitations });
    if (!found) return null;
    const { id: eventId, visibility } = found.event;
    // Whoever has a row already keeps it as it is.
    await tx.insert(eventPeople).values({ eventId, visibility, userId, role: "member", rsvp: "going" }).onConflictDoNothing();
    await tx.delete(eventInvitations).where(eq(eventInvitations.id, invitationId));
    return eventId;
  });
}

export async function declineEventInvitation(userId: string, invitationId: string) {
  await db
    .update(eventInvitations)
    .set({ declinedAt: new Date() })
    .where(and(eq(eventInvitations.id, invitationId), eq(eventInvitations.userId, userId), isNull(eventInvitations.declinedAt)));
}

export async function getInviterId(userId: string, invitationId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: eventInvitations.inviterId })
    .from(eventInvitations)
    .where(and(eq(eventInvitations.id, invitationId), eq(eventInvitations.userId, userId)));
  return row?.id ?? null;
}

// Part of blocking somebody. What they sent looks like an ordinary "no" to them, so they can't tell.
export async function endEventInvitations(tx: Transaction, blockerId: string, blockedId: string) {
  await tx
    .update(eventInvitations)
    .set({ declinedAt: new Date() })
    .where(and(eq(eventInvitations.inviterId, blockedId), eq(eventInvitations.userId, blockerId), isNull(eventInvitations.declinedAt)));
  await tx.delete(eventInvitations).where(and(eq(eventInvitations.inviterId, blockerId), eq(eventInvitations.userId, blockedId)));
}
