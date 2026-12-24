"use server";

import { getTranslations } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { redirect } from "@/i18n/navigation";
import { invitationPath, readInvitationToken, readLocale, requireUser } from "./action-helpers";
import { invitationEmail } from "./auth-emails";
import { sendEmail } from "./email";
import { env } from "./env";
import type { FormState } from "./form-state";
import { acceptInvitation, createInvitation, deleteInvitation } from "./invitations";
import { getMyProfile } from "./profile";
import { countInvitation } from "./rate-limit";

const emailInput = z.string().trim().toLowerCase().pipe(z.email());

export async function sendInvitation(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const profile = await getMyProfile();
  if (!profile) return redirect({ href: "/welcome", locale });

  const t = await getTranslations({ locale, namespace: "Friends" });
  const values = { email: String(data.get("email") ?? "") };
  const wrongEmail = (message: string): FormState => ({ status: "error", fieldErrors: { email: message }, values });

  const email = emailInput.safeParse(data.get("email"));
  if (!email.success) return wrongEmail(t("errorEmail"));
  if (email.data === user.email) return wrongEmail(t("errorSelf"));

  const { allowed } = await countInvitation(db, env.BETTER_AUTH_SECRET, user.id, email.data);
  if (!allowed) return { status: "error", message: t("errorTooMany"), values };

  const invitation = await createInvitation(user.id, email.data);
  if (invitation.status === "already-friends") return wrongEmail(t("errorAlreadyFriends"));
  if (invitation.status === "already-invited") return wrongEmail(t("errorAlreadyInvited"));

  try {
    const link = new URL(invitationPath(profile.language, invitation.token), env.BETTER_AUTH_URL).href;
    await sendEmail({ to: email.data, ...invitationEmail(profile.language, user.name, link) });
  } catch (error) {
    // Without its email the invitation is useless, and it would block a second try.
    await deleteInvitation(invitation.id);
    console.error("Sending an invitation failed", error instanceof Error ? error.message : typeof error);
    return { status: "error", message: t("errorNotSent"), values };
  }
  refresh();
  return { status: "done", message: t("sent", { email: email.data }) };
}

export async function acceptInvitationAction(_state: FormState, data: FormData): Promise<FormState> {
  const locale = readLocale(data);
  const user = await requireUser(locale);
  const token = readInvitationToken(data);
  if (!token || !(await acceptInvitation(token, user))) {
    const t = await getTranslations({ locale, namespace: "Invitation" });
    return { status: "error", message: t("invalid") };
  }
  return redirect({ href: "/friends", locale });
}
