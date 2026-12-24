import "server-only";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { blocks, friendships, invitations, users } from "@/db/schema";

// Every function starts with the id of the person who is asking, from their session.

// Postgres orders uuids as their lower-case text, so this matches the check in the table.
export const pair = (a: string, b: string) => (a < b ? { userA: a, userB: b } : { userA: b, userB: a });

const isFriendOf = (userId: string) =>
  or(
    and(eq(friendships.userA, userId), eq(friendships.userB, users.id)),
    and(eq(friendships.userB, userId), eq(friendships.userA, users.id)),
  );

const isPair = (a: string, b: string) => and(eq(friendships.userA, pair(a, b).userA), eq(friendships.userB, pair(a, b).userB));

export function listFriends(userId: string) {
  return db.select({ id: users.id, name: users.name }).from(users).innerJoin(friendships, isFriendOf(userId)).orderBy(users.name);
}

export function listBlocked(userId: string) {
  return db
    .select({ id: users.id, name: users.name })
    .from(blocks)
    .innerJoin(users, eq(users.id, blocks.blockedId))
    .where(eq(blocks.blockerId, userId))
    .orderBy(users.name);
}

export async function removeFriend(userId: string, friendId: string) {
  await db.delete(friendships).where(isPair(userId, friendId));
}

// Ends the friendship and every open invitation between the two. The other person is not told: an invitation they
// sent keeps looking unanswered to them.
// The order matters when somebody accepts at the same moment. Both sides change the invitation first, so one waits for
// the other, and the friendship is deleted last, when one that was just made can be seen.
export async function blockPerson(userId: string, otherId: string) {
  if (userId === otherId) return;
  await db.transaction(async tx => {
    const emailOf = (id: string) => tx.select({ email: users.email }).from(users).where(eq(users.id, id));
    await tx
      .update(invitations)
      .set({ declinedAt: new Date() })
      .where(and(eq(invitations.inviterId, otherId), eq(invitations.email, emailOf(userId))));
    await tx.delete(invitations).where(and(eq(invitations.inviterId, userId), eq(invitations.email, emailOf(otherId))));
    await tx.insert(blocks).values({ blockerId: userId, blockedId: otherId }).onConflictDoNothing();
    await tx.delete(friendships).where(isPair(userId, otherId));
  });
}

// For the Friends page, where the id comes from the browser. It works only on friends: the list of blocked people shows
// names, so blocking any id would be a way to find out who it belongs to.
export async function blockFriend(userId: string, friendId: string): Promise<boolean> {
  const [friendship] = await db.select().from(friendships).where(isPair(userId, friendId));
  if (!friendship) return false;
  await blockPerson(userId, friendId);
  return true;
}

// Doesn't bring the friendship back; that takes a new invitation.
export async function unblockPerson(userId: string, otherId: string) {
  await db.delete(blocks).where(and(eq(blocks.blockerId, userId), eq(blocks.blockedId, otherId)));
}
