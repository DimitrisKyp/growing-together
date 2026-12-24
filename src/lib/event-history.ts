import "server-only";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { eventHistory, eventHistoryPeople, eventPeople, events, users } from "@/db/schema";
import { toDay } from "./events";
import { can } from "./permissions";

const HOUR_MS = 60 * 60 * 1000;
const MAX_SHOWN = 100;

// Part of completing an event, in the same transaction: there is never a completed event without its summary.
export async function saveHistory(tx: Pick<typeof db, "select" | "insert">, event: typeof events.$inferSelect, completedAt: Date) {
  const { id, title, occasion, day } = event;
  await tx.insert(eventHistory).values({ id, title, occasion, day, completedAt });
  const people = await tx.select().from(eventPeople).where(eq(eventPeople.eventId, id));
  await tx.insert(eventHistoryPeople).values(
    people.map(({ userId, isCelebrant, showAsContributor }) => ({
      historyId: id,
      userId,
      isCelebrant,
      // The celebrants are what the event was about, so they are always there.
      isListed: isCelebrant || showAsContributor,
    })),
  );
}

// The events somebody took part in, newest first. An event gets here when it is deleted, 24 hours after it was completed;
// until then it has its own page.
export async function listHistory(userId: string, now = new Date()) {
  const rows = await db
    .select({ history: eventHistory, isCelebrant: eventHistoryPeople.isCelebrant })
    .from(eventHistoryPeople)
    .innerJoin(eventHistory, eq(eventHistory.id, eventHistoryPeople.historyId))
    .where(and(eq(eventHistoryPeople.userId, userId), lte(eventHistory.completedAt, new Date(now.getTime() - 24 * HOUR_MS))))
    .orderBy(desc(eventHistory.day), desc(eventHistory.completedAt))
    .limit(MAX_SHOWN);
  const visible = rows.filter(({ isCelebrant }) =>
    can({ role: isCelebrant ? null : "member", isCelebrant }, "viewHistory", { visibility: "open", stage: "deleted", albumOpen: false }),
  );
  if (visible.length === 0) return [];

  const people = await db
    .select({ historyId: eventHistoryPeople.historyId, id: users.id, name: users.name, isCelebrant: eventHistoryPeople.isCelebrant })
    .from(eventHistoryPeople)
    .innerJoin(users, eq(users.id, eventHistoryPeople.userId))
    .where(
      and(
        eq(eventHistoryPeople.isListed, true),
        inArray(
          eventHistoryPeople.historyId,
          visible.map(({ history }) => history.id),
        ),
      ),
    )
    .orderBy(asc(users.name));
  return visible.map(({ history: { id, title, occasion, day } }) => {
    const names = (celebrants: boolean) =>
      people
        .filter(person => person.historyId === id && person.isCelebrant === celebrants)
        .map(person => ({ name: person.name, isMe: person.id === userId }));
    return { id, title, occasion, day: toDay(day), celebrants: names(true), contributors: names(false) };
  });
}
