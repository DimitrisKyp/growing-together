import "server-only";
import { and, asc, desc, eq, exists, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { eventNotices, events, profiles, reminderPreferences, users } from "@/db/schema";
import { env } from "./env";
import { eventNoticeMessage } from "./event-notice-message";
import type { NoticeKind } from "./event-rules";
import { isAlive } from "./events";
import { notify } from "./notify";
import { DEFAULT_PREFERENCES } from "./reminder-rules";

const MAX_ATTEMPTS = 3;
// After this long, whoever claimed a notice and didn't finish has crashed.
const CLAIM_MS = 10 * 60 * 1000;
const BATCH = 100;

// Call it inside the transaction of the change. `alreadySent` is for the person who made the change themselves.
export async function addNotices(
  tx: Pick<typeof db, "insert">,
  event: { id: string; title: string },
  kind: NoticeKind,
  userIds: string[],
  alreadySent = false,
) {
  if (userIds.length === 0) return;
  const sentAt = alreadySent ? new Date() : null;
  await tx.insert(eventNotices).values(userIds.map(userId => ({ userId, eventId: event.id, title: event.title, kind, sentAt })));
}

// What the home page shows, newest first. News about an event goes when the event goes, except that it was cancelled.
export function listNotices(userId: string, now = new Date()) {
  const event = db
    .select()
    .from(events)
    .where(and(eq(events.id, eventNotices.eventId), isAlive(now)));
  return db
    .select({ id: eventNotices.id, kind: eventNotices.kind, title: eventNotices.title, eventId: eventNotices.eventId })
    .from(eventNotices)
    .where(and(eq(eventNotices.userId, userId), isNull(eventNotices.seenAt), or(eq(eventNotices.kind, "cancelled"), exists(event))))
    .orderBy(desc(eventNotices.createdAt))
    .limit(10);
}

export async function dismissNotices(userId: string, ids: string[]) {
  if (ids.length === 0) return;
  await db
    .update(eventNotices)
    .set({ seenAt: new Date() })
    .where(and(eq(eventNotices.userId, userId), inArray(eventNotices.id, ids)));
}

// Sends what is waiting. Safe to run at the same time as another one: each notice is claimed by one of them.
export async function deliverNotices(now = new Date()) {
  const result = { sent: 0, failed: 0 };
  const waiting = db
    .select({ id: eventNotices.id })
    .from(eventNotices)
    .where(
      and(
        isNull(eventNotices.sentAt),
        // Already read in the app.
        isNull(eventNotices.seenAt),
        lt(eventNotices.attempts, MAX_ATTEMPTS),
        or(isNull(eventNotices.claimedAt), lt(eventNotices.claimedAt, new Date(now.getTime() - CLAIM_MS))),
      ),
    )
    .orderBy(asc(eventNotices.createdAt))
    .limit(BATCH)
    .for("update", { skipLocked: true });
  const claimed = await db
    .update(eventNotices)
    .set({ claimedAt: now, attempts: sql`${eventNotices.attempts} + 1` })
    .where(inArray(eventNotices.id, waiting))
    .returning({ id: eventNotices.id, userId: eventNotices.userId, kind: eventNotices.kind, eventId: eventNotices.eventId });
  if (claimed.length === 0) return result;

  const people = await db
    .select({ userId: users.id, email: users.email, language: profiles.language, channel: reminderPreferences.channel })
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(reminderPreferences, eq(reminderPreferences.userId, users.id))
    .where(
      inArray(
        users.id,
        claimed.map(notice => notice.userId),
      ),
    );
  // One at a time: email services limit how many messages they take per second.
  for (const { id, userId, kind, eventId } of claimed) {
    try {
      const person = people.find(someone => someone.userId === userId);
      if (person) {
        const message = eventNoticeMessage(person.language, kind, eventId, env.BETTER_AUTH_URL);
        await notify({ ...person, channel: person.channel ?? DEFAULT_PREFERENCES.channel }, message);
      }
      await db.update(eventNotices).set({ sentAt: new Date() }).where(eq(eventNotices.id, id));
      result.sent++;
    } catch (error) {
      console.error("An event notice failed", error instanceof Error ? error.message.split("\n")[0] : typeof error);
      result.failed++;
    }
  }
  return result;
}
