"use server";

// The small buttons on the Friends page. Each answers by going back to the page with a notice, which works without
// JavaScript and leaves the focus somewhere useful when the row that was clicked is gone.
import { z } from "zod";
import { db } from "@/db";
import { redirect } from "@/i18n/navigation";
import { readInvitationToken, readLocale, requireUser } from "./action-helpers";
import { env } from "./env";
import type { FriendNotice } from "./friend-notices";
import { blockFriend, blockPerson, removeFriend, unblockPerson } from "./friends";
import { deliverInvitation } from "./invitation-delivery";
import { cancelInvitation, declineInvitation, findInvitation, getSentInvitation, renewInvitation } from "./invitations";
import { getMyProfile } from "./profile";
import { countInvitation } from "./rate-limit";

async function run(data: FormData, action: (userId: string, id: string) => Promise<FriendNotice>): Promise<void> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const id = z.uuid().safeParse(data.get("id"));
  const notice = id.success ? await action(user.id, id.data) : "gone";
  redirect({ href: { pathname: "/friends", query: { notice } }, locale });
}

export async function removeFriendAction(data: FormData) {
  await run(data, async (userId, id) => {
    await removeFriend(userId, id);
    return "removed";
  });
}

export async function blockAction(data: FormData) {
  await run(data, async (userId, id) => ((await blockFriend(userId, id)) ? "blocked" : "gone"));
}

export async function unblockAction(data: FormData) {
  await run(data, async (userId, id) => {
    await unblockPerson(userId, id);
    return "unblocked";
  });
}

export async function cancelInvitationAction(data: FormData) {
  await run(data, async (userId, id) => {
    await cancelInvitation(userId, id);
    return "cancelled";
  });
}

export async function resendInvitationAction(data: FormData) {
  await run(data, async (userId, id) => {
    const [invitation, profile] = [await getSentInvitation(userId, id), await getMyProfile()];
    if (!invitation || !profile) return "gone";
    const { allowed } = await countInvitation(db, env.BETTER_AUTH_SECRET, userId, invitation.email);
    if (!allowed) return "tooMany";
    const renewed = await renewInvitation(userId, id);
    if (!renewed) return "gone";
    deliverInvitation(renewed, profile.language, (await requireUser(readLocale(data))).name);
    return "resent";
  });
}

export async function declineInvitationAction(data: FormData) {
  const token = readInvitationToken(data);
  if (token) await declineInvitation(token);
  redirect({ href: { pathname: "/invitation", query: { answer: "declined" } }, locale: readLocale(data) });
}

// For somebody who keeps inviting. Only the person who was invited can use it.
export async function blockInviterAction(data: FormData) {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const token = readInvitationToken(data);
  const invitation = token ? await findInvitation(token) : null;
  if (invitation?.email === user.email) await blockPerson(user.id, invitation.inviterId);
  redirect({ href: { pathname: "/invitation", query: { answer: "declined" } }, locale });
}
