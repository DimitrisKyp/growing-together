import "server-only";
import { and, eq, gte, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { mutedFriends, profiles, reminderDeliveries, reminderPreferences, users } from "@/db/schema";
import { dayIn, hourIn } from "./calendar";
import { sendEmail } from "./email";
import { env } from "./env";
import { sendPush } from "./push";
import { reminderMessage, type ReminderDate } from "./reminder-message";
import { DEFAULT_PREFERENCES, FIRST_HOUR, LAST_HOUR } from "./reminder-rules";
import { listUpcoming } from "./special-dates";

const MAX_ATTEMPTS = 3;
// After this long, whoever claimed a reminder and didn't finish has crashed.
const CLAIM_MS = 10 * 60 * 1000;
// Vercel stops the job after 60 seconds (see the route). It stops itself earlier; the next hour does the rest.
const TIME_BUDGET_MS = 45_000;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

// True for exactly one caller. It is a single statement: checking first and writing later would let two runs through.
// The second half takes over a claim that was never finished, up to a few times.
async function claim(userId: string, day: string, now: Date): Promise<boolean> {
  const { attempts, claimedAt, sentAt } = reminderDeliveries;
  const rows = await db
    .insert(reminderDeliveries)
    .values({ userId, day, claimedAt: now })
    .onConflictDoUpdate({
      target: [reminderDeliveries.userId, reminderDeliveries.day],
      set: { claimedAt: now, attempts: sql`${attempts} + 1` },
      setWhere: and(isNull(sentAt), lt(claimedAt, new Date(now.getTime() - CLAIM_MS)), lt(attempts, MAX_ATTEMPTS)),
    })
    .returning({ userId: reminderDeliveries.userId });
  return rows.length > 0;
}

type Person = {
  id: string;
  email: string;
  language: (typeof profiles.$inferSelect)["language"];
  preferences: Pick<typeof reminderPreferences.$inferSelect, "daysBefore" | "channel"> | null;
};

async function findDue(person: Person, timeZone: string, now: Date): Promise<ReminderDate[]> {
  const { daysBefore } = person.preferences ?? DEFAULT_PREFERENCES;
  const muted = await db.select({ id: mutedFriends.friendId }).from(mutedFriends).where(eq(mutedFriends.userId, person.id));
  return (await listUpcoming(person.id, timeZone, now)).flatMap(({ friend, ...date }) =>
    friend && daysBefore.includes(date.daysAway) && !muted.some(({ id }) => id === friend.id) ? [{ ...date, friend }] : [],
  );
}

async function deliver(person: Person, dates: ReminderDate[]) {
  const { push, email } = reminderMessage(person.language, dates, env.BETTER_AUTH_URL);
  const { channel } = person.preferences ?? DEFAULT_PREFERENCES;
  // Without a device that takes notifications, it becomes an email.
  if (channel === "push" && (await sendPush({ userId: person.id }, push)) > 0) return;
  await sendEmail({ to: person.email, ...email });
}

// Sends everybody the reminders of their day. Safe to run at any time and as often as you like.
// If it crashes between sending and writing down that it did, that one person gets a second message: a reminder that
// comes twice is better than one that never comes.
export async function sendReminders(now = new Date()) {
  const startedAt = Date.now();
  const result = { sent: 0, failed: 0, finished: true };
  await db.delete(reminderDeliveries).where(lt(reminderDeliveries.claimedAt, new Date(now.getTime() - KEEP_MS)));

  const zones = await db.selectDistinct({ timeZone: profiles.timeZone }).from(profiles);
  for (const { timeZone } of zones) {
    const hour = hourIn(timeZone, now);
    if (hour < FIRST_HOUR || hour > LAST_HOUR) continue;
    const today = dayIn(timeZone, now);
    const day = `${today.year}-${pad(today.month)}-${pad(today.day)}`;

    const done = db
      .select()
      .from(reminderDeliveries)
      .where(
        and(
          eq(reminderDeliveries.userId, users.id),
          eq(reminderDeliveries.day, day),
          or(isNotNull(reminderDeliveries.sentAt), gte(reminderDeliveries.attempts, MAX_ATTEMPTS)),
        ),
      );
    const people = await db
      .select({
        id: users.id,
        email: users.email,
        language: profiles.language,
        preferences: { daysBefore: reminderPreferences.daysBefore, channel: reminderPreferences.channel },
      })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(reminderPreferences, eq(reminderPreferences.userId, users.id))
      .where(
        and(
          eq(profiles.timeZone, timeZone),
          or(isNull(reminderPreferences.userId), eq(reminderPreferences.paused, false)),
          notExists(done),
        ),
      );

    // One at a time: email services limit how many messages they take per second.
    for (const person of people) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) return { ...result, finished: false };
      try {
        const due = await findDue(person, timeZone, now);
        if (due.length === 0 || !(await claim(person.id, day, now))) continue;
        await deliver(person, due);
        await db
          .update(reminderDeliveries)
          .set({ sentAt: new Date() })
          .where(and(eq(reminderDeliveries.userId, person.id), eq(reminderDeliveries.day, day)));
        result.sent++;
      } catch (error) {
        // One person's problem must not cost the others their reminder. Tried again in an hour.
        console.error("A reminder failed", error instanceof Error ? error.message.split("\n")[0] : typeof error);
        result.failed++;
      }
    }
  }
  return result;
}
