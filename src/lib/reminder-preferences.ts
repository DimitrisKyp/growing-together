import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { mutedFriends, reminderPreferences, users } from "@/db/schema";
import { selectFriends } from "./friends";
import { DEFAULT_PREFERENCES, type PreferencesInput } from "./reminder-rules";

// Every function starts with the id of the person who is asking, from their session.

export async function getReminderPreferences(userId: string) {
  const friends = selectFriends(userId).as("friends");
  const [[saved], people] = await Promise.all([
    db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, userId)),
    db
      .select({ id: friends.id, name: friends.name, mutedId: mutedFriends.friendId })
      .from(friends)
      .leftJoin(mutedFriends, and(eq(mutedFriends.userId, userId), eq(mutedFriends.friendId, friends.id)))
      .orderBy(friends.name),
  ]);
  const { daysBefore, channel, paused } = saved ?? DEFAULT_PREFERENCES;
  return { daysBefore, channel, paused, friends: people.map(({ id, name, mutedId }) => ({ id, name, isMuted: mutedId !== null })) };
}

export async function saveReminderPreferences(userId: string, { mutedFriends: ids, ...preferences }: PreferencesInput) {
  await db.transaction(async tx => {
    // First, because it locks the row: two saves at the same moment happen one after the other.
    await tx
      .insert(reminderPreferences)
      .values({ userId, ...preferences })
      .onConflictDoUpdate({ target: reminderPreferences.userId, set: preferences });
    await tx.delete(mutedFriends).where(eq(mutedFriends.userId, userId));
    if (ids.length === 0) return;
    // The ids come from the browser, so only those that belong to a friend are used.
    const friends = await selectFriends(userId, tx).where(inArray(users.id, ids));
    if (friends.length > 0) await tx.insert(mutedFriends).values(friends.map(friend => ({ userId, friendId: friend.id })));
  });
}
