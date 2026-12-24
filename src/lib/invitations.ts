import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { blocks, friendships, invitations, users } from "@/db/schema";
import { pair } from "./friends";

export const INVITATION_DAYS = 7;

const newToken = () => randomBytes(32).toString("base64url");
// A fast hash is enough here, unlike for passwords: nobody can guess 256 random bits.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const inSevenDays = sql`now() + make_interval(days => ${INVITATION_DAYS})`;
const notExpired = gt(invitations.expiresAt, sql`now()`);
// What the sender sees as waiting. It includes declined ones: they must not find out.
const looksOpen = and(notExpired, isNull(invitations.cancelledAt));
const isOpen = and(looksOpen, isNull(invitations.declinedAt));

export function listSentInvitations(userId: string) {
  return db
    .select({ id: invitations.id, email: invitations.email, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.inviterId, userId), looksOpen))
    .orderBy(desc(invitations.createdAt));
}

// The token is returned once, for the email, and can't be read again. `deliver: false` means the other person declined
// or blocked the sender: no email may go out, and the sender must see the same as always.
// It never says whether the address has an account: that would let anyone find out who uses the app.
export async function createInvitation(inviterId: string, email: string) {
  // Addresses of people who never answered are not ours to keep.
  await db.delete(invitations).where(lte(invitations.expiresAt, sql`now()`));

  const [person] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  let blockedByThem = false;
  if (person) {
    const between = await db
      .select()
      .from(blocks)
      .where(sql`(${blocks.blockerId}, ${blocks.blockedId}) in ((${inviterId}, ${person.id}), (${person.id}, ${inviterId}))`);
    // Safe to say, because it is their own block.
    if (between.some(block => block.blockerId === inviterId)) return { status: "blocked" } as const;
    blockedByThem = between.length > 0;

    const { userA, userB } = pair(inviterId, person.id);
    const friends = await db
      .select()
      .from(friendships)
      .where(and(eq(friendships.userA, userA), eq(friendships.userB, userB)));
    if (friends.length > 0) return { status: "already-friends" } as const;
  }

  const token = newToken();
  const values = { tokenHash: hashToken(token), expiresAt: inSevenDays, createdAt: sql`now()` };
  const [created] = await db
    .insert(invitations)
    .values({ inviterId, email, ...values, declinedAt: blockedByThem ? sql`now()` : null })
    .onConflictDoUpdate({
      target: [invitations.inviterId, invitations.email],
      // Opens a cancelled one again. If it had been declined, it stays declined.
      set: { ...values, cancelledAt: null },
      setWhere: isNotNull(invitations.cancelledAt),
    })
    .returning({ declinedAt: invitations.declinedAt });
  return created ? ({ status: "created", token, deliver: !created.declinedAt } as const) : ({ status: "already-invited" } as const);
}

export async function getSentInvitation(userId: string, id: string) {
  const [invitation] = await db
    .select({ email: invitations.email })
    .from(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.inviterId, userId), looksOpen));
  return invitation ?? null;
}

// Makes a new link, because the old one can't be read back, and starts the 7 days again. The old link stops working.
export async function renewInvitation(userId: string, id: string) {
  const token = newToken();
  const [renewed] = await db
    .update(invitations)
    .set({ tokenHash: hashToken(token), expiresAt: inSevenDays })
    .where(and(eq(invitations.id, id), eq(invitations.inviterId, userId), looksOpen))
    .returning({ email: invitations.email, declinedAt: invitations.declinedAt });
  return renewed ? { token, email: renewed.email, deliver: !renewed.declinedAt } : null;
}

// Hides the row instead of deleting it. Otherwise cancelling and inviting again would get around a "no".
export async function cancelInvitation(userId: string, id: string) {
  await db
    .update(invitations)
    .set({ cancelledAt: new Date() })
    .where(and(eq(invitations.id, id), eq(invitations.inviterId, userId)));
}

// Only reads. Email scanners open links on their own, so opening one must never use it up.
export async function findInvitation(token: string) {
  const [invitation] = await db
    .select({ email: invitations.email, inviterId: users.id, inviterName: users.name })
    .from(invitations)
    .innerJoin(users, eq(users.id, invitations.inviterId))
    .where(and(eq(invitations.tokenHash, hashToken(token)), isOpen));
  return invitation ?? null;
}

// Decides who may create an account while the app is invite-only (src/lib/auth.ts).
export async function isInvited(email: string) {
  const [invitation] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(and(eq(invitations.email, email.toLowerCase()), isOpen))
    .limit(1);
  return invitation !== undefined;
}

// Needs only the link, not an account: people should be able to say no without signing up first.
export async function declineInvitation(token: string) {
  await db
    .update(invitations)
    .set({ declinedAt: new Date() })
    .where(and(eq(invitations.tokenHash, hashToken(token)), isOpen));
}

// Deleting and checking are one statement, so of two clicks at the same moment only one finds the invitation.
// `user` must come from the session: its email is confirmed, which proves the invitation was for them.
export async function acceptInvitation(token: string, user: { id: string; email: string }): Promise<boolean> {
  return db.transaction(async tx => {
    const [invitation] = await tx
      .delete(invitations)
      .where(and(eq(invitations.tokenHash, hashToken(token)), eq(invitations.email, user.email), isOpen))
      .returning({ inviterId: invitations.inviterId });
    if (!invitation || invitation.inviterId === user.id) return false;

    await tx.insert(friendships).values(pair(invitation.inviterId, user.id)).onConflictDoNothing();
    // If they had also invited each other, that invitation has nothing left to do.
    const inviterEmail = tx.select({ email: users.email }).from(users).where(eq(users.id, invitation.inviterId));
    await tx.delete(invitations).where(and(eq(invitations.inviterId, user.id), eq(invitations.email, inviterEmail)));
    return true;
  });
}
