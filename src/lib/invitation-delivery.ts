import "server-only";
import { after } from "next/server";
import type { Locale } from "@/i18n/routing";
import { invitationPath } from "./action-helpers";
import { invitationEmail } from "./auth-emails";
import { sendEmail } from "./email";
import { env } from "./env";

// Sends the email after the response. When it must not be delivered, the sender's page is then exactly as fast as
// always; waiting for the email would show them that they were declined or blocked.
// The price is that a failure can't be shown. It is logged, and the sender can press "Send again".
export function deliverInvitation(invitation: { token: string; email: string; deliver: boolean }, language: Locale, senderName: string) {
  if (!invitation.deliver) return;
  const link = new URL(invitationPath(language, invitation.token), env.BETTER_AUTH_URL).href;
  after(async () => {
    try {
      await sendEmail({ to: invitation.email, ...invitationEmail(language, senderName, link) });
    } catch (error) {
      console.error("Sending an invitation failed", error instanceof Error ? error.message : typeof error);
    }
  });
}
