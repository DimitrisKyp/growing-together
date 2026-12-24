import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { friendships, invitations, users } from "@/db/schema";

export const INVITATION_DAYS = 7;

// A fast hash is enough here, unlike for passwords: nobody can guess 256 random bits.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const stillValid = () => gt(invitations.expiresAt, sql`now()`);
// Postgres orders uuids as their lower-case text, so this matches the check in the table.
const pair = (a: string, b: string) => (a < b ? { userA: a, userB: b } : { userA: b, userB: a });

const isFriendOf = (userId: string) =>
  or(
    and(eq(friendships.userA, userId), eq(friendships.userB, users.id)),
    and(eq(friendships.userB, userId), eq(friendships.userA, users.id)),
  );

export function listFriends(userId: string) {
  return db.select({ id: users.id, name: users.name }).from(users).innerJoin(friendships, isFriendOf(userId)).orderBy(users.name);
}

export function listSentInvitations(userId: string) {
  return db
    .select({ id: invitations.id, email: invitations.email, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.inviterId, userId), stillValid()))
    .orderBy(desc(invitations.createdAt));
}

// The token is returned once, for the email, and can't be read again. It never says whether the address has an
// account: that would let anyone find out who uses the app.
export async function createInvitation(inviterId: string, email: string) {
  // Addresses of people who never answered are not ours to keep.
  await db.delete(invitations).where(lte(invitations.expiresAt, sql`now()`));

  const [friend] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(friendships, isFriendOf(inviterId))
    .where(eq(users.email, email));
  if (friend) return { status: "already-friends" } as const;

  const token = randomBytes(32).toString("base64url");
  const [created] = await db
    .insert(invitations)
    .values({ inviterId, email, tokenHash: hashToken(token), expiresAt: sql`now() + make_interval(days => ${INVITATION_DAYS})` })
    .onConflictDoNothing({ target: [invitations.inviterId, invitations.email] })
    .returning({ id: invitations.id });
  return created ? ({ status: "created", id: created.id, token } as const) : ({ status: "already-invited" } as const);
}

export async function deleteInvitation(id: string) {
  await db.delete(invitations).where(eq(invitations.id, id));
}

// Only reads. Email scanners open links on their own, so opening one must never use it up.
export async function findInvitation(token: string) {
  const [invitation] = await db
    .select({ email: invitations.email, inviterName: users.name })
    .from(invitations)
    .innerJoin(users, eq(users.id, invitations.inviterId))
    .where(and(eq(invitations.tokenHash, hashToken(token)), stillValid()));
  return invitation ?? null;
}

// Decides who may create an account while the app is invite-only (src/lib/auth.ts).
export async function isInvited(email: string) {
  const [invitation] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(and(eq(invitations.email, email.toLowerCase()), stillValid()))
    .limit(1);
  return invitation !== undefined;
}

// Deleting and checking are one statement, so of two clicks at the same moment only one finds the invitation.
// `user` must come from the session: its email is confirmed, which proves the invitation was for them.
export async function acceptInvitation(token: string, user: { id: string; email: string }): Promise<boolean> {
  return db.transaction(async tx => {
    const [invitation] = await tx
      .delete(invitations)
      .where(and(eq(invitations.tokenHash, hashToken(token)), eq(invitations.email, user.email), stillValid()))
      .returning({ inviterId: invitations.inviterId });
    if (!invitation || invitation.inviterId === user.id) return false;

    await tx.insert(friendships).values(pair(invitation.inviterId, user.id)).onConflictDoNothing();
    // If they had also invited each other, that invitation has nothing left to do.
    const inviterEmail = tx.select({ email: users.email }).from(users).where(eq(users.id, invitation.inviterId));
    await tx.delete(invitations).where(and(eq(invitations.inviterId, user.id), eq(invitations.email, inviterEmail)));
    return true;
  });
}
