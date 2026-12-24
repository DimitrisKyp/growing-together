import "server-only";
import { and, eq, inArray, ne, notExists, notInArray, or, type SQLWrapper } from "drizzle-orm";
import { db } from "@/db";
import { blocks, friendships, invitations, mutedFriends, profiles, users } from "@/db/schema";
import { endEventInvitations } from "./event-invitations";
import { leaveEachOthersGroups } from "./groups";

// Every function starts with the id of the person who is asking, from their session.

// Postgres orders uuids as their lower-case text, so this matches the check in the table.
export const pair = (a: string, b: string) => (a < b ? { userA: a, userB: b } : { userA: b, userB: a });

const isFriendOf = (userId: string) =>
  or(
    and(eq(friendships.userA, userId), eq(friendships.userB, users.id)),
    and(eq(friendships.userB, userId), eq(friendships.userA, users.id)),
  );

const isPair = (a: string, b: string) => and(eq(friendships.userA, pair(a, b).userA), eq(friendships.userB, pair(a, b).userB));

// Not finished on purpose: other queries add to it, or use it as a part.
export const selectFriends = (userId: string, from: Pick<typeof db, "select"> = db) =>
  from.select({ id: users.id, name: users.name }).from(users).innerJoin(friendships, isFriendOf(userId)).$dynamic();

// To use inside notExists(). It doesn't matter who blocked whom.
export const blockBetween = (a: string | SQLWrapper, b: string | SQLWrapper) =>
  db
    .select()
    .from(blocks)
    .where(or(and(eq(blocks.blockerId, a), eq(blocks.blockedId, b)), and(eq(blocks.blockerId, b), eq(blocks.blockedId, a))));

export function listFriends(userId: string) {
  return selectFriends(userId).orderBy(users.name);
}

// What a friend may see: their name, birthday, and who their friends are. Null if the two aren't friends.
// It checks that itself, so no page can forget to. Everything hidden is left out here and never reaches the page.
export async function getFriendDetails(userId: string, friendId: string) {
  const [friend] = await db
    .select({
      name: users.name,
      day: profiles.birthDay,
      month: profiles.birthMonth,
      year: profiles.birthYear,
      showYear: profiles.showBirthYear,
    })
    .from(users)
    .innerJoin(friendships, isFriendOf(userId))
    // They may have accepted an invitation without finishing onboarding.
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, friendId));
  if (!friend) return null;

  // Names only: an id would invite questions about people who aren't the viewer's friends.
  const friends = await db
    .select({ name: users.name })
    .from(users)
    .innerJoin(friendships, isFriendOf(friendId))
    // An inner join: whoever hasn't finished onboarding hasn't seen the setting yet, so they stay out.
    .innerJoin(profiles, and(eq(profiles.userId, users.id), eq(profiles.hiddenFromFriendLists, false)))
    .where(and(ne(users.id, userId), notExists(blockBetween(userId, users.id))))
    .orderBy(users.name);

  const { name, day, month, year, showYear } = friend;
  return {
    name,
    birthday: day !== null && month !== null ? { day, month, year: showYear ? year : null } : null,
    friends: friends.map(person => person.name),
  };
}

// Friends, and friends of friends, who come with the names of the friends in between (`via`). It leaves out the same
// people as the list on a friend's page.
export async function listInvitable(userId: string): Promise<{ id: string; name: string; via: string[] }[]> {
  const friends = await listFriends(userId);
  if (friends.length === 0) return [];
  const friendIds = friends.map(friend => friend.id);
  const rows = await db
    .select({ id: users.id, name: users.name, userA: friendships.userA, userB: friendships.userB })
    .from(friendships)
    .innerJoin(
      users,
      or(
        and(eq(users.id, friendships.userA), inArray(friendships.userB, friendIds)),
        and(eq(users.id, friendships.userB), inArray(friendships.userA, friendIds)),
      ),
    )
    .innerJoin(profiles, and(eq(profiles.userId, users.id), eq(profiles.hiddenFromFriendLists, false)))
    .where(and(notInArray(users.id, [userId, ...friendIds]), notExists(blockBetween(userId, users.id))))
    .orderBy(users.name);

  const others = new Map<string, { id: string; name: string; via: string[] }>();
  for (const { id, name, userA, userB } of rows) {
    const person = others.get(id) ?? { id, name, via: [] };
    const middle = friends.find(friend => friend.id === (userA === id ? userB : userA));
    if (middle) person.via.push(middle.name);
    others.set(id, person);
  }
  return [...friends.map(friend => ({ ...friend, via: [] })), ...others.values()];
}

export function listBlocked(userId: string) {
  return db
    .select({ id: users.id, name: users.name })
    .from(blocks)
    .innerJoin(users, eq(users.id, blocks.blockedId))
    .where(eq(blocks.blockerId, userId))
    .orderBy(users.name);
}

// Also clears what each of them had set up about the other, so none of it comes back if they become friends again.
async function endFriendship(tx: Pick<typeof db, "select" | "delete">, a: string, b: string) {
  await tx.delete(friendships).where(isPair(a, b));
  await leaveEachOthersGroups(tx, a, b);
  await tx
    .delete(mutedFriends)
    .where(
      or(and(eq(mutedFriends.userId, a), eq(mutedFriends.friendId, b)), and(eq(mutedFriends.userId, b), eq(mutedFriends.friendId, a))),
    );
}

export async function removeFriend(userId: string, friendId: string) {
  await db.transaction(tx => endFriendship(tx, userId, friendId));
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
    await endEventInvitations(tx, userId, otherId);
    await endFriendship(tx, userId, otherId);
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
