import "server-only";
import { after } from "next/server";
import { sendEmail } from "./email";
import { env } from "./env";
import { eventInvitationMessage } from "./event-invitation-message";
import type { Invited } from "./event-invitations";
import { countEventInvitationMessage } from "./limits";
import { sendPush } from "./push";

// After the response, so nobody waits for it. If it fails, the invitation is still on the person's home page.
export function deliverEventInvitations(invited: Invited[], inviterName: string) {
  after(async () => {
    // One at a time: email services limit how many messages they take per second.
    for (const { invitationId, userId, email, language, channel } of invited) {
      try {
        // Without a profile they haven't finished onboarding, and we don't know their language.
        if (!language || !(await countEventInvitationMessage(userId)).allowed) continue;
        const message = eventInvitationMessage(language, inviterName, invitationId, env.BETTER_AUTH_URL);
        if (channel === "push" && (await sendPush({ userId }, message.push)) > 0) continue;
        await sendEmail({ to: email, ...message.email });
      } catch (error) {
        console.error("Sending an event invitation failed", error instanceof Error ? error.message.split("\n")[0] : typeof error);
      }
    }
  });
}
