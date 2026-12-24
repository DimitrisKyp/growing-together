import "server-only";
import { and, asc, count, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { groupMembers, groups, users } from "@/db/schema";
import { selectFriends } from "./friends";
import { MAX_GROUPS } from "./group-rules";

// Every function starts with the id of the person who is asking, from their session. Somebody else's group gives the
// same answer as one that doesn't exist.

const isMine = (userId: string, groupId: string) => and(eq(groups.id, groupId), eq(groups.ownerId, userId));

export function listGroups(userId: string) {
  const friends = selectFriends(userId).as("friends");
  return db
    .select({ id: groups.id, name: groups.name, members: count(friends.id) })
    .from(groups)
    .leftJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .leftJoin(friends, eq(friends.id, groupMembers.userId))
    .where(eq(groups.ownerId, userId))
    .groupBy(groups.id)
    .orderBy(asc(groups.name), asc(groups.createdAt));
}

// Who is in each of the owner's groups. Empty groups are left out.
export async function listGroupMembers(userId: string) {
  const friends = selectFriends(userId).as("friends");
  const rows = await db
    .select({ id: groups.id, name: groups.name, memberId: friends.id })
    .from(groups)
    .innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
    .innerJoin(friends, eq(friends.id, groupMembers.userId))
    .where(eq(groups.ownerId, userId))
    .orderBy(asc(groups.name), asc(groups.createdAt));
  const byId = new Map<string, { name: string; memberIds: string[] }>();
  for (const { id, name, memberId } of rows) {
    const group = byId.get(id) ?? { name, memberIds: [] };
    group.memberIds.push(memberId);
    byId.set(id, group);
  }
  return [...byId.values()];
}

// The group's name and all of the owner's friends, each marked as in the group or not.
export async function getGroup(userId: string, groupId: string) {
  const [group] = await db.select({ name: groups.name }).from(groups).where(isMine(userId, groupId));
  if (!group) return null;
  const friends = selectFriends(userId).as("friends");
  const people = await db
    .select({ id: friends.id, name: friends.name, memberId: groupMembers.userId })
    .from(friends)
    .leftJoin(groupMembers, and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, friends.id)))
    .orderBy(friends.name);
  return { name: group.name, people: people.map(({ id, name, memberId }) => ({ id, name, isMember: memberId !== null })) };
}

// The new group's id, or null when there are too many.
export async function createGroup(userId: string, name: string): Promise<string | null> {
  const [existing] = await db.select({ total: count() }).from(groups).where(eq(groups.ownerId, userId));
  if (existing.total >= MAX_GROUPS) return null;
  const [group] = await db.insert(groups).values({ ownerId: userId, name }).returning({ id: groups.id });
  return group.id;
}

// False if the group isn't theirs. The members come from the browser, so only ids that belong to a friend are used.
export async function saveGroup(userId: string, groupId: string, name: string, memberIds: string[]): Promise<boolean> {
  return db.transaction(async tx => {
    // This also locks the row, so two saves at the same moment happen one after the other.
    const saved = await tx.update(groups).set({ name }).where(isMine(userId, groupId)).returning({ id: groups.id });
    if (saved.length === 0) return false;
    await tx.delete(groupMembers).where(eq(groupMembers.groupId, groupId));
    if (memberIds.length === 0) return true;
    const friends = await selectFriends(userId, tx).where(inArray(users.id, memberIds));
    if (friends.length > 0) await tx.insert(groupMembers).values(friends.map(friend => ({ groupId, userId: friend.id })));
    return true;
  });
}

export async function deleteGroup(userId: string, groupId: string) {
  await db.delete(groups).where(isMine(userId, groupId));
}

// When a friendship ends, both people leave each other's groups.
export async function leaveEachOthersGroups(tx: Pick<typeof db, "select" | "delete">, a: string, b: string) {
  const groupsOf = (ownerId: string) => tx.select({ id: groups.id }).from(groups).where(eq(groups.ownerId, ownerId));
  await tx
    .delete(groupMembers)
    .where(
      or(
        and(eq(groupMembers.userId, b), inArray(groupMembers.groupId, groupsOf(a))),
        and(eq(groupMembers.userId, a), inArray(groupMembers.groupId, groupsOf(b))),
      ),
    );
}
